const base=(process.env.OLLAMA_URL||'http://127.0.0.1:11434').replace(/\/$/,'');
for(const model of [process.env.EMBED_MODEL||'nomic-embed-text',process.env.CHAT_MODEL||'qwen2.5:1.5b']) {
  console.log('Downloading '+model+' (first run only)...');
  const r=await fetch(base+'/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false})});
  if(!r.ok)throw new Error('Unable to download '+model+'. Check Ollama and your internet connection.');
  const result=await r.json();if(result.error)throw new Error(result.error);console.log(model+' ready.');
}
console.log('Models ready. Run npm run dev and open http://localhost:3000');
export {};
