import {describe,it,expect} from 'vitest';
import {extract,chunkPages} from '../src/extract.js';
import {tablePdf} from '../../../fixtures/pdf.js';
describe('PDF extraction and chunking',()=>{
  it('preserves table row relationships and source page numbers',async()=>{
    const pages=await extract(tablePdf(),'application/pdf');expect(pages).toHaveLength(1);expect(pages[0].page).toBe(1);
    const lines=pages[0].text.split('\n');expect(lines.find(l=>l.includes('Annual paid leave'))).toMatch(/Annual paid leave\s+20 days\s+10 days/);
    expect(lines.find(l=>l.includes('Benefit'))).toMatch(/Benefit\s+Full-time\s+Part-time/);
    expect(chunkPages(pages)[0].page).toBe(1);
  });
  it('rejects image-only or blank PDFs instead of silently indexing an empty file',async()=>{await expect(extract(tablePdf(20,true),'application/pdf')).rejects.toThrow('No readable text');});
  it('bounds chunks, preserves page metadata and does not lose long-line content',()=>{
    const pages=[{page:7,text:'A'.repeat(6000)+'\nFINAL_UNIQUE_SENTINEL'}];const chunks=chunkPages(pages);expect(chunks.length).toBeGreaterThan(2);expect(chunks.every(c=>c.page===7&&c.text.length<2100)).toBe(true);expect(chunks.map(c=>c.text).join('')).toContain('FINAL_UNIQUE_SENTINEL');
  });
  it('rejects invalid UTF-8 text and documents over the character budget',async()=>{
    await expect(extract(new Uint8Array([255,254,253]),'text/plain')).rejects.toThrow();
    await expect(extract(new TextEncoder().encode('x'.repeat(1_000_001)),'text/plain')).rejects.toThrow('limit');
  });
});
