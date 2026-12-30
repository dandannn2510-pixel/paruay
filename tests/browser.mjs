import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export async function testBrowser(run, { serviceWorkers = 'block' } = {}) {
  const cache = join(homedir(), '.cache/puppeteer/chrome');
  const executablePath = process.env.CHROME_PATH || [
    chromium.executablePath(),
    ...(existsSync(cache) ? readdirSync(cache).sort().reverse().map(v => join(cache,v,'chrome-win64/chrome.exe')) : []),
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium','/usr/bin/google-chrome',
  ].find(file=>existsSync(file));
  const browser = await chromium.launch({executablePath});
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 4399, open: false } });
  const baseURL = server.resolvedUrls.local[0];
  const context = await browser.newContext({baseURL, locale:'th-TH', ignoreHTTPSErrors:true, serviceWorkers});
  // Exercise only the local build. Keep demo sales and test reports off real services.
  await context.route('**/*', route=>route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
  context.setDefaultTimeout(5000);
  const errors=[];
  context.on('page',page=>page.on('pageerror',e=>errors.push(e)));
  try { await run(context, baseURL, executablePath); if(errors.length) throw errors[0]; }
  finally { await browser.close(); await server.close(); }
}
export async function shot(page,path,selector='body') {
  await page.locator(selector).first().waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(350);
  await page.screenshot({path,animations:'disabled'});
}
