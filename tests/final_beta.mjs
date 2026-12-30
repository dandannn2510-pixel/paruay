// Local integration only. Real React providers and SQL, simulated Auth and REST transport.
import {readFileSync} from 'node:fs';
import {build} from 'vite';
import assert from 'node:assert/strict';
import {testBrowser} from './browser.mjs';
import {db,bootstrap,owner,other,asUser,exec,query} from './fixture-db.mjs';
const bundle = await build({configFile:false,envFile:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"','import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://fixture.invalid'),
    'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('fixture-only')},
  build:{write:false,lib:{entry:'tests/fixture-entry.jsx',name:'probe',formats:['iife']}}});
const code=(bundle[0]||bundle).output.find(o=>o.type==='chunk').code;
const row=async(sql,args=[])=> (await db.query(sql,args)).rows;
const flag=(label,value)=>{console.log(value?'PASS':'FAIL',label);if(!value)process.exitCode=1};
await bootstrap();
await exec("INSERT INTO profiles(id,email) VALUES ('"+owner+"','owner@example.org'),('"+other+"','other@example.org') ON CONFLICT DO NOTHING; UPDATE profiles SET is_platform_admin=true WHERE id='"+owner+"'");
await asUser(owner);
await exec(`SELECT set_config('request.jwt.claims','{"aal":"aal1"}',false)`);
const allowed=await query('select is_platform_admin() ok');
flag('AAL1 admin must be denied', !allowed[0].ok);
if(allowed[0].ok) console.log('AAL1 overview returned', (await query('select admin_beta_overview()')).length);
await exec('reset role;update profiles set is_platform_admin=false');
const shops=[];
for(const uid of [owner,other]){
  await asUser(uid);
  const [s]=await query("select id from create_store_with_owner('Test','shop"+shops.length+"','grocery','test@example.org')");
  shops.push(s.id);
}
const [first]=shops;
await exec('reset role; alter table auth.users add column created_at timestamptz, add column last_sign_in_at timestamptz');
await exec(readFileSync('scripts/final-beta-readonly.sql','utf8'));
console.log('PASS read-only SQL syntax in fixture');
const credentials=new Map();
let lastSale;
async function api(req){
  const url=new URL(req.url()), key=url.pathname.split('/').pop(), b=req.postDataJSON()||{};
  const uid=req.headers().authorization?.endsWith(other)?other:owner;
  if(key==='signup') credentials.set(b.email,b.password);
  if(key==='signup'||key==='token'){
    if(b.refresh_token==='fixture-owner') b.email='owner@example.org';
    else assert.equal(credentials.get(b.email),b.password);
    const id=b.email.startsWith('other')?other:owner;
    const now=new Date().toISOString();
    return {access_token:'fixture-'+id,refresh_token:id===owner?'fixture-owner':'fixture-other',expires_in:3600,token_type:'bearer',
      user:{email:b.email,id,email_confirmed_at:now,created_at:now,user_metadata:{full_name:'Test'}}};
  }
  await asUser(uid);
  if(key==='export_shop_v3') return (await row('SELECT export_shop_v3($1) AS result',[b.p_store]))[0].result;
  if(key==='restore_shop_v3') return (await row('SELECT restore_shop_v3($1,$2) AS result',[b.p_store,b.p_archive]))[0].result;
  if(key==='profiles')return {full_name:'Test'};
  if(key==='is_platform_admin')return false;
  if(key==='get_my_stores')return query('select * from get_my_stores()');
  if(['record_sale_beta','reverse_sale_beta'].includes(key)){
    if(key==='record_sale_beta')lastSale=req;
    const args=Object.keys(b);
    assert(args.every(k=>/^p_[a-z_]+$/.test(k)));
    const call='select '+key+'('+args.map((k,i)=>k+' => $'+(i+1)).join(',')+') result';
    return (await row(call,args.map(k=>typeof b[k]==='object'?JSON.stringify(b[k]):b[k])))[0].result;
  }
  if(key==='store_products'&&req.method()==='POST'){
    const list=Array.isArray(b)?b:[b],cols=Object.keys(list[0]);
    assert(cols.every(k=>/^[a-z_]+$/.test(k)));
    const names=cols.join(',');
    await row('insert into store_products('+names+') select '+names+' from jsonb_populate_recordset(null::store_products,$1) on conflict(id) do update set stock_quantity=excluded.stock_quantity',[JSON.stringify(list)]);
    return {id:list[0].id};
  }
  if(['store_products','sales','expenses','online_orders'].includes(key)){
    const limit=Number(url.searchParams.get('limit')||1000);
    return row('select * from '+key+' where store_id=$1 order by created_at desc,id limit $2',[url.searchParams.get('store_id').slice(3),limit]);
  }
  return [];
}
let pending=Promise.resolve(),loseReply=false;
await testBrowser(async(ctx,base,executablePath)=>{
  const make=async(existing)=>{
    const c=existing||await ctx.browser().newContext({serviceWorkers:'block'});
    await c.routeWebSocket(/.*/,()=>{});
    await c.route('**/*',async r=>{
      const req=r.request();
      if(req.url()===base)return r.fulfill({contentType:'text/html',body:'<body></body>'});
      if(!req.url().startsWith('https://fixture.invalid/'))return r.abort();
      pending=pending.then(()=>api(req)).then(json=>{
        if(loseReply && req.url().includes('record_sale_beta')){
          loseReply=false;
          return r.abort();
        }
        return r.fulfill({json});
      }).catch(e=>{
        console.error(req.url().split('?')[0],e.message);process.exitCode=1;
        return r.fulfill({status:400,json:{message:e.message}});
      });
      await pending;
    });
    const p=await c.newPage();
    p.on('pageerror',e=>console.error(e.message));
    p.setDefaultTimeout(9000);
    await p.goto(base);
    await p.addScriptTag({content:code});
    await p.waitForFunction(()=>window.auth&&window.shop);
    return p;
  };
  async function login(p,idx=0,signup=false){
    const input={email:idx?'other@example.org':'owner@example.org',password:'fixtureOnly123',fullName:'Test',termsAccepted:true};
    if(signup)assert.ok(await p.evaluate(async i=>(await auth.signUp(i)).success,input));
    assert.ok(await p.evaluate(async i=>(await auth.signIn(i)).success,input));
    await p.waitForFunction(id=>shop.storeId===id&&shop.cloudSyncStatus==='connected',shops[idx]);
  }
  if(process.argv.includes('--crash')){
    const {crashRecovery}=await import('./crash-recovery.mjs');
    return crashRecovery({make,login,query,executablePath});
  }
  if(process.argv.includes('--soak')){
    const {soak}=await import('./soak.mjs');
    const a=await make(),b=await make();
    await login(a,0,true);await login(b);
    return soak([a,b],query);
  }
  if(!process.argv.includes('--backup')){
  const notice=await make();
  await notice.locator('.onboarding-page input').first().fill('Test');
  for(let i=0;i<3;i++) await notice.locator('.onboarding-actions .btn-primary').click();
  await notice.getByText(/รุ่นทดลองฟรี .*Beta.*เงินจริง.*เฉพาะเครื่องนี้/).waitFor();
  await notice.getByRole('button',{name:'เปิดร้านและเริ่มขายเลย'}).waitFor();
  console.log('PASS pre-create notice');
  await notice.context().close();
  const a=await make(),b=await make();
  await login(a,0,true);await login(b);
  console.log('PASS simulated signup and second context login');
  await a.evaluate(()=>shop.addProduct({name:'Water',stock:10,sellPrice:7,costPrice:3,barcode:'98765'}));
  const sync=async p=>{await p.evaluate(()=>shop.triggerSyncNow());await p.waitForTimeout(200)};
  const both=()=>Promise.all([a,b].map(sync));
  const sale=async(p,key)=>{
    await p.evaluate(()=>shop.addToCart(shop.products[0]));
    await p.waitForFunction(()=>shop.cart.length===1);
    await p.evaluate(k=>shop.checkoutSale({idempotencyKey:k,cashReceived:7}),key);
    await p.waitForTimeout(600);
  };
  const check=async(qty,n)=>{
    await both();
    const values=await Promise.all([a,b].map(p=>p.evaluate(()=>[shop.products[0]?.stock,shop.salesHistory.length])));
    console.log('stock and bills',values);
    assert.deepEqual(values,[[qty,n],[qty,n]]);
  };
  await a.waitForTimeout(600);
  await check(10,0);
  await b.evaluate(()=>shop.openNewShift(100));
  await b.evaluate(()=>shop.addToCart(shop.products[0]));
  await b.waitForFunction(()=>shop.cart.length===1);
  const aborted=await b.evaluate(async()=>{
    const original=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
      const tx=original.apply(this,args);
      if(Array.isArray(args[0]) && args[0].includes('sync_queue')) queueMicrotask(()=>tx.abort());
      return tx;
    };
    try {return await shop.checkoutSale({cashReceived:7,idempotencyKey:'abort'});}
    finally {IDBDatabase.prototype.transaction=original;}
  });
  assert.equal(aborted,null);
  assert.deepEqual(await b.evaluate(()=>[shop.products[0].stock,shop.cart.length,shop.salesHistory.length]),[10,1,0]);
  console.log('PASS interrupted local transaction did not confirm sale or remove cart');
  await b.evaluate(()=>shop.checkoutSale({idempotencyKey:'first',cashReceived:7}));
  await b.waitForTimeout(600);
  await check(9,1);
  await pending;
  assert.ok((await api(lastSale)).duplicate);
  await check(9,1);
  await b.evaluate(()=>shop.refundOrVoidSale({saleId:shop.salesHistory[0].id,reason:'test'}));
  await b.waitForTimeout(600);
  await check(10,1);
  await b.context().setOffline(true);
  await sale(b,'second');
  await sync(a);
  assert.equal(await a.evaluate(()=>shop.products[0].stock),10);
  assert.equal(await b.evaluate(()=>shop.products[0].stock),9);
  await b.context().setOffline(false);
  await b.waitForTimeout(800);
  await check(9,2);
  const closed=await b.evaluate(()=>shop.closeShift({actualCash:107}));
  console.log('cash expected, actual',closed.expectedCashSatang,closed.actualCashSatang);
  flag('shift after return',closed.cashDifferenceSatang===0);
  await Promise.all([sale(a,'third'),sale(b,'fourth')]);
  await check(7,4);
  await pending;
  await asUser(other);
  assert.equal((await query("select * from sales where store_id='"+first+"'")).length,0);
  await b.context().close();
  const foreign=await make();
  await login(foreign,1,true);
  assert.equal(await foreign.evaluate(()=>shop.products.length),0);
  await foreign.evaluate(()=>shop.addProduct({name:'Other',stock:42,sellPrice:5,barcode:'98765'}));
  await foreign.waitForTimeout(600);
  await Promise.all([sync(a),sync(foreign)]);
  assert.deepEqual(await a.evaluate(()=>shop.products.map(p=>p.stock)),[7]);
  assert.deepEqual(await foreign.evaluate(()=>shop.products.map(p=>p.stock)),[42]);
  assert.equal(await foreign.evaluate(()=>shop.salesHistory.length),0);
  console.log('PASS two stores, same barcode, distinct stocks');
  await foreign.context().close();
  const afterClose=await make();
  await login(afterClose);
  loseReply=true;
  await sale(a,'lost-reply');
  await sync(a);
  await sync(afterClose);
  assert.equal(loseReply,false);
  assert.equal(await afterClose.evaluate(()=>shop.salesHistory.length),5);
  assert.equal(await afterClose.evaluate(()=>shop.products[0].stock),6);
  console.log('PASS lost response after server commit, retry once');
  await a.context().setOffline(true);
  await a.evaluate(()=>shop.addToCart(shop.products[0]));
  await a.waitForFunction(()=>shop.cart.length===1);
  const ok=await a.evaluate(async()=>!!await shop.checkoutSale({cashReceived:7,idempotencyKey:'power-cut'}));
  assert.ok(ok);
  const saved=a.context();
  await a.close({runBeforeUnload:false});
  await saved.setOffline(false);
  const reopened=await saved.newPage();
  await reopened.goto(base);
  await reopened.addScriptTag({content:code});
  await reopened.waitForFunction(()=>window.shop && window.auth);
  await login(reopened);
  await sync(afterClose);
  assert.equal(await afterClose.evaluate(()=>shop.products[0].stock),5);
  console.log('PASS close tab immediately after offline commit and reopen');
  const refunded=await reopened.evaluate(()=>shop.refundOrVoidSale({saleId:shop.salesHistory.find(x=>x.idempotencyKey==='second').id,reason:'after close'}));
  assert.ok(refunded.success);
  await reopened.waitForTimeout(500);
  await sync(afterClose);
  assert.equal(await afterClose.evaluate(()=>shop.products[0].stock),6);
  console.log('PASS return after previous shift closed, stock restored');
  await reopened.evaluate(()=>shop.addProduct({name:'Day',stock:120,sellPrice:7,costPrice:3,barcode:'333333'}));
  await reopened.waitForTimeout(500);
  await saved.setOffline(true);
  for(let i=0;i<100;i++){
    await reopened.evaluate(()=>shop.addToCart(shop.products.find(x=>x.name==='Day')));
    await reopened.waitForFunction(()=>shop.cart.length===1);
    assert.ok(await reopened.evaluate(async k=>!!await shop.checkoutSale({cashReceived:7,idempotencyKey:k}),'day'+i));
    await reopened.waitForFunction(()=>shop.cart.length===0);
  }
  await saved.setOffline(false);
  await reopened.waitForTimeout(3000);
  await sync(reopened);
  await sync(afterClose);
  assert.equal(await afterClose.evaluate(()=>shop.products.find(x=>x.name==='Day').stock),20);
  assert.equal(await afterClose.evaluate(()=>shop.salesHistory.filter(x=>x.idempotencyKey.startsWith('day')).length),100);
  console.log('PASS offline 100 bills then online, counted on second device');
  await saved.close();await afterClose.context().close();
  }
  if(process.argv.includes('--backup')){
    await exec(`reset role; begin;
    insert into store_products(store_id,custom_name,local_barcode,stock_quantity)
    select '${first}','item'||i,i::text,10 from generate_series(1,1000) i;
    insert into sales(store_id,idempotency_key,bill_number,subtotal_satang,total_satang)
    select '${first}',i::text,i::text,1234,1234 from generate_series(1,10000) i;
    insert into sale_items(store_id,sale_id,store_product_id,product_name_snapshot,qty_sold,qty_base_deducted,line_total_satang)
    select s.store_id,s.id,p.id,p.custom_name,1,1,1234 from sales s join store_products p
    on p.local_barcode=((s.bill_number::int-1)%1000+1)::text and p.store_id=s.store_id;
    insert into payments(store_id,sale_id,method,amount_satang)
    select store_id,id,'cash',total_satang from sales;
    insert into expenses(store_id,category,description,amount_satang)
    select '${first}','other','expense'||i,500 from generate_series(1,300) i;
    insert into customers(store_id,member_code,display_name)
    select '${first}',i::text,'member'||i from generate_series(1,50) i;
    insert into inventory_movements(store_id,store_product_id,movement_type,qty_base_delta)
    select store_id,id,'restock',10 from store_products where store_id='${first}';`);
    const stats=async()=> {
      await exec('reset role');
      return (await query(`select
        (select count(*) from store_products)::int products,
        (select count(*) from sales)::int sales,
        (select coalesce(sum(total_satang),0) from sales)::int revenue,
        (select count(*) from expenses)::int expenses,
        (select coalesce(sum(amount_satang),0) from expenses)::int cost,
        (select count(*) from customers)::int customers,
        (select count(*) from inventory_movements)::int movements`))[0];
    };
    const before=await stats();
    console.log('source',JSON.stringify(before));
    const p=await make();
    await login(p,0,true);
    const copy=await p.evaluate(async()=>JSON.stringify(await shop.exportStoreBackup()));
    const summarize=str=>{
      const x=JSON.parse(str);
      return {products:x.products.length,sales:x.salesHistory.length,revenue:x.salesHistory.reduce((n,t)=>n+t.totalSatang,0),
        expenses:x.expenses.length,cost:x.expenses.reduce((n,t)=>n+t.amountSatang,0),customers:x.customers.length,movements:x.stockMovements.length};
    };
    const file=summarize(copy);
    console.log('file',JSON.stringify(file));
    await p.context().close();
    await pending;
    await exec('rollback');
    assert.equal((await stats()).products,0);
    const archive=JSON.parse(copy).archive;
    assert.equal(JSON.parse(archive.body).tables.sale_items.length,10000);
    assert.equal(JSON.parse(archive.body).tables.payments.length,10000);
    const restore=arg=>row("select restore_shop_v3($1,$2)",[first,arg]);
    await asUser(other);
    await assert.rejects(row("select export_shop_v3($1)",[first]),e=>e.code==='42501');
    await assert.rejects(restore(archive),e=>e.code==='42501');
    await asUser(owner);
    await assert.rejects(restore({...archive,checksum:'invalid'}),/Invalid archive/);
    const invalid=JSON.parse(archive.body);
    invalid.tables.expenses[0].amount_satang=-1;
    const corrupt=JSON.stringify(invalid);
    const [digest]=await row("select encode(sha256(convert_to($1,'UTF8')),'hex') checksum",[corrupt]);
    await assert.rejects(restore({body:corrupt,...digest}),e=>e.code==='23514');
    assert.equal((await stats()).products,0);
    console.log('PASS denied foreign read/restore, checksum failure and late rollback');
    const dest=await make();
    await login(dest);
    console.log('restore',await dest.evaluate(s=>shop.restoreStoreBackup(JSON.parse(s)),copy));
    await dest.waitForTimeout(800);
    assert.equal(await dest.evaluate(()=>shop.salesHistory.length),10000);
    await pending;
    console.log('local',JSON.stringify(summarize(await dest.evaluate(async()=>JSON.stringify(await shop.exportStoreBackup())))));
    const after=await stats();
    console.log('database',JSON.stringify(after));
    const matches=(await query('SELECT count(*)::int n FROM sales s JOIN sale_items i ON s.id=i.sale_id JOIN payments p ON p.sale_id=s.id WHERE i.line_total_satang=p.amount_satang'))[0].n;
    assert.equal(matches,10000);
    console.log('PASS restored linked sale lines and payments',matches);
    await asUser(owner);
    await restore(archive);
    await exec("reset role;update expenses set amount_satang=900;set role authenticated");
    await assert.rejects(restore(archive),e=>e.code==='P0002');
    assert.equal((await stats()).cost,270000);
    console.log('PASS exact retry and refusal to overwrite newer expenses');
    flag('full export',JSON.stringify(before)===JSON.stringify(file));
    flag('full database restore',JSON.stringify(before)===JSON.stringify(after));
  }
});await db.close();