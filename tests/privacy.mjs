import {testBrowser} from './browser.mjs'
import assert from 'node:assert/strict'
await testBrowser(async context=>{
 const p=await context.newPage()
 await p.setViewportSize({width:375,height:810})
 await p.goto('/privacy')
 await p.getByText('ปิดอยู่',{exact:true}).waitFor()
 await p.getByRole('button',{name:'อนุญาต',exact:true}).click()
 assert.equal(await p.evaluate(()=>localStorage.getItem('visit-opt-v1')),'yes')
 await p.getByRole('button',{name:'ไม่อนุญาต'}).click()
 assert.equal(await p.evaluate(()=>localStorage.getItem('visit-opt-v1')),'no')
 await p.goto('/terms')
 await p.getByText('ข้อตกลงรุ่นทดลอง',{exact:true}).waitFor()
 await p.goto('/signup')
 await p.getByText(/บิลอาจซิงก์/).waitFor()
 await p.goto('/feedback?rights=1')
 let data
 await p.route('**/rest/v1/support_tickets*',r=>{
   if(r.request().method()==='POST')data=r.request().postDataJSON()
   return r.fulfill({status:201,body:'',headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}})
 })
 await p.locator('#fb-message').fill('ขอปิดบัญชีตัวอย่าง')
 await p.locator('input[type=email]').fill('demo@example.org')
 await p.getByText('ส่งคำขอให้ตรวจสอบ',{exact:true}).click()
 await p.getByText(/เลขรับเรื่อง #/).first().waitFor()
 assert.match(data.subject,/สิทธิข้อมูล.*ลบบัญชี/)
 assert.equal(data.contact_info,'demo@example.org')
 console.log('PASS privacy choices, terms, signup and deletion request (mock inbox)')
})
