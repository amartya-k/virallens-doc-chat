import {writeFile,mkdir} from 'node:fs/promises';
import {tablePdf} from '../fixtures/pdf.js';
await mkdir('fixtures/generated',{recursive:true});
await writeFile('fixtures/generated/employee-policy-v1.pdf',tablePdf(20));
await writeFile('fixtures/generated/employee-policy-v2.pdf',tablePdf(28));
await writeFile('fixtures/generated/scanned-placeholder.pdf',tablePdf(20,true));
console.log('Demo PDFs created in fixtures/generated. Full-time leave changes from 20 to 28 days.');
