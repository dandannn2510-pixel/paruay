// Print the exact same Thai text and images as /manual with embedded local fonts.
import {testBrowser} from '../tests/browser.mjs';
import {chapters} from '../src/data/manual.js';
import {copyFileSync} from 'node:fs';
await testBrowser(async context=>{
  const page=await context.newPage();
  await page.goto('/manual');
  await page.locator('.hand-cover').waitFor();
  await page.emulateMedia({media:'print'});
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(img=>img.decode()));
    for(const link of document.querySelectorAll('figure a')) link.removeAttribute('href');
  });
  const errors=await page.locator('.handbook article').evaluateAll(nodes=>nodes.filter(n=>
    n.querySelector('.hand-note').getBoundingClientRect().bottom > n.querySelector('footer').getBoundingClientRect().top - 6
  ).map(n=>n.id));
  if(errors.length) throw new Error('Page overflow: '+errors.join(','));
  await page.pdf({path:'public/manual/paruay.pdf',format:'A4',printBackground:true,preferCSSPageSize:true,outline:true,tagged:true});
  copyFileSync('public/manual/paruay.pdf','dist/manual/paruay.pdf');
  console.log('Generated PDF for '+chapters.length+' chapters');
});