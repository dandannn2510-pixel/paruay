// Browser integration with isolated HTTP fixtures. SQL access is tested separately.
import {testBrowser,shot} from './browser.mjs';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('node_modules/.beta-check',{recursive:true});
await testBrowser(async context=>{
  const page=await context.newPage();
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
    user,profiles:{is_platform_admin:true, full_name:'ทดสอบ'},get_my_stores:[],
    admin_beta_overview:overview,admin_beta_inbox:{total:1,tickets:[ticket]},admin_save_ticket:ticket,
    beta_ai_usage_today:{limit_today:300,used_today:0},
    'ai-analyze':{configured:false},
  };
  await page.route(/\/(auth\/v1|rest\/v1|api)\//,route=>{
    const request=route.request();
    const key=new URL(request.url()).pathname.split('/').pop();
    if (key==='admin_save_ticket'){
      const body=request.postDataJSON();
      saved=body.p_status==='in_progress' && body.p_ticket_id===ticket.id && body.p_admin_note==='ตรวจแล้ว';
      ticket.status=body.p_status;
      overview.openTickets=0;
      overview.inProgressTickets=1;
    }
    return route.fulfill({status:200,json:responses[key]||[],headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.goto('/login');
  await page.locator('#auth-email').fill(user.email);
  await page.locator('#auth-password').fill('example-session');
  await page.locator('form button[type=submit]').click();
  await shot(page,'node_modules/.beta-check/17-admin.png','.ba-stats');
  await page.getByRole('button',{name:/ทำงานต่อไม่ได้/}).click();
  await page.locator('.ba-ticket summary').click();
  await page.getByLabel('สถานะเรื่อง').selectOption('in_progress');
  await page.locator('textarea[name=note]').fill('ตรวจแล้ว');
  await page.getByText('บันทึกการแก้ไข',{exact:true}).click();
  await page.getByText(/บันทึกเรื่อง #/).waitFor();
  assert.ok(saved);
  await page.setViewportSize({width:375,height:812});
  await page.getByText('สถานะระบบ',{exact:true}).click();
  await shot(page,'node_modules/.beta-check/18-admin-mobile.png','.ba-stack');
  await page.getByText('ตั้งค่าไม่ครบ',{exact:true}).waitFor();
  assert.ok(await page.locator('.beta-admin').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  console.log('Admin browser fixtures: sign-in, overview, drill down, update, mobile status OK');
});
