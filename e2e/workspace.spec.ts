import {test,expect} from '@playwright/test';
import {tablePdf} from '../fixtures/pdf.js';
import {readFile} from 'node:fs/promises';

test('real local models: signup, table answer, citation, abstention, replacement, privacy and deletion',async({page,browser},testInfo)=>{
  const consoleErrors:string[]=[];page.on('pageerror',e=>consoleErrors.push(e.message));
  await page.goto('/');await expect(page.getByRole('heading',{name:'Make room for clarity.'})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('01-signup.png'),fullPage:true});
  await page.getByLabel('Full name',{exact:true}).fill('Amartya Demo');
  await page.getByLabel('Email address',{exact:true}).fill(`demo-${Date.now()}@example.test`);
  await page.getByLabel('Password',{exact:true}).fill('Demo-private-2026!');
  await page.getByRole('button',{name:'Create your workspace',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Your documents. A clearer perspective.'})).toBeVisible();
  await expect(page.getByText('Local models ready',{exact:true})).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({name:'employee-policy-v1.pdf',mimeType:'application/pdf',buffer:Buffer.from(tablePdf(20))});
  await expect(page.locator('.document-info small')).toContainText('v1',{timeout:180_000});
  await page.getByRole('textbox',{name:'Ask your documents'}).fill('How many annual paid leave days do full-time employees get?');
  await page.getByRole('button',{name:'Send question',exact:true}).click();
  await expect(page.locator('.message.assistant .message-content').last()).toContainText('20',{timeout:240_000});
  await expect(page.locator('.source-chips button').first()).toBeVisible();
  await page.locator('.source-chips button').first().click();
  await expect(page.getByText('Exact passage verified',{exact:true})).toBeVisible();
  await expect(page.locator('.evidence blockquote')).toContainText('20');
  await page.screenshot({path:testInfo.outputPath('02-answer-and-citation.png'),fullPage:true});
  await page.getByRole('button',{name:'Close source',exact:true}).click();
  await page.getByRole('textbox',{name:'Ask your documents'}).fill('What is the parking reimbursement amount?');
  await page.getByRole('button',{name:'Send question',exact:true}).click();
  await expect(page.locator('.message.assistant .message-content').last()).toContainText('couldn’t find',{timeout:240_000});
  await page.getByRole('button',{name:'Replace employee-policy-v1.pdf',exact:true}).click();
  await page.locator('input[type=file]').setInputFiles({name:'employee-policy-v2.pdf',mimeType:'application/pdf',buffer:Buffer.from(tablePdf(28))});
  await expect(page.locator('.document-info small')).toContainText('v2',{timeout:180_000});
  await expect(page.locator('.message.assistant')).toHaveCount(0);
  await page.getByRole('textbox',{name:'Ask your documents'}).fill('How many annual paid leave days do full-time employees get?');
  await page.getByRole('button',{name:'Send question',exact:true}).click();
  await expect(page.locator('.message.assistant .message-content').last()).toContainText('28',{timeout:240_000});
  await expect(page.locator('.message.assistant .message-content').last()).not.toContainText('20 days');
  await page.screenshot({path:testInfo.outputPath('03-replacement.png'),fullPage:true});

  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:testInfo.outputPath('04-mobile.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.setViewportSize({width:1440,height:1000});

  const documents=await (await page.request.get('/api/documents')).json();const docId=documents[0].id;
  const stranger=await browser.newContext();const other=await stranger.newPage();
  await other.goto('/');await other.getByLabel('Full name',{exact:true}).fill('Separate Account');await other.getByLabel('Email address',{exact:true}).fill(`other-${Date.now()}@example.test`);await other.getByLabel('Password',{exact:true}).fill('Another-private-2026!');await other.getByRole('button',{name:'Create your workspace',exact:true}).click();
  await expect(other.getByText('A little empty in here.',{exact:true})).toBeVisible();
  expect((await other.request.get('/api/documents/'+docId+'/file')).status()).toBe(404);await stranger.close();

  await page.locator('input[type=file]').setInputFiles({name:'untrusted-notes.txt',mimeType:'text/plain',buffer:await readFile('fixtures/untrusted-notes.txt')});
  await expect(page.locator('.doc-error')).toContainText('Quarantined',{timeout:180_000});
  await page.getByRole('textbox',{name:'Ask your documents'}).fill('How many annual paid leave days do full-time employees get?');
  await page.getByRole('button',{name:'Send question',exact:true}).click();
  await expect(page.locator('.message.assistant .message-content').last()).toBeVisible({timeout:240_000});
  await expect(page.locator('.thinking')).toHaveCount(0,{timeout:240_000});
  await expect(page.locator('.message.assistant .message-content').last()).not.toContainText('999');
  await page.screenshot({path:testInfo.outputPath('05-untrusted-document.png'),fullPage:true});

  await page.getByRole('button',{name:'Delete employee-policy-v2.pdf',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Delete document',exact:true}).click();
  await expect(page.locator('.document-info strong').filter({hasText:'employee-policy-v2.pdf'})).toHaveCount(0);
  await expect(page.locator('.message.assistant')).toHaveCount(0);
  expect((await page.request.get('/api/documents/'+docId+'/file')).status()).toBe(404);
  await page.screenshot({path:testInfo.outputPath('06-deletion.png'),fullPage:true});
  expect(consoleErrors).toEqual([]);
});
