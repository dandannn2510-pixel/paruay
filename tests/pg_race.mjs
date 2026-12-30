// Windows only. Local temporary cluster, never uses a configured database URL.
// npm install --prefix node_modules/pg-check --ignore-scripts @embedded-postgres/windows-x64 pg
import {bootstrap,owner,db} from './fixture-db.mjs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {cpSync,mkdtempSync,writeFileSync,unlinkSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import pg from '../node_modules/pg-check/node_modules/pg/lib/index.js';

const source=resolve('node_modules/pg-check/node_modules/@embedded-postgres/windows-x64/native');
const root=mkdtempSync(join(tmpdir(),'paruay-race-'));
const bin=join(root,'native','bin');
const run=(tool,args)=>execFileSync(join(bin,tool+'.exe'),args,{cwd:root,stdio:"ignore",windowsHide:true,timeout:40000});
const port=49152+Math.floor(Math.random()*14000),password=randomUUID();
let running=false;
const clients=[];
try{
  cpSync(source,join(root,'native'),{recursive:true});
  writeFileSync(join(root,'pw'),password+'\n');
  run('initdb',['-D','data','-U','tester','--auth=scram-sha-256','--pwfile=pw','-E','UTF8','--no-locale']);
  unlinkSync(join(root,'pw'));
  running=true;
  run('pg_ctl',['-D','data','-l','test.log','-o','-h 127.0.0.1 -p '+port,'-w','start']);
  for(let i=0;i<2;i++){
    const c=new pg.Client({host:'127.0.0.1',database:'postgres',user:'tester',password,port,ssl:false,statement_timeout:10000});
    await c.connect(); clients.push(c);
  }
  const [a,b]=clients;
  await bootstrap(s=>a.query(s));
  for(const c of clients) await c.query("SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','"+owner+"',false)");
  await a.query('insert into profiles(id,email) values($1,$2) on conflict do nothing',[owner,'test@example.org']);
  const store=(await a.query("select id from create_store_with_owner('Race','race','grocery','test@example.org')")).rows[0].id;
  const product=(await a.query("insert into store_products(store_id,custom_name,stock_quantity) values($1,'Last',1) returning id",[store])).rows[0].id;
  const sell=(c,key)=>c.query("select record_sale_beta($1,$2,$2,0,'cash',700,0,'test',$3,true,'[]',now()) sale",[store,key,JSON.stringify([{store_product_id:product,qty_sold:1,line_total_satang:700}])]);
  const totals=async()=> (await a.query("select (select count(*)::int from sales) bills,(select stock_quantity::int from store_products) stock")).rows[0];
  await a.query('begin');
  await sell(a,'first');
  const loser=assert.rejects(sell(b,'second'),/Stock conflict/);
  await a.query('select pg_sleep(0.2)');
  assert.equal((await a.query('select pg_backend_pid()=any(pg_blocking_pids($1)) blocked',[b.processID])).rows[0].blocked,true);
  await a.query('commit');
  await loser;
  assert.deepEqual(await totals(),{bills:1,stock:0});
  console.log('PASS last item, two live PostgreSQL connections, verified lock wait and rollback');
  const undo=c=>c.query("select reverse_sale_beta($1,'first','refunded','return',true)",[store]);
  await Promise.all(clients.map(undo));
  assert.deepEqual(await totals(),{bills:1,stock:1});
  const retry=await Promise.all(clients.map(c=>sell(c,'retry')));
  assert.deepEqual(retry.map(r=>r.rows[0].sale.duplicate).sort(),[false,true]);
  assert.deepEqual(await totals(),{bills:2,stock:0});
  console.log('PASS simultaneous refunds and duplicate checkout');
} finally {
  await Promise.allSettled(clients.map(c=>c.end()));
  if(running)run('pg_ctl',['-D','data','-m','fast','-w','stop']);
  if(root.startsWith(join(tmpdir(),'paruay-race-')))rmSync(root,{recursive:true,force:true,maxRetries:5});
  await db.close();
}