import {readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
const log='node_modules/soak24.jsonl'
const run=JSON.parse(readFileSync('node_modules/soak24.json','utf8')).start
for (;;) {
 const rows=readFileSync(log,'utf8').split('\n').slice(0,-1).map(JSON.parse).filter(x=>x.start===run)
 const r=rows.at(-1)
 const sales=rows.filter(x=>x.status==='RUNNING')
 const valid=sales.length===1440 && sales.every((x,i)=>x.bills===i+1 && x.baht===7*x.bills && x.maxLateMs<60000)
 let status=r.status
 if(status==='PASS' && !(valid && r.elapsedSeconds>=86400 && r.bills===1440 && r.baht===10080))status='FAIL'
 if(['RUNNING','START'].includes(status)&&Date.now()-Date.parse(r.at)>180000)status='BLOCKED'
 writeFileSync('SOAK_24H.md',[
 '# ผลขายต่อเนื่อง 24 ชั่วโมงในฐานจำลอง',
 '**'+status+'** ณ '+new Date(r.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' เวลาไทย',
 'ตรวจแล้ว '+r.bills+' จาก 1,440 บิล รวม '+r.baht+' บาท ล่าช้าสูงสุด '+r.maxLateMs+' มิลลิวินาที',
 'เริ่ม '+run+' ครบกำหนด '+r.target+' (UTC)',
 'ใช้ Chromium สองบริบทสลับกัน ตรวจจำนวนบิล ยอดเงิน สต็อก และคิวซิงก์ทุกนาทีใน PGlite ไม่ครอบคลุม Supabase จริงหรือไฟดับที่อุปกรณ์',
 'หากเวลาอัปเดตหยุดเกิน 3 นาทีขณะ RUNNING ให้ถือว่าผลยังยืนยันไม่ได้'
 ].join('\n\n')+'\n')
 if(!['RUNNING','START'].includes(status)||process.argv.includes('--once'))break
 await wait(30000)
}
