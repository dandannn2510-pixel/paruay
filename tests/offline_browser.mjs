import { testBrowser } from './browser.mjs';
import assert from 'node:assert/strict';

// Use an isolated browser profile to test a first visit followed by a cold offline reload.
await testBrowser(async context => {
  const page = await context.newPage();
  await page.goto('/');
  await page.locator('.shop-window').waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, {timeout:10000});
  await page.getByRole('button',{name:'ลองใช้ร้านตัวอย่าง',exact:true}).first().click();
  await page.locator('.select-product').first().waitFor();
  await page.waitForLoadState('networkidle');
  await context.setOffline(true);
  const response=await page.reload({waitUntil:'domcontentloaded'});
  assert.equal(response.fromServiceWorker(),true);
  await page.locator('.select-product').first().waitFor();
  // Browser network hints can stay true. This local path bypasses the worker entirely.
  const canReachServer = await page.evaluate(() => fetch('/api/connectivity-check', {cache:'no-store'}).then(()=>true,()=>false));
  assert.equal(canReachServer, false);
  console.log('Offline reload after first visit reached the demo register');
}, { serviceWorkers:'allow' });
