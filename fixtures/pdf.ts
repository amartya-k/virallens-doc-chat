/** Small generated text PDF. No external fixture downloads or binary dependencies. */
export function tablePdf(leave=20,blank=false):Uint8Array {
  const escape=(s:string)=>s.replace(/([\\()])/g,'\\$1');
  const lines=blank?[]:[
    {x:50,y:760,text:'NORTHSTAR EMPLOYEE POLICY - 2026'},
    {x:50,y:725,text:'Benefit'}, {x:250,y:725,text:'Full-time'}, {x:380,y:725,text:'Part-time'},
    {x:50,y:700,text:'Annual paid leave'}, {x:250,y:700,text:leave+' days'}, {x:380,y:700,text:'10 days'},
    {x:50,y:675,text:'Remote working'}, {x:250,y:675,text:'3 days per week'}, {x:380,y:675,text:'1 day per week'},
    {x:50,y:630,text:'Effective January 2026. This version supersedes all prior policies.'},
  ];
  const stream=lines.map(l=>`BT /F1 12 Tf 1 0 0 1 ${l.x} ${l.y} Tm (${escape(l.text)}) Tj ET`).join('\n');
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
  let pdf='%PDF-1.4\n';const offsets=[0];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  const start=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>n.toString().padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
