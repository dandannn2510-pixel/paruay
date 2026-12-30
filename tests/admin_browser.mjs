// Browser integration with isolated HTTP fixtures. SQL access is tested separately.
import {testBrowser,shot} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('node_modules/.beta-check',{recursive:true});
await testBrowser(async context=>{
  const page=await context.newPage();
  let emitSignal, disconnect, holdJoin=false;
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, ws=>{
    ws.onMessage(raw=>{
      const msg=JSON.parse(String(raw));
      const [join,ref,topic,event,payload]=Array.isArray(msg)? msg : [msg.join_ref,msg.ref,msg.topic,msg.event,msg.payload];

      const send=(event,data)=>ws.send(JSON.stringify(Array.isArray(msg)
        ? [join,event==='phx_reply'?ref:null,topic,event,data]
        : {join_ref:join,ref:event==='phx_reply'?ref:null,topic,event,payload:data}));
      const bindings=payload?.config?.postgres_changes||[];
      if(event==='phx_join' && bindings[0]?.table==='admin_live_signal'){
        if(holdJoin) return;
        disconnect=()=>{holdJoin=true;send('phx_error',{});};
        assert.equal(bindings[0].event,'UPDATE');
        emitSignal=(kind='feedback')=>send('postgres_changes',{ids:[11],data:{
          type:'UPDATE',table:'admin_live_signal',schema:'public',commit_timestamp:new Date().toISOString(),
          record:{topic:kind,revision:2},old_record:{topic:kind},columns:[{name:'topic',type:'text'},{name:'revision',type:'int8'}],errors:null
        }});
      }
      if(event==='phx_join'||event==='heartbeat'||event==='phx_leave')
        send('phx_reply',{status:'ok',response:{postgres_changes:bindings.map(b=>({...b,id:11}))}});
    });
  });
  const now=new Date().toISOString();
  const user={id:'abca0000-0000-4000-a000-000000000000',email:'admin@example.org',user_metadata:{full_name:'ทดสอบ'},email_confirmed_at:now,created_at:now};
  const ticket={id:'abcd0000-0000-4000-a000-000000000000',created_at:now,updated_at:now,status:'open',subject:'สแกนสินค้าไม่ขึ้น',message:'ทดสอบจากหน้าขาย',ticket_type:'bug',severity:'high',device_info:{view:'pos'}};
  const overview={
    generatedAt:now,openTickets:1,urgent:1,waiting:0,inProgressTickets:0,resolvedTickets:0,totalUsers:2,totalStores:1,activeStores7d:1,
    todaySalesBills:1,totalSalesBills:3,unresolvedByType:{bug:1},totalProducts:15,received7d:1,blockers7d:1,issuesByPage:[{page:'pos',count:1}],
    activity:[],recentStores:[],recentUsers:[],dailySignups:Array.from({length:14},(_,i)=>({day:new Date(Date.now()-(13-i)*86400000).toISOString().slice(0,10),users:i===10?2:0,stores:i===12?1:0})),
  };
  let saved=false;
  const responses={
    token:{access_token:'example.test.session',refresh_token:'demo',token_type:'bearer',expires_in:3600,user},
    user,profiles:{full_name:'ทดสอบ'},admin_eligible:true,is_platform_admin:false,get_my_stores:[],
    admin_directory:{registered:2,confirmed:1,owners:1,stores:1,matches:1,accounts:[{id:'owner',shops:1,email:'qa@example.org',stores:[{id:'shop',name:'Demo',revision:0,sales:{count:5}}]}]},admin_note_store:{revision:1},admin_beta_overview:overview,admin_beta_inbox:{total:1,tickets:[ticket]},admin_save_ticket:ticket,
    beta_ai_usage_today:{limit_today:300,used_today:0},
    'ai-analyze':{configured:false},
  };
  await page.route(/\/(auth\/v1|rest\/v1|api)\//,route=>{
    const request=route.request();
    const key=new URL(request.url()).pathname.split('/').pop();
    if(key==='admin_beta_overview') assert.equal(responses.is_platform_admin,true);
    if(key==='user') return route.fulfill({json:{...user,factors:[{id:'fixture-totp',factor_type:'totp',status:'verified'}]}});
    if(key==='challenge') return route.fulfill({json:{id:'fixture-challenge'}});
    if(key==='verify'){
      if(request.postDataJSON().code!=='123456') return route.fulfill({status:400,json:{message:'invalid'}});
      responses.is_platform_admin=true;
      return route.fulfill({json:responses.token});
    }
    if (key==='admin_save_ticket'){
      const body=request.postDataJSON();
      saved=body.p_status==='in_progress' && body.p_ticket_id===ticket.id && body.p_admin_note==='ตรวจแล้ว';
      ticket.status=body.p_status;
      overview.openTickets=1;
      ticket.updated_at=new Date(Date.now()+1000).toISOString();
      overview.inProgressTickets=1;
    }
    return route.fulfill({status:200,json:responses[key]||[],headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.goto('/login');
  await page.locator('#auth-email').fill(user.email);
  await page.locator('#auth-password').fill('example-session');
  await page.locator('form button[type=submit]').click();
  await page.getByRole('button',{name:'ดำเนินการต่อ',exact:true}).click();
  const otp=page.getByLabel('รหัส 6 หลัก');
  await otp.fill('111111');
  await page.getByRole('button',{name:'ยืนยันรหัส',exact:true}).click();
  await page.getByRole('alert').waitFor();
  assert.equal(await page.locator('.beta-admin').count(),0);
  await otp.fill('123456');
  await page.getByRole('button',{name:'ยืนยันรหัส',exact:true}).click();
  await page.locator('[data-state=live]').waitFor();
  await page.locator('.ba-arrival').first().waitFor();
  await page.waitForTimeout(600);
  await shot(page,'node_modules/.beta-check/17-admin.png','.ba-stats');
  await page.getByRole('button',{name:/ทำงานต่อไม่ได้/}).click();
  await page.locator('.ba-ticket summary').click();
  await page.getByLabel('สถานะเรื่อง').selectOption('in_progress');
  await page.locator('textarea[name=note]').fill('ตรวจแล้ว');
  const second={...ticket,id:'aa111111-1234-4000-a000-123456789abc',subject:'ลองขายแล้วเงินทอนไม่ขึ้น'};
  responses.admin_beta_inbox={total:2,tickets:[second,ticket]};
  overview.openTickets=2;
  emitSignal();
  await page.getByText(second.subject,{exact:true}).waitFor({timeout:3500});
  await page.getByText(/มีเรื่องใหม่ 1 เรื่อง/).waitFor();
  assert.equal(await page.locator('.ba-ticket[open] textarea').inputValue(),'ตรวจแล้ว');
  assert.equal(await page.locator('.ba-ticket[open] select').inputValue(),'in_progress');
  await context.setOffline(true);
  await page.locator('[data-state=offline]').waitFor();
  await context.setOffline(false);
  await page.locator('[data-state=live],[data-state=poll]').waitFor();
  await page.locator('.ba-ticket[open] button[type=submit]').click();
  await page.getByText(/บันทึกเรื่อง #/).waitFor();
  assert.ok(saved);
  await page.locator('.ba-ticket').first().locator('summary').click();
  await page.locator('.ba-ticket').first().locator('textarea').fill('ร่างยังอยู่');
  second.updated_at=new Date(Date.now()+5000).toISOString();
  emitSignal();
  await page.locator('.ba-conflict').waitFor();
  assert.equal(await page.locator('.ba-ticket').first().locator('textarea').inputValue(),'ร่างยังอยู่');
  assert.ok(await page.locator('.ba-ticket').first().locator('button[type=submit]').isDisabled());
  console.log('Realtime arrival, preserving edits and concurrent changes passed');
  await page.setViewportSize({width:375,height:812});
  await page.getByText('สถานะระบบ',{exact:true}).click();
  await shot(page,'node_modules/.beta-check/18-admin-mobile.png','.ba-stack');
  await page.getByText('ตั้งค่าไม่ครบ',{exact:true}).waitFor();
  assert.ok(await page.locator('.beta-admin').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await page.getByText('ร้านและผู้ใช้',{exact:true}).click();
  await page.locator('.op-account summary').first().click();
  await page.locator('.op-store summary').click();
  await page.locator('.op-store textarea').fill('ติดตาม');
  await page.getByText('บันทึกโน้ต',{exact:true}).click();
  await page.locator('.op-store [role=status]').filter({hasText:'บันทึกแล้ว'}).waitFor();
  await page.getByText('สถานะระบบ',{exact:true}).click();
  disconnect();
  await page.locator('[data-state=poll]').waitFor({timeout:3500});
  // Let the immediate refresh finish, then change data without sending a signal.
  await page.waitForTimeout(1100);
  overview.totalProducts=26;
  await page.getByText('26 รายการ',{exact:true}).waitFor({timeout:10000});
  console.log('Socket unavailable: polling refresh passed');
  console.log('Admin browser fixtures: sign-in, overview, drill down, update, mobile status OK');
});
