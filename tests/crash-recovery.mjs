// Crash only disposable mobile Chromium test processes. No production session, no external HTTP.
import {chromium,devices} from 'playwright-core';
import {mkdtempSync,rmSync} from 'node:fs';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export async function crashRecovery({make,login,query,executablePath}){
  const profile=mkdtempSync('node_modules/paruay-crash-');
  let c,p;
  async function open(initial=false){
    c=await chromium.launchPersistentContext(profile,{...devices['Pixel 5'],executablePath,
      headless:true,serviceWorkers:'block',args:['--disable-breakpad','--disable-crash-reporter']});
    p=await make(c);
    await login(p,0,initial);
  }
  async function stop(){
    const session=await c.newCDPSession(p);
    const exit=c.waitForEvent('close',{timeout:15000});
    await Promise.all([exit,session.send('Browser.crash').catch(()=>null)]);
    await wait(500);
  }
  async function check(n){
    await p.evaluate(()=>shop.triggerSyncNow());
    await p.waitForFunction(count=>shop.salesHistory.length===count&&shop.products[0]?.stock===20-count,n);
    const result=await query('select count(*)::int n,coalesce(sum(total_satang),0)::int amount,(select stock_quantity::int from store_products) stock from sales');
    assert.deepEqual(result,[{n,amount:n*700,stock:20-n}]);
  }
  try{
    await open(true);
    await p.evaluate(()=>shop.addProduct({name:'Water',stock:20,sellPrice:7,costPrice:3,barcode:'9999'}));
    await wait(900);
    await check(0);
    for(let i=1;i<=4;i++){
      await c.setOffline(true);
      await p.evaluate(()=>shop.addToCart(shop.products[0]));
      await p.waitForFunction(()=>shop.cart.length===1);
      await wait(650);
      const result=await p.evaluate(async key=>!!await shop.checkoutSale({idempotencyKey:key,cashReceived:7}),'crash-'+i);
      assert.equal(result,true);
      await stop();
      await open();
      await check(i);
      console.log('PASS crash after offline commit',i);
    }
    await c.setOffline(true);
    await p.evaluate(()=>shop.addToCart(shop.products[0]));
    await p.waitForFunction(()=>shop.cart.length===1);
    await wait(650);
    await stop();
    await open();
    await check(4);
    assert.equal(await p.evaluate(()=>shop.cart.length),1);
    console.log('PASS before payment, cart retained and no phantom receipt');
  }finally{
    if(c)await c.close().catch(()=>{});
    if(/^node_modules[\\/]paruay-crash-[\w-]{6}$/.test(profile))rmSync(profile,{recursive:true,force:true,maxRetries:5});
  }
}