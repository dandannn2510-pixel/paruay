// Real elapsed time, isolated fixture database. Count only reconciled bills.
import {appendFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
export async function soak(devices,query){
  const short=process.argv.includes('--quick');
  const path=short?'node_modules/quick-soak':'node_modules/soak24';
  const count=short?5:1440, period=short?2000:60000;
  const start=Date.now(),origin=performance.now();
  let bills=0,maxLate=0;
  function log(status,error){
    const entry={status,pid:process.pid,start:new Date(start),at:new Date(),target:new Date(start+count*period),
      elapsedSeconds:Math.round((performance.now()-origin)/1000),bills,baht:bills*7,maxLateMs:Math.round(maxLate),error};
    appendFileSync(path+'.jsonl',JSON.stringify(entry)+'\n');
    writeFileSync(path+'.json',JSON.stringify(entry,null,2));
  }
  async function reconcile(){
    await Promise.all(devices.map(p=>p.evaluate(()=>shop.triggerSyncNow())));
    const state=await query('select count(*)::int n,sum(total_satang)::int cash,(select stock_quantity::int from store_products) stock from sales');
    assert.deepEqual(state,[{n:bills,cash:bills*700,stock:2000-bills}]);
    for(const p of devices) await p.waitForFunction(n=>shop.products[0]?.stock===2000-n&&shop.pendingSyncCount===0,bills);
  }
  log('START');
  try {
    await devices[0].evaluate(()=>shop.addProduct({name:'Soak',barcode:'34567',sellPrice:7,costPrice:3,stock:2000}));
    await delay(900);
    for(let i=0;i<count;i++){
      const p=devices[i%2];
      await delay(Math.max(0,origin+i*period-performance.now()));
      maxLate=Math.max(maxLate,performance.now()-origin-i*period,Date.now()-start-i*period);
      if(!short)assert.ok(maxLate<60000,'Gap longer than one interval');
      await p.evaluate(()=>shop.triggerSyncNow());
      await p.waitForFunction(n=>shop.products[0]?.stock===2000-n,i);
      await p.evaluate(()=>shop.addToCart(shop.products[0]));
      await p.waitForFunction(()=>shop.cart.length===1);
      assert.ok(await p.evaluate(async k=>!!await shop.checkoutSale({cashReceived:7,idempotencyKey:k}),'soak-'+i));
      await p.waitForFunction(()=>shop.cart.length===0);
      await delay(500);
      bills++;
      await reconcile();
      log('RUNNING');
    }
    await delay(Math.max(0,origin+count*period-performance.now()));
    await reconcile();
    assert.ok(Date.now()-start>=period*count-10);
    assert.ok(Date.now()-start<period*count+60000);
    assert.ok(!process.exitCode);
    log('PASS');
  } catch(e){log('FAIL',e.message);throw e;}
}