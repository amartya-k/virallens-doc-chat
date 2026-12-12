import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export type PageText = {page:number;text:string};
export async function extract(bytes:Uint8Array,mime:string):Promise<PageText[]> {
  if(mime==='text/plain' || mime==='text/markdown') {
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\u0000/g,'');
    if(text.trim().length<20) throw new Error('This file has too little readable text.');
    if(text.length>1_000_000) throw new Error('Document exceeds the 1 million character limit.');
    return [{page:1,text}];
  }
  const task=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});
  const pdf=await task.promise;
  try {
    if(pdf.numPages>300) throw new Error('Please upload a PDF with at most 300 pages.');
    const pages:PageText[]=[]; let total=0;
    for(let n=1;n<=pdf.numPages;n++) {
      const page=await pdf.getPage(n); const content=await page.getTextContent();
      const items=content.items.filter((x):x is Extract<typeof x,{str:string}>=>'str' in x).filter(x=>x.str.trim());
      // Cluster by baseline, then sort horizontally. Tabs preserve table columns.
      const rows:{y:number;items:typeof items}[]=[];
      for(const item of items.sort((a,b)=>b.transform[5]-a.transform[5]||a.transform[4]-b.transform[4])) {
        const y=item.transform[5]; let row=rows.find(r=>Math.abs(r.y-y)<Math.max(2,Math.abs(item.transform[3])*0.22));
        if(!row){row={y,items:[]};rows.push(row);} row.items.push(item);
      }
      const text=rows.map(r=>r.items.sort((a,b)=>a.transform[4]-b.transform[4]).map((item,i,arr)=>{
        if(i===0)return item.str;
        const prev=arr[i-1];const gap=item.transform[4]-(prev.transform[4]+prev.width);
        return (gap>Math.max(12,Math.abs(item.transform[3])*1.5)?'\t':' ')+item.str;
      }).join('')).join('\n').replace(/\u0000/g,'');
      total+=text.length;
      if(total>1_000_000) throw new Error('Document exceeds the 1 million character limit.');
      if(text.trim()) pages.push({page:n,text});
      page.cleanup();
    }
    if(total<40) throw new Error('No readable text found. Scanned/image-only PDFs need OCR and are not supported in this version.');
    if(pages.length<pdf.numPages) throw new Error('Some pages contain no readable text. Use an OCR-processed PDF so no pages are silently omitted.');
    return pages;
  } finally {await task.destroy();}
}

export function chunkPages(pages:PageText[]) {
  const chunks:PageText[]=[];
  for(const page of pages) {
    let current='';let prefix='';
    for(const raw of page.text.split('\n')) {
      // Bound unusually long lines without dropping any characters.
      const lines=raw.match(/[\s\S]{1,1600}/g)||[''];
      for(const line of lines) {
        if(current.length+line.length>1900 && current) {
          chunks.push({page:page.page,text:current.trim()});
          prefix=current.split('\n').slice(-2).join('\n').slice(-250);current=prefix+'\n';
        }
        current+=line+'\n';
      }
    }
    if(current.trim())chunks.push({page:page.page,text:current.trim()});
  }
  if(chunks.length>2000)throw new Error('Document is too large to index. Please split it.');
  return chunks;
}
