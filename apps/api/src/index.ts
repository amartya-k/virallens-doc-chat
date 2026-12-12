import { resolve } from 'node:path';
import { openStore } from './store.js';
import { OllamaModels } from './models.js';
import { createApp } from './app.js';
const db=openStore(resolve(process.env.DATA_DIR||'../../data','virallens.sqlite'));
const {app}=createApp(db,new OllamaModels());
const server=app.listen(Number(process.env.PORT||4000),'0.0.0.0',()=>console.log('ViralLens API listening on port '+(process.env.PORT||4000)));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>{db.close();process.exit(0);}));
