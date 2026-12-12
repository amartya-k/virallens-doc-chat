import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { randomUUID, randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { type Store, transaction, invalidateCorpus } from './store.js';
import { type Models, type Evidence, cosine, lexical, verifyAnswer } from './models.js';
import { extract, chunkPages } from './extract.js';
import { hasModelControlInstructions } from './guard.js';

const derive=promisify(scrypt);
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
type User={id:string;email:string;name:string;epoch:number};
type Doc={id:string;user_id:string;name:string;mime:string;version:number;pending_id:string|null;status:string;bytes:Uint8Array;pages:number;error:string|null};
type Job={id:string;document_id:string;name:string;mime:string;bytes:Uint8Array};
type Chunk={id:string;document_id:string;name:string;version:number;page:number;text:string;embedding:string};
const credentials=z.object({email:z.email().max(254).transform(s=>s.toLowerCase().trim()),password:z.string().min(10).max(128)});
const signup=credentials.extend({name:z.string().trim().min(1).max(80)});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:1,fields:0}});
const cookie={httpOnly:true,sameSite:'lax' as const,secure:process.env.COOKIE_SECURE==='true',path:'/',maxAge:7*24*60*60*1000};
const ABSTAIN="I couldn’t find enough verified evidence in your current documents to answer that. Try naming the document or asking a more specific question.";

export function createApp(db:Store,models:Models,options:{worker?:boolean;limits?:boolean}={}) {
  const app=express(); app.disable('x-powered-by');
  app.use(helmet({contentSecurityPolicy:false,frameguard:{action:'sameorigin'}}));
  app.use(express.json({limit:'32kb'}));app.use(cookieParser());
  app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next();});
  app.use('/api',(req,res,next)=>{
    const origin=req.get('origin');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&origin && origin!==(process.env.WEB_ORIGIN||'http://localhost:3000')) {res.status(403).json({error:'Request origin not allowed.'});return;}
    next();
  });
  if(options.limits!==false) {
    app.use('/api',rateLimit({windowMs:60_000,limit:120,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many requests. Please wait a minute.'}}));
    app.use('/api/auth',rateLimit({windowMs:15*60_000,limit:25,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many sign-in attempts. Please try later.'}}));
  }
  const auth=(req:Request,res:Response,next:NextFunction)=>{
    const token=req.cookies?.session;
    const user=typeof token==='string'?db.prepare('SELECT u.id,u.email,u.name,u.epoch FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?').get(digest(token),Date.now()) as User|undefined:undefined;
    if(!user){res.status(401).json({error:'Please sign in.'});return;}
    res.locals.user=user;next();
  };
  const user=(res:Response)=>res.locals.user as User;
  const ownedDoc=(id:string,uid:string)=>{
    const doc=db.prepare('SELECT * FROM documents WHERE id=? AND user_id=?').get(id,uid) as Doc|undefined;
    if(!doc)throw new HttpError(404,'Document not found.');return doc;
  };
  const ownedChat=(id:string,uid:string)=>{if(!db.prepare('SELECT id FROM chats WHERE id=? AND user_id=?').get(id,uid))throw new HttpError(404,'Conversation not found.');};
  function session(res:Response,uid:string){
    const token=randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token),uid,Date.now()+cookie.maxAge);
    res.cookie('session',token,cookie);
  }
  app.get('/api/health',async(_req,res)=>res.json({ok:true,modelsReady:await models.health(),chatModel:process.env.CHAT_MODEL||'qwen2.5:1.5b',embeddingModel:models.embeddingModel}));
  app.post('/api/auth/signup',async(req,res)=>{
    const input=signup.parse(req.body);const salt=randomBytes(16).toString('hex');
    const key=await derive(input.password,salt,64) as Buffer; const id=randomUUID();
    try{db.prepare('INSERT INTO users(id,email,name,password) VALUES(?,?,?,?)').run(id,input.email,input.name,salt+':'+key.toString('hex'));}
    catch(e){if(String(e).includes('UNIQUE'))throw new HttpError(409,'Unable to create an account with that email. Try signing in.');throw e;}
    session(res,id);res.status(201).json({id,email:input.email,name:input.name});
  });
  app.post('/api/auth/login',async(req,res)=>{
    const input=credentials.parse(req.body);const row=db.prepare('SELECT * FROM users WHERE email=?').get(input.email) as (User&{password:string})|undefined;
    // Derive even for unknown accounts to avoid a trivial timing oracle.
    const [salt,hash]=(row?.password||'00000000000000000000000000000000:'+ '00'.repeat(64)).split(':');
    const key=await derive(input.password,salt,64) as Buffer;
    if(!row||!timingSafeEqual(key,Buffer.from(hash,'hex')))throw new HttpError(401,'Incorrect email or password.');
    session(res,row.id);res.json({id:row.id,name:row.name,email:row.email});
  });
  app.get('/api/auth/me',auth,(_req,res)=>{const {id,name,email}=user(res);res.json({id,name,email});});
  app.post('/api/auth/logout',auth,(req,res)=>{db.prepare('DELETE FROM sessions WHERE token=?').run(digest(req.cookies.session));res.clearCookie('session',{...cookie,maxAge:undefined});res.status(204).end();});
  app.get('/api/documents',auth,(_req,res)=>res.json(db.prepare('SELECT id,name,mime,status,version,pages,error,created_at FROM documents WHERE user_id=? ORDER BY created_at DESC').all(user(res).id)));

  let working=false;
  async function processJobs(){
    if(working)return; working=true;
    try {
      for(;;){
        const job=db.prepare("SELECT * FROM jobs WHERE status='queued' LIMIT 1").get() as Job|undefined;
        if(!job)break;
        db.prepare("UPDATE jobs SET status='processing' WHERE id=?").run(job.id);
        try {
          const pages=await extract(job.bytes,job.mime);
          if(hasModelControlInstructions(pages.map(p=>p.text).join('\n')))throw new Error('Quarantined: potential model-control instructions detected. This document was not indexed. Review and remove those instructions before uploading again.');
          const parts=chunkPages(pages);const vectors:number[][]=[];
          for(let i=0;i<parts.length;i+=12){
            if(!db.prepare('SELECT id FROM jobs WHERE id=?').get(job.id))break;
            vectors.push(...await models.embed(parts.slice(i,i+12).map(p=>p.text)));
          }
          transaction(db,()=>{
            const doc=db.prepare('SELECT * FROM documents WHERE id=? AND pending_id=?').get(job.document_id,job.id) as Doc|undefined;
            if(!doc)return;
            if(vectors.length!==parts.length)throw new Error('Indexing did not complete. Please retry.');
            const version=doc.version+1;
            db.prepare('DELETE FROM chunks WHERE document_id=?').run(doc.id);
            const insert=db.prepare('INSERT INTO chunks VALUES(?,?,?,?,?,?,?)');
            parts.forEach((p,i)=>insert.run(randomUUID(),doc.id,version,p.page,p.text,JSON.stringify(vectors[i]),models.embeddingModel));
            db.prepare("UPDATE documents SET name=?,mime=?,version=?,status='ready',pending_id=NULL,error=NULL,pages=?,bytes=? WHERE id=?").run(job.name,job.mime,version,pages.length,job.bytes,doc.id);
            invalidateCorpus(db,doc.user_id);db.prepare('DELETE FROM jobs WHERE id=?').run(job.id);
          });
        } catch(e) {
          const message=e instanceof Error?e.message:'Unable to process this file.';
          transaction(db,()=>{
            db.prepare("UPDATE documents SET status=CASE WHEN version>0 THEN 'ready' ELSE 'failed' END,error=?,pending_id=NULL WHERE id=? AND pending_id=?").run(message.slice(0,350),job.document_id,job.id);
            db.prepare('DELETE FROM jobs WHERE id=?').run(job.id);
          });
        }
      }
    } finally {working=false;}
  }
  function enqueue(req:Request,res:Response,replacing:boolean){
    const uid=user(res).id;
    if(!req.file)throw new HttpError(400,'Select a PDF, TXT, or Markdown file.');
    const f=req.file;const name=f.originalname.replace(/[\\/\x00-\x1f]/g,'_').slice(0,160);
    const extension=name.split('.').pop()?.toLowerCase();
    const mime=extension==='pdf'?'application/pdf':extension==='txt'?'text/plain':extension==='md'?'text/markdown':null;
    if(!mime || (mime==='application/pdf'&&!f.buffer.subarray(0,1024).toString('latin1').includes('%PDF-')))throw new HttpError(400,'Only valid PDF, UTF-8 TXT, and Markdown files are supported.');
    const id=replacing?String(req.params.id):randomUUID();const jobId=randomUUID();
    if(replacing)ownedDoc(id,uid);
    const used=db.prepare('SELECT COUNT(*) AS n,COALESCE(SUM(LENGTH(bytes)),0) AS size FROM documents WHERE user_id=?').get(uid) as {n:number;size:number};
    if(!replacing&&used.n>=40)throw new HttpError(400,'Limit of 40 documents reached. Delete a document first.');
    const queued=db.prepare('SELECT COALESCE(SUM(LENGTH(j.bytes)),0) AS size FROM jobs j JOIN documents d ON d.id=j.document_id WHERE d.user_id=?').get(uid) as {size:number};
    if(used.size+queued.size+f.size>200*1024*1024)throw new HttpError(400,'Your workspace has reached its 200 MB storage limit.');
    transaction(db,()=>{
      if(!replacing)db.prepare('INSERT INTO documents(id,user_id,name,mime,pending_id) VALUES(?,?,?,?,?)').run(id,uid,name,mime,jobId);
      else{db.prepare('DELETE FROM jobs WHERE document_id=?').run(id);db.prepare("UPDATE documents SET status='processing',pending_id=?,error=NULL WHERE id=?").run(jobId,id);}
      db.prepare('INSERT INTO jobs(id,document_id,bytes,name,mime) VALUES(?,?,?,?,?)').run(jobId,id,f.buffer,name,mime);
    });
    if(options.worker!==false)setImmediate(()=>void processJobs());
    res.status(202).json({id,status:'processing'});
  }
  app.post('/api/documents',auth,upload.single('file'),(req,res)=>enqueue(req,res,false));
  app.post('/api/documents/:id/replace',auth,upload.single('file'),(req,res)=>enqueue(req,res,true));
  app.delete('/api/documents/:id',auth,(req,res)=>{
    const doc=ownedDoc(String(req.params.id),user(res).id);
    transaction(db,()=>{db.prepare('DELETE FROM documents WHERE id=? AND user_id=?').run(doc.id,doc.user_id);invalidateCorpus(db,doc.user_id);});
    // Checkpoint after logical deletion. Storage media/backups have separate retention limits.
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');res.status(204).end();
  });
  app.get('/api/documents/:id/file',auth,(req,res)=>{
    const doc=ownedDoc(String(req.params.id),user(res).id);if(!doc.version)throw new HttpError(409,'Document is still processing.');
    res.set('Content-Security-Policy',"sandbox; default-src 'none'; frame-ancestors 'self'");
    res.set('Content-Disposition',`inline; filename*=UTF-8''${encodeURIComponent(doc.name)}`);res.type(doc.mime).send(Buffer.from(doc.bytes));
  });
  app.get('/api/documents/:id/pages/:page',auth,(req,res)=>{
    const doc=ownedDoc(String(req.params.id),user(res).id);
    const page=Number(req.params.page);if(!Number.isSafeInteger(page)||page<1)throw new HttpError(400,'Invalid page.');
    const parts=db.prepare('SELECT text FROM chunks WHERE document_id=? AND version=? AND page=? ORDER BY rowid').all(doc.id,doc.version,page) as {text:string}[];
    if(!parts.length)throw new HttpError(404,'Page not found.');res.json({name:doc.name,version:doc.version,page,text:parts.map(p=>p.text).join('\n\n')});
  });
  app.get('/api/chats',auth,(_req,res)=>res.json(db.prepare('SELECT * FROM chats WHERE user_id=? ORDER BY rowid DESC LIMIT 50').all(user(res).id)));
  app.post('/api/chats',auth,(_req,res)=>{const id=randomUUID();db.prepare('INSERT INTO chats(id,user_id) VALUES(?,?)').run(id,user(res).id);res.status(201).json({id,title:'New conversation'});});
  app.get('/api/chats/:id/messages',auth,(req,res)=>{ownedChat(String(req.params.id),user(res).id);res.json(db.prepare('SELECT * FROM messages WHERE chat_id=? ORDER BY rowid').all(String(req.params.id)).map(m=>({...m,sources:JSON.parse(m.sources as string)})));});
  app.delete('/api/chats/:id',auth,(req,res)=>{ownedChat(String(req.params.id),user(res).id);db.prepare('DELETE FROM chats WHERE id=? AND user_id=?').run(String(req.params.id),user(res).id);res.status(204).end();});
  const answering=new Set<string>();
  app.post('/api/chats/:id/messages',auth,async(req,res)=>{
    const uid=user(res).id;const chatId=String(req.params.id);ownedChat(chatId,uid);
    const {question,documentIds}=z.object({question:z.string().trim().min(2).max(2000),documentIds:z.array(z.uuid()).max(40).optional()}).parse(req.body);
    if(answering.has(uid))throw new HttpError(429,'An answer is already being generated. Please wait.');
    answering.add(uid);
    try {
      const epoch=(db.prepare('SELECT epoch FROM users WHERE id=?').get(uid) as {epoch:number}).epoch;
      if(documentIds?.some(id=>!db.prepare('SELECT id FROM documents WHERE id=? AND user_id=?').get(id,uid)))throw new HttpError(404,'Document not found.');
      const previous=(db.prepare("SELECT content FROM messages WHERE chat_id=? AND role='user' ORDER BY rowid DESC LIMIT 2").all(chatId) as {content:string}[]).reverse().map(m=>m.content);
      const rows=db.prepare('SELECT c.*,d.name FROM chunks c JOIN documents d ON d.id=c.document_id WHERE d.user_id=? AND c.version=d.version AND d.version>0 AND c.embedding_model=?').all(uid,models.embeddingModel) as Chunk[];
      const candidates=documentIds?.length?rows.filter(r=>documentIds.includes(r.document_id)):rows;
      let evidence:Evidence[]=[];
      if(candidates.length){
        const [vector]=await models.embed([question],'query');
        const ranked=candidates.map(r=>({...r,semantic:cosine(vector,JSON.parse(r.embedding)),lexical:lexical(question,r.text)})).map(r=>({...r,score:r.semantic*0.7+r.lexical*0.3})).sort((a,b)=>b.score-a.score);
        // A retrieval gate is a heuristic, not a calibrated confidence score.
        evidence=ranked.filter(r=>r.semantic>=0.38||r.lexical>=0.3).slice(0,6).map((r,i)=>({id:'S'+(i+1),documentId:r.document_id,name:r.name,version:r.version,page:r.page,text:r.text,score:r.score}));
      }
      const answer=evidence.length?await models.answer(question,evidence,previous):{abstain:true,claims:[]};
      const verified=verifyAnswer(answer,evidence);
      const sources=verified.map((c,i)=>({id:i+1,documentId:c.source.documentId,name:c.source.name,version:c.source.version,page:c.source.page,quote:c.quote}));
      const content=verified.length?verified.map((c,i)=>`${c.text} [${i+1}]`).join('\n\n'):ABSTAIN;
      // Any corpus mutation during retrieval/generation invalidates the response.
      if((db.prepare('SELECT epoch FROM users WHERE id=?').get(uid) as {epoch:number}).epoch!==epoch)throw new HttpError(409,'Your documents changed while answering. Please ask again.');
      ownedChat(chatId,uid);
      const message={id:randomUUID(),role:'assistant',content,sources,created_at:new Date().toISOString()};
      transaction(db,()=>{
        const insert=db.prepare('INSERT INTO messages(id,chat_id,role,content,sources) VALUES(?,?,?,?,?)');
        insert.run(randomUUID(),chatId,'user',question,'[]');insert.run(message.id,chatId,'assistant',content,JSON.stringify(sources));
        db.prepare("UPDATE chats SET title=? WHERE id=? AND title='New conversation'").run(question.slice(0,65),chatId);
      });
      res.json(message);
    } finally {answering.delete(uid);}
  });
  app.use((err:unknown,_req:Request,res:Response,_next:NextFunction)=>{
    if(err instanceof z.ZodError){res.status(400).json({error:err.issues[0]?.message||'Invalid input.'});return;}
    if(err instanceof multer.MulterError){res.status(400).json({error:err.code==='LIMIT_FILE_SIZE'?'File exceeds 20 MB.':'Invalid file upload.'});return;}
    if(err instanceof HttpError){res.status(err.status).json({error:err.message});return;}
    if(err instanceof Error && err.message.startsWith('Local model')){res.status(503).json({error:err.message});return;}
    // Do not log document contents, questions, passwords, or provider responses.
    console.error('Request failed:',err instanceof Error?err.name:'unknown');res.status(500).json({error:'Something went wrong. Please try again.'});
  });
  if(options.worker!==false){db.prepare("UPDATE jobs SET status='queued' WHERE status='processing'").run();setImmediate(()=>void processJobs());}
  return {app,processJobs};
}
