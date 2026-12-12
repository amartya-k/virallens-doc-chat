'use client';

import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {ArrowUp,ArrowUpRight,BookOpen,Check,ChevronDown,ChevronRight,FileText,FolderOpen,LoaderCircle,LogOut,MessageSquare,Plus,RefreshCw,Search,ShieldCheck,Sparkles,Trash2,Upload,X,Quote,PanelLeftClose,Menu,CheckCheck,AlertCircle} from 'lucide-react';

type User={id:string;name:string;email:string};
type Doc={id:string;name:string;mime:string;status:'processing'|'ready'|'failed';version:number;pages:number;error:string|null};
type Chat={id:string;title:string};
type Source={id:number;documentId:string;name:string;version:number;page:number;quote:string};
type Message={id:string;role:string;content:string;sources:Source[]};
type Health={modelsReady:boolean;chatModel:string};
async function api<T>(path:string,init:RequestInit={}):Promise<T>{
  const r=await fetch('/api'+path,{...init,headers:{...(init.body&&!(init.body instanceof FormData)?{'Content-Type':'application/json'}:{}),...init.headers}});
  if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Unable to connect. Please try again.');}
  return r.status===204?undefined as T:r.json();
}
function Lens({small=false}:{small?:boolean}){return <span className={'lens '+(small?'lens-small':'')}><span/><span/></span>;}
function FileIcon(){return <div className="file-icon"><FileText size={17}/></div>;}

export default function Home(){
  const [user,setUser]=useState<User|null>(null);const [loading,setLoading]=useState(true);
  const [health,setHealth]=useState<Health|null>(null);const [docs,setDocs]=useState<Doc[]>([]);const [chats,setChats]=useState<Chat[]>([]);
  const [active,setActive]=useState<string|null>(null);const [messages,setMessages]=useState<Message[]>([]);
  const [question,setQuestion]=useState('');const [sending,setSending]=useState(false);const [uploading,setUploading]=useState(false);
  const [error,setError]=useState('');const [notice,setNotice]=useState('');const [source,setSource]=useState<Source|null>(null);
  const [pageText,setPageText]=useState('');const [selected,setSelected]=useState<string[]>([]);const [search,setSearch]=useState('');
  const [sidebar,setSidebar]=useState(false);const [deleteTarget,setDeleteTarget]=useState<Doc|null>(null);
  const fileInput=useRef<HTMLInputElement>(null);const replacing=useRef<string|null>(null);const bottom=useRef<HTMLDivElement>(null);
  const accountRef=useRef<string|null>(null);const docsSignature=useRef('');const activeRef=useRef<string|null>(null);const sourceRef=useRef<Source|null>(null);
  useEffect(()=>{activeRef.current=active;},[active]);useEffect(()=>{sourceRef.current=source;},[source]);

  async function refreshDocs(){
    const account=accountRef.current;const next=await api<Doc[]>('/documents');if(account!==accountRef.current)return;
    const signature=next.map(d=>d.id+':'+d.version).sort().join('|');
    if(docsSignature.current&&docsSignature.current!==signature){
      setMessages([]);setSource(null);setNotice('Documents updated. Earlier answers were cleared to keep your information current.');
      const id=activeRef.current;if(id)void api<Message[]>('/chats/'+id+'/messages').then(setMessages).catch(()=>{});
    }
    docsSignature.current=signature;setDocs(next);setSelected(s=>s.filter(id=>next.some(d=>d.id===id)));
  }
  async function refreshChats(){const account=accountRef.current;const next=await api<Chat[]>('/chats');if(account===accountRef.current)setChats(next);}
  useEffect(()=>{void api<User>('/auth/me').then(u=>{accountRef.current=u.id;setUser(u);}).catch(()=>{}).finally(()=>setLoading(false));void api<Health>('/health').then(setHealth).catch(()=>{});},[]);
  useEffect(()=>{
    if(!user)return;
    void refreshDocs().catch(e=>setError(e.message));void refreshChats().catch(()=>{});
    const poll=setInterval(()=>{void refreshDocs().catch(()=>{});void api<Health>('/health').then(setHealth).catch(()=>setHealth(null));},4000);
    return ()=>clearInterval(poll);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[user]);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth'});},[messages,sending]);
  useEffect(()=>{
    setPageText('');if(!source)return;
    const current=source;
    void api<{text:string}>('/documents/'+source.documentId+'/pages/'+source.page).then(d=>{if(sourceRef.current===current)setPageText(d.text);}).catch(e=>setPageText(e.message));
  },[source]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),8000);return()=>clearTimeout(t);},[notice]);

  async function openChat(id:string){setActive(id);activeRef.current=id;setSource(null);setSidebar(false);setError('');try{setMessages(await api<Message[]>('/chats/'+id+'/messages'));}catch(e){setError((e as Error).message);}}
  async function newChat(){if(sending)return;setActive(null);activeRef.current=null;setMessages([]);setSource(null);setQuestion('');setSidebar(false);}
  async function uploadFile(file:File){
    const target=replacing.current;replacing.current=null;setUploading(true);setError('');
    try{
      const form=new FormData();form.append('file',file);
      await api('/documents'+(target?'/'+target+'/replace':''),{method:'POST',body:form});
      await refreshDocs();setNotice(target?'Replacement is processing. The current version remains available until the new one is ready.':'Your document is processing. It will appear as ready when indexing finishes.');
    }catch(e){setError((e as Error).message);}finally{setUploading(false);if(fileInput.current)fileInput.current.value='';}
  }
  async function ask(event?:FormEvent,text?:string){
    event?.preventDefault();const value=(text||question).trim();if(!value||sending)return;setSending(true);setError('');setQuestion('');
    let id=active;
    try{
      if(!id){const c=await api<Chat>('/chats',{method:'POST'});id=c.id;setActive(id);activeRef.current=id;}
      setMessages(m=>[...m,{id:'pending',role:'user',content:value,sources:[]}]);
      const answer=await api<Message>('/chats/'+id+'/messages',{method:'POST',body:JSON.stringify({question:value,documentIds:selected.length?selected:undefined})});
      setMessages(await api<Message[]>('/chats/'+id+'/messages'));void answer;await refreshChats();
    }catch(e){setError((e as Error).message);setQuestion(value);setMessages(m=>m.filter(x=>x.id!=='pending'));}finally{setSending(false);}
  }
  async function removeDocument(){
    if(!deleteTarget)return;
    try{await api('/documents/'+deleteTarget.id,{method:'DELETE'});setMessages([]);setSource(null);await refreshDocs();setNotice('Document, indexed passages, and saved answers have been removed.');setDeleteTarget(null);}catch(e){setError((e as Error).message);}
  }
  const ready=docs.filter(d=>d.version>0);const activeChat=chats.find(c=>c.id===active);

  if(loading)return <main className="loading-screen"><Lens/><LoaderCircle className="spin" size={20}/></main>;
  if(!user)return <Auth onAuth={u=>{accountRef.current=u.id;setUser(u);}}/>;
  return <div className="workspace">
    <input aria-label="Upload document" ref={fileInput} type="file" accept=".pdf,.txt,.md" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void uploadFile(f);}}/>
    {sidebar&&<button className="sidebar-shade" aria-label="Close menu" onClick={()=>setSidebar(false)}/>}
    <aside className={'sidebar '+(sidebar?'is-open':'')}>
      <div className="brand"><Lens small/><span>ViralLens<span className="brand-dot">.</span></span><button className="icon-button mobile-only" onClick={()=>setSidebar(false)} aria-label="Close sidebar"><PanelLeftClose size={18}/></button></div>
      <button className="new-chat" onClick={()=>void newChat()} disabled={sending}><Plus size={18}/>New conversation<span>↗</span></button>
      <div className="sidebar-section"><span>YOUR LIBRARY</span><span className="count">{docs.length}</span></div>
      {docs.length>3&&<label className="doc-search"><Search size={14}/><input aria-label="Find a document" placeholder="Find a document…" value={search} onChange={e=>setSearch(e.target.value)}/></label>}
      <div className="documents">
        {!docs.length?<div className="library-empty"><FolderOpen size={26}/><p>A little empty in here.</p><span>Add your first document below.</span></div>:docs.filter(d=>d.name.toLowerCase().includes(search.toLowerCase())).map(d=><div className={'document '+(selected.includes(d.id)?'document-selected':'')} key={d.id}>
          <button className="document-main" title={d.error||d.name} onClick={()=>setSelected(s=>s.includes(d.id)?s.filter(x=>x!==d.id):[...s,d.id])} aria-label={'Select '+d.name} aria-pressed={selected.includes(d.id)}>
            <FileIcon/><span className="document-info"><strong>{d.name}</strong><small>{d.status==='processing'?<><LoaderCircle className="spin" size={10}/>Processing{d.version>0?' replacement':''}</>:d.status==='failed'?<><AlertCircle size={10}/>Processing failed</>:<><span className="ready-dot"/>{d.pages} {d.pages===1?'page':'pages'} <span>·</span> v{d.version}</>}</small></span>{selected.includes(d.id)&&<Check size={13} className="selected-check"/>}
          </button>
          <div className="doc-actions"><button title={'Replace '+d.name} aria-label={'Replace '+d.name} onClick={()=>{replacing.current=d.id;fileInput.current?.click();}}><RefreshCw size={12}/></button><button title={'Delete '+d.name} aria-label={'Delete '+d.name} onClick={()=>setDeleteTarget(d)}><Trash2 size={12}/></button></div>
          {d.error&&<p className="doc-error">{d.error}</p>}
        </div>)}
      </div>
      <button className="upload-button" disabled={uploading} onClick={()=>{replacing.current=null;fileInput.current?.click();}}>{uploading?<LoaderCircle size={16} className="spin"/>:<Upload size={16}/>}Add documents<span>+</span></button>
      <p className="upload-hint">PDF, TXT, Markdown · up to 20 MB</p>
      <div className="sidebar-divider"/>
      <div className="sidebar-section"><span>CONVERSATIONS</span><MessageSquare size={13}/></div>
      <div className="chat-list">{chats.length?chats.map(c=><button key={c.id} className={'chat-item '+(active===c.id?'chat-active':'')} disabled={sending} onClick={()=>void openChat(c.id)}><MessageSquare size={14}/><span>{c.title}</span><ChevronRight size={12}/></button>):<p className="chat-empty">Your conversations will live here.</p>}</div>
      <div className="privacy-note"><ShieldCheck size={16}/><p>Yours, and only yours.<span>Your documents stay on this server.</span></p></div>
      <div className="user-card"><span className="avatar">{user.name.slice(0,1).toUpperCase()}</span><div><strong>{user.name}</strong><span>Personal workspace</span></div><button title="Sign out" aria-label="Sign out" disabled={sending||uploading} onClick={async()=>{await api('/auth/logout',{method:'POST'});accountRef.current=null;setSource(null);setNotice('');setError('');setUser(null);setDocs([]);setChats([]);setMessages([]);setSelected([]);setActive(null);docsSignature.current='';}}><LogOut size={16}/></button></div>
    </aside>
    <main className="main">
      <header className="topbar"><div><button className="icon-button mobile-only" aria-label="Open sidebar" onClick={()=>setSidebar(true)}><Menu size={20}/></button><span className="breadcrumb">Workspace</span><ChevronRight size={13}/><strong>{activeChat?.title||'New conversation'}</strong></div><div className="topbar-right"><span className={'model-status '+(health?.modelsReady?'online':'')}><i/>{health?.modelsReady?'Local models ready':'Models offline'}</span><span className="keycap">PRIVATE</span></div></header>
      {notice&&<div className="notice" role="status"><CheckCheck size={16}/><span>{notice}</span><button aria-label="Dismiss notification" onClick={()=>setNotice('')}><X size={14}/></button></div>}
      {error&&<div className="error-banner" role="alert"><AlertCircle size={17}/><span>{error}</span><button aria-label="Dismiss error" onClick={()=>setError('')}><X size={15}/></button></div>}
      <div className="main-body">
        <section className="conversation">
          <div className={'message-scroll '+(!messages.length?'empty-scroll':'')}>
            {!messages.length?<div className="welcome"><div className="welcome-mark"><Lens/><span className="spark spark-one">✦</span><span className="spark spark-two">✦</span></div><div className="eyebrow"><span/>LESS SEARCHING. MORE UNDERSTANDING.</div><h1>Your documents.<br/><em>A clearer perspective.</em></h1><p>Turn the pages you have into the answers you need.<br/>Ask a question. Follow the evidence.</p>
              {!docs.length?<button className="first-upload" disabled={uploading} onClick={()=>fileInput.current?.click()}><Plus size={17}/>Add your first document<ArrowUpRight size={16}/></button>:<div className="welcome-ready"><span className="ready-dot"/>{ready.length} {ready.length===1?'document':'documents'} ready to explore</div>}
              <div className="suggestions">{[{icon:<BookOpen size={18}/>,title:'See the bigger picture',text:'Summarize the key points in my documents.'},{icon:<Search size={18}/>,title:'Find the details',text:'What important dates and deadlines are mentioned?'},{icon:<ShieldCheck size={18}/>,title:'Read between the lines',text:'What conditions, exceptions, or exclusions should I know about?'}].map(s=><button key={s.title} disabled={!ready.length||!health?.modelsReady||sending} onClick={()=>void ask(undefined,s.text)}>{s.icon}<strong>{s.title}</strong><span>{s.text}</span><ArrowUpRight size={14}/></button>)}</div>
              <div className="welcome-foot"><ShieldCheck size={14}/>Private by design<span>·</span><Quote size={13}/>Sources with every answer<span>·</span><Sparkles size={13}/>No API credits</div>
            </div>:<div className="messages">{messages.map(m=><div key={m.id} className={'message '+m.role}>{m.role==='assistant'?<div className="assistant-avatar"><Lens small/></div>:<div className="message-avatar">{user.name.slice(0,1).toUpperCase()}</div>}<div className="message-body"><div className="message-author">{m.role==='assistant'?'ViralLens':user.name}<span>{m.role==='assistant'?'Grounded in your documents':'You'}</span></div><div className="message-content">{renderContent(m.content,m.sources,setSource)}</div>{m.sources.length>0&&<div className="source-chips">{m.sources.map(s=><button key={s.id} onClick={()=>setSource(s)}><span>{s.id}</span><FileText size={12}/><strong>{s.name}</strong><small>p. {s.page}</small><ArrowUpRight size={12}/></button>)}</div>}</div></div>)}{sending&&<div className="message assistant"><div className="assistant-avatar"><Lens small/></div><div className="message-body"><div className="message-author">ViralLens</div><div className="thinking"><span/><span/><span/><small>Finding evidence in your documents…</small></div></div></div>}<div ref={bottom}/></div>}
          </div>
          <div className="composer-wrap">
            <div className="scope-bar"><span><FolderOpen size={13}/>{selected.length?`${selected.length} selected ${selected.length===1?'document':'documents'}`:'All current documents'}<ChevronDown size={12}/></span>{selected.length>0&&<button onClick={()=>setSelected([])}>Clear selection</button>}<span className="scope-private"><ShieldCheck size={12}/>Only visible to you</span></div>
            <form className="composer" onSubmit={e=>void ask(e)}><textarea aria-label="Ask your documents" placeholder={ready.length?'Ask anything about your documents…':'Add a document to start exploring…'} value={question} onChange={e=>setQuestion(e.target.value)} maxLength={2000} rows={2} disabled={sending} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void ask();}}}/><div className="composer-bottom"><span><Sparkles size={13}/>Answers with a paper trail.</span><button type="submit" aria-label="Send question" disabled={!question.trim()||sending||!ready.length||!health?.modelsReady}>{sending?<LoaderCircle size={19} className="spin"/>:<ArrowUp size={20}/>}</button></div></form>
            <p className="composer-disclaimer">AI can make mistakes. Check the cited passages before making decisions.</p>
            {!health?.modelsReady&&<p className="model-offline-note">Local models aren’t connected yet. Follow the setup instructions in the README to get started.</p>}
          </div>
        </section>
        {source&&<aside className="evidence"><div className="evidence-header"><span><Quote size={16}/>SOURCE DETAILS</span><button aria-label="Close source" onClick={()=>setSource(null)}><X size={18}/></button></div><div className="evidence-file"><FileIcon/><div><strong>{source.name}</strong><span>Version {source.version} <span>·</span> Page {source.page}</span></div></div><div className="verified-label"><Check size={13}/>Exact passage verified</div><h3>The supporting passage</h3><blockquote>{source.quote}</blockquote><a className="open-source" href={'/api/documents/'+source.documentId+'/file#page='+source.page} target="_blank" rel="noreferrer">Open original document<ArrowUpRight size={16}/></a><div className="evidence-divider"/><h3>Page context</h3><p className="page-context">{pageText||'Loading page…'}</p><p className="source-note">A valid quote helps you check the answer. It does not guarantee that the AI interpreted it correctly.</p></aside>}
      </div>
    </main>
    {deleteTarget&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="delete-title"><div className="modal-icon"><Trash2 size={23}/></div><h2 id="delete-title">Remove this document?</h2><p><strong>{deleteTarget.name}</strong> and its indexed passages will be deleted. Saved answers in your workspace will also be cleared so old information cannot reappear.</p><div className="modal-actions"><button onClick={()=>setDeleteTarget(null)}>Keep document</button><button className="danger" onClick={()=>void removeDocument()}>Delete document</button></div></section></div>}
  </div>;
}

function renderContent(content:string,sources:Source[],onSource:(source:Source)=>void):ReactNode[]{return content.split(/(\[\d+\])/g).map((part,i)=>{const n=part.match(/^\[(\d+)\]$/);const source=n?sources.find(s=>s.id===Number(n[1])):null;return source?<button className="inline-citation" key={i} aria-label={'View source '+source.id} onClick={()=>onSource(source)}>{source.id}</button>:<span key={i}>{part}</span>;});}

function Auth({onAuth}:{onAuth:(user:User)=>void}){
  const [mode,setMode]=useState<'signup'|'login'>('signup');const [name,setName]=useState('');const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{onAuth(await api<User>('/auth/'+mode,{method:'POST',body:JSON.stringify({name,email,password})}));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <main className="auth-page"><section className="auth-story"><a href="/" className="brand auth-brand"><Lens small/><span>ViralLens<span className="brand-dot">.</span></span></a><div className="auth-story-body"><div className="auth-kicker"><span/>YOUR KNOWLEDGE, IN FOCUS</div><h1>There’s an answer<br/>in those pages.<br/><em>Let’s find it.</em></h1><p>A private space to think with your documents.<br/>Clear answers. Real sources. Less noise.</p><div className="preview-card"><div className="preview-file"><FileIcon/><span>Employee handbook.pdf</span><span>24 pages</span></div><div className="preview-question">How many days can I work remotely?</div><div className="preview-answer"><Lens small/><p>The policy allows up to <strong>3 remote days per week.</strong> <span className="preview-ref">1</span></p></div><div className="preview-quote"><Quote size={13}/><span>“Employees may work remotely for up to three days…”</span><strong>p. 8</strong></div><span className="preview-label">ILLUSTRATIVE EXAMPLE</span></div><div className="auth-benefits"><span><ShieldCheck size={16}/>Private documents</span><span><Quote size={16}/>Traceable answers</span><span><Sparkles size={16}/>Free local AI</span></div></div><div className="auth-story-footer">A little less searching. A lot more clarity.<span>© {new Date().getFullYear()} ViralLens</span></div></section><section className="auth-form-side"><div className="auth-form-container"><div className="form-eyebrow">WELCOME TO VIRALLENS</div><h2>{mode==='signup'?'Make room for clarity.':'Welcome back.'}</h2><p>{mode==='signup'?'Your documents have a lot to say. Start the conversation.':'Pick up where your curiosity left off.'}</p><div className="auth-tabs"><button onClick={()=>{setMode('signup');setError('');}} className={mode==='signup'?'selected':''}>Create an account</button><button onClick={()=>{setMode('login');setError('');}} className={mode==='login'?'selected':''}>Sign in</button></div><form onSubmit={e=>void submit(e)}>{mode==='signup'&&<label>Full name<input name="name" autoComplete="name" placeholder="Your name" value={name} onChange={e=>setName(e.target.value)} required maxLength={80}/></label>}<label>Email address<input type="email" name="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input name="password" type="password" autoComplete={mode==='signup'?'new-password':'current-password'} placeholder="At least 10 characters" value={password} onChange={e=>setPassword(e.target.value)} required minLength={10} maxLength={128}/></label>{error&&<div className="auth-error" role="alert"><AlertCircle size={15}/>{error}</div>}<button className="auth-submit" disabled={busy}>{busy?<LoaderCircle size={18} className="spin"/>:mode==='signup'?'Create your workspace':'Sign in to your workspace'}{!busy&&<ArrowUpRight size={18}/>}</button></form><div className="auth-private"><ShieldCheck size={16}/><p>Your files belong to you.<span>Document text is processed by local models on this server.</span></p></div><div className="auth-bottom">No subscription. No API key. Just your documents.</div></div></section></main>;
}
