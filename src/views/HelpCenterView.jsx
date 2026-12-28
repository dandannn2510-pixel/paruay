import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Search,
  Printer,
  MessageSquarePlus,
  Rocket,
  ShoppingCart,
  Smartphone,
  Camera,
  Scale,
  Package,
  Wallet,
  Cloud,
  ShieldCheck,
  HelpCircle,
  Check,
  Plus,
  Barcode,
  PauseCircle,
  Undo2,
  Mic,
  ArrowRight,
  Wifi,
  Volume2,
  Download,
} from 'lucide-react';
import { BETA_BADGE_LABEL } from '../utils/plans';

/**
 * Clean, realistic HTML/CSS visual walkthrough diagrams matching actual PARUAY UI
 * (Zero decorative AI slop, instant offline rendering, crisp when printed to PDF).
 */
function ManualDiagram({ type }) {
  if (type === 'onboarding') {
    return (
      <div className="manual-diagram" aria-label="แผนภาพ 4 ขั้นตอนเปิดร้าน">
        <div className="diagram-caption">ภาพประกอบ: ลำดับการเปิดร้านใน 3 นาที</div>
        <div className="diagram-flow-4">
          {[
            { n: '1', t: 'สมัครด้วยอีเมล / Google', s: 'ข้อมูลร้านแยกขาดจากคนอื่น' },
            { n: '2', t: 'ตั้งชื่อและประเภทร้าน', s: 'ของชำ / มินิมาร์ท / ของสด' },
            { n: '3', t: 'เลือกวิธีเพิ่มสินค้า', s: 'ร้านเปล่า / คลังกลาง / CSV' },
            { n: '4', t: 'เปิดหน้าขายเริ่มคิดเงิน', s: 'กดรับเงินหรือสแกนได้ทันที' },
          ].map((st) => (
            <div key={st.n} className="diagram-step-box">
              <span className="diagram-num">{st.n}</span>
              <strong>{st.t}</strong>
              <small>{st.s}</small>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (type === 'pos-bar') {
    return (
      <div className="manual-diagram" aria-label="ภาพตัวอย่างแถบปุ่มหน้าขายสินค้า">
        <div className="diagram-caption">ภาพประกอบ: แถบปุ่มหลักด้านบนหน้าขายสินค้า (POS)</div>
        <div className="diagram-ui-frame">
          <div className="diagram-pos-row">
            <div className="diagram-mock-search">
              <Search size={14} /> ค้นหาชื่อสินค้า / ยิงบาร์โค้ด (F2)
            </div>
            <span className="diagram-mock-btn primary"><Barcode size={14} /> สแกนคิดเงิน</span>
            <span className="diagram-mock-btn">กดราคาด่วน</span>
            <span className="diagram-mock-btn"><Plus size={14} /> เพิ่มของ ▾</span>
          </div>
          <div className="diagram-annotations">
            <span><strong>1. ช่องค้นหา:</strong> พิมพ์ชื่อหรือยิงปืน USB ได้เลย</span>
            <span><strong>2. สแกนคิดเงิน:</strong> สแกนรัว → ตรวจบิล → เก็บเงิน</span>
            <span><strong>3. กดราคาด่วน:</strong> ของไม่มีบาร์โค้ด แตะราคาเดียวจบ</span>
            <span><strong>4. เพิ่มของ ▾:</strong> รวมปืนไร้สาย & ถ่าย 2 รูปเพิ่มของ</span>
          </div>
          <div className="diagram-pos-toast">
            <span>บันทึกการขายแล้ว · เงินทอน 20.00 ฿</span>
            <span className="diagram-mock-btn sm"><Undo2 size={12} /> ยกเลิกบิลนี้ (ภายใน 12 วิ)</span>
            <span className="diagram-mock-btn sm"><PauseCircle size={12} /> พักบิล (F4)</span>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'remote-pair') {
    return (
      <div className="manual-diagram" aria-label="ภาพประกอบการต่อมือถือเป็นปืนสแกนไร้สาย">
        <div className="diagram-caption">ภาพประกอบ: วิธีเชื่อมมือถือเดินยิงสินค้าส่งเข้าจอ iPad/คอม</div>
        <div className="diagram-pair-flow">
          <div className="diagram-device-box">
            <div className="diagram-device-head">iPad / คอม (วางที่โต๊ะ)</div>
            <div className="diagram-qr-mock">
              <div className="diagram-qr-grid" />
              <div className="diagram-pin-row">
                <span>4</span><span>8</span><span>2</span><span>1</span>
              </div>
              <small>เปิดทิ้งไว้: รอปืนมือถือ (4821)</small>
            </div>
          </div>

          <div className="diagram-arrow-col">
            <ArrowRight size={20} className="text-primary" />
            <span>WiFi หรือ 4G/5G</span>
          </div>

          <div className="diagram-device-box">
            <div className="diagram-device-head">มือถือ (ถือเดินยิงของ)</div>
            <div className="diagram-phone-mock">
              <span className="diagram-phone-status"><Wifi size={12} /> เชื่อมกับจอขายแล้ว</span>
              <div className="diagram-laser-box">
                <div className="diagram-laser-line" />
              </div>
              <small><Volume2 size={12} /> ปี๊บ + จอแฟลชเขียว + สั่น</small>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'fast-add') {
    return (
      <div className="manual-diagram" aria-label="ภาพประกอบการเพิ่มสินค้าให้เร็วที่สุด">
        <div className="diagram-caption">ภาพประกอบ: เลือกวิธีเพิ่มสินค้าที่เข้ากับของในร้าน</div>
        <div className="diagram-grid-3">
          <div className="diagram-mini-card">
            <strong>ใส่แค่ราคา (เร็วสุด)</strong>
            <div className="diagram-chips">
              <span>5฿</span><span>10฿</span><span>15฿</span><span>20฿</span>
            </div>
            <small>ไม่บังคับชื่อ ตั้งทีหลังได้ในแท็บ “รอตั้งชื่อ”</small>
          </div>
          <div className="diagram-mini-card">
            <strong>พูดด้วยเสียง + ถ่าย 2 รูป</strong>
            <div className="diagram-inline-icons">
              <span className="diagram-icon-chip"><Mic size={13} /> พูดชื่อ</span>
              <span className="diagram-icon-chip"><Camera size={13} /> ฉลาก+บาร์โค้ด</span>
            </div>
            <small>ใช้คีย์ AI กลางให้ฟรี ไม่ต้องตั้งคีย์เอง</small>
          </div>
          <div className="diagram-mini-card">
            <strong>หลายกลิ่นราคาเดียว</strong>
            <div className="diagram-barcode-stack">
              <span>8850...001 (กลิ่นชมพู)</span>
              <span>8850...002 (กลิ่นฟ้า)</span>
            </div>
            <small>ผูกหลายบาร์โค้ดเข้าสินค้าเดียว ราคา 15฿</small>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'weight') {
    return (
      <div className="manual-diagram" aria-label="ภาพประกอบการขายของชั่งน้ำหนักตามงบ">
        <div className="diagram-caption">ภาพประกอบ: ตัวอย่างขายหมูสดตามงบที่ลูกค้าบอก</div>
        <div className="diagram-calc-box">
          <div>
            <small>ราคาขายตั้งไว้</small>
            <strong className="tabular-nums">160.00 ฿ / กก.</strong>
          </div>
          <ArrowRight size={16} className="text-muted" />
          <div>
            <small>ลูกค้าขอซื้อ</small>
            <strong className="tabular-nums text-primary">50.00 ฿</strong>
          </div>
          <ArrowRight size={16} className="text-muted" />
          <div>
            <small>ระบบคำนวณและตัดสต็อก</small>
            <strong className="tabular-nums text-success">312.5 กรัม (0.3125 กก.)</strong>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'pack-stock') {
    return (
      <div className="manual-diagram" aria-label="ภาพประกอบการตัดสต็อกแพ็กและขวดจากกองเดียวกัน">
        <div className="diagram-caption">ภาพประกอบ: สต็อกแพ็กและปลีกใช้กองเดียวกันเสมอ</div>
        <div className="diagram-calc-box">
          <div>
            <small>รับของเข้า</small>
            <strong className="tabular-nums">10 แพ็ก = +120 ขวด</strong>
          </div>
          <ArrowRight size={16} className="text-muted" />
          <div>
            <small>ขายออกไป</small>
            <strong className="tabular-nums">1 แพ็ก + 3 ขวด (-15)</strong>
          </div>
          <ArrowRight size={16} className="text-muted" />
          <div>
            <small>สต็อกคงเหลือจริง</small>
            <strong className="tabular-nums text-success">105 ขวด (8 แพ็ก + 9 ขวด)</strong>
          </div>
        </div>
      </div>
    );
  }

  return null;
}

const CHAPTERS = [
  {
    id: 'ch-start',
    icon: Rocket,
    title: '1. เริ่มต้นใช้งานและเปิดร้านใน 3 นาที',
    summary: 'ตั้งแต่เปิดเว็บครั้งแรก จนถึงพร้อมขายของรายการแรก',
    diagram: 'onboarding',
    steps: [
      'กดปุ่ม "สร้างร้านฟรี" บนหน้าแรก (หรือกด "ลองใช้ร้านตัวอย่าง" เพื่อลองกดเล่นก่อนสมัคร — ข้อมูลแยกจากร้านจริงชัดเจน)',
      'สมัครสมาชิกด้วยอีเมลของคุณ หรือกดเข้าสู่ระบบด้วย Google',
      'ตั้งชื่อร้าน และเลือกประเภทร้าน เช่น ร้านขายของชำ มินิมาร์ท ร้านของสด หรือร้านแบ่งขาย',
      'เลือกวิธีเพิ่มสินค้าเริ่มต้น: ร้านเปล่า, ชุดสินค้าเริ่มต้น, เลือกจากคลังสินค้ากลาง หรือนำเข้าจากไฟล์ CSV/Excel',
      'แนะนำให้เพิ่มเว็บไซต์เป็นแอปบนหน้าจอหลัก (Safari: แชร์ → เพิ่มไปยังหน้าจอหลัก / Chrome: ติดตั้งแอป) จะเปิดเต็มจอและขายต่อได้ตอนเน็ตหลุด',
    ],
    tip: 'ถ้ามีเครื่องยิงบาร์โค้ดแบบสาย USB หรือ Bluetooth อยู่แล้ว เสียบหรือจับคู่แล้วใช้ยิงในหน้าขายได้เลย ไม่ต้องลงไดรเวอร์',
  },
  {
    id: 'ch-pos',
    icon: ShoppingCart,
    title: '2. หน้าขายสินค้า (POS) และปุ่มลัดประจำวัน',
    summary: 'คิดเงินเร็ว กดราคาด่วน พักบิล และยกเลิกบิลที่กดผิด',
    diagram: 'pos-bar',
    steps: [
      'แตะการ์ดสินค้าบนหน้าจอ หรือยิงบาร์โค้ด เพื่อเพิ่มของลงตะกร้าฝั่งขวา',
      'ถ้าเป็นของไม่มีบาร์โค้ด (เช่น น้ำแข็ง ผักกำ ขนมซอง 5 บาท) กดปุ่ม "กดราคาด่วน" แตะราคาเดียวลงบิลทันที',
      'ถ้าลูกค้าซื้อหลายชิ้น แตะตรงตัวเลขจำนวนในตะกร้า จะมีปุ่มลัด x2, x3, x4, x5, x6, x10, x12 ให้เลือกเร็วๆ',
      'ถ้าลูกค้าเดินไปหยิบของเพิ่ม กด "พักบิล (F4)" ไว้รับเงินคนถัดไปก่อน แล้วค่อยเรียกบิลกลับมาคิดเงิน',
      'กด "เก็บเงิน (F9)" เลือกวิธีรับเงิน: เงินสด (มีปุ่มบวกแบงก์ +20/+50/+100/+500/+1,000), โอน QR หรือลงเชื่อ',
      'ถ้าเพิ่งกดจบิลผิด จะมีแถบด้านบนค้างไว้ 12 วินาที กด "ยกเลิกบิลนี้" เพื่อคืนสต็อกทันที (หรือยกเลิกภายหลังได้ที่เมนูรายงาน)',
    ],
    tip: 'คีย์ลัดสำหรับคนใช้คอม: F2 = ช่องค้นหา/ยิงบาร์โค้ด, F4 = พักบิล, F9 = เก็บเงิน',
  },
  {
    id: 'ch-scan',
    icon: Smartphone,
    title: '3. ใช้กล้องมือถือสแกน & ต่อปืนสแกนไร้สายเข้า iPad/คอม',
    summary: 'สแกนรัวติดไว ไม่ซูมเอง และเดินยิงของในตู้แช่ได้ทั่วร้าน',
    diagram: 'remote-pair',
    steps: [
      'แบบใช้มือถือเครื่องเดียว: กด "สแกนคิดเงิน" เล็งบาร์โค้ดในกรอบ พอติดจะมีเสียงปี๊บ + จอแฟลชเขียว + สั่น แล้วกันยิงซ้ำบาร์โค้ดเดิม 2.8 วินาที',
      'สแกนครบแล้วกด "ตรวจบิล" กล้องจะปิดให้อัตโนมัติ (ประหยัดแบตและไม่ค้าง) จากนั้นกด "เก็บเงิน"',
      'แบบต่อปืนสแกนไร้สาย (iPad/คอม + มือถือ): บนจอขายกด "เพิ่มของ ▾" → "ต่อมือถือเป็นปืนสแกนไร้สาย" จะได้ QR และรหัสห้อง 4 หลัก',
      'บนมือถือเปิดกล้องส่อง QR นั้น (หรือเข้าเมนู "ปืนสแกนมือถือ" แล้วพิมพ์เลขห้อง 4 หลัก)',
      'พอขึ้นสีเขียว "เชื่อมต่อกับจอขายแล้ว" บน iPad กด "กลับไปหน้าคิดเงิน (เชื่อมค้างไว้)" แล้วถือมือถือเดินยิงสินค้าได้เลย',
    ],
    tip: 'บน iPhone หากไม่ได้ยินเสียงปี๊บ ให้เช็กปุ่มปิดเสียงข้างเครื่องและแตะเปิดกล้องบนหน้าจออย่างน้อย 1 ครั้งเพื่อปลดล็อกเสียง',
  },
  {
    id: 'ch-add',
    icon: Camera,
    title: '4. วิธีเพิ่มสินค้าให้ไวที่สุด ไม่ต้องนั่งพิมพ์ทีละตัว',
    summary: 'รวม 5 วิธีเพิ่มของสำหรับร้านที่มีสินค้าเยอะ',
    diagram: 'fast-add',
    steps: [
      'เพิ่มเร็วใส่แค่ราคา: ยิงบาร์โค้ดที่ยังไม่มีในร้าน → แตะปุ่มราคาด่วน (5฿–60฿) → บันทึกได้เลย ค่อยกลับมาตั้งชื่อทีหลังในแท็บ "รอตั้งชื่อ" ของหน้าคลัง',
      'พูดชื่อสินค้าด้วยเสียง: กดไอคอนไมโครโฟนข้างช่องชื่อ แล้วพูดภาษาไทยแทนการพิมพ์ (ฟรี)',
      'ถ่าย 2 รูปเพิ่มสินค้า: ถ่ายรูปที่ 1 ฉลากหน้าสินค้า + รูปที่ 2 บาร์โค้ด ระบบใช้ Gemini AI คีย์กลางช่วยอ่านชื่อ หมวด และหน่วยให้ฟรี (ช่วงทดลองใช้ไม่ต้องใส่คีย์เอง)',
      'สินค้าหลายกลิ่น/หลายรสราคาเท่ากัน: เช่น น้ำยาปรับผ้านุ่ม 15 กลิ่นราคา 15฿ เท่ากัน ให้สร้าง 1 รายการหลัก แล้วกดแก้ไขเพิ่มบาร์โค้ดรอง (alias) ได้ไม่จำกัด',
      'คลังสินค้ากลาง / นำเข้า CSV: ค้นหาจากคลังสินค้ากลางพารวย หรือนำเข้าไฟล์ CSV/Excel เดิมทีละหลายร้อยรายการได้',
    ],
    tip: 'ระบบเช็กบาร์โค้ดซ้ำให้อัตโนมัติทั้งรหัสหลัก รหัสแพ็ก และรหัสหลายกลิ่น เพื่อไม่ให้เผลอสร้างของซ้ำ',
  },
  {
    id: 'ch-weight',
    icon: Scale,
    title: '5. ขายของสดชั่งน้ำหนัก & ขายตามงบที่ลูกค้าบอก',
    summary: 'เหมาะกับร้านหมู ไก่ ผัก ผลไม้ และข้าวสารตักแบ่งขาย',
    diagram: 'weight',
    steps: [
      'ตอนเพิ่มสินค้าให้เลือกชนิดเป็น "ชั่งน้ำหนัก (กก.)" แล้วใส่ราคาขายต่อกิโลกรัม เช่น 160 บาท/กก.',
      'ตอนขายกดเลือกสินค้านั้น จะมีหน้าต่างเครื่องคิดเลขน้ำหนักเด้งขึ้นมา',
      'เลือกได้ว่าจะกรอกตามน้ำหนักจริง (เช่น 0.5 กก.) หรือกรอกเป็นเงินที่ลูกค้าบอก (เช่น "เอา 50 บาท")',
      'ระบบคำนวณน้ำหนักที่ต้องชั่งและตัดสต็อกให้ตรงตามปริมาณจริงทันที',
    ],
    tip: 'สามารถตั้งค่าพิมพ์สติกเกอร์บาร์โค้ดขึ้นต้นด้วย 20 สำหรับของสดประจำร้านไว้ติดถุงได้จากเมนู "รายการสินค้า"',
  },
  {
    id: 'ch-pack',
    icon: Package,
    title: '6. ขายทั้งแพ็กและขายปลีก (กองสต็อกเดียวกัน) & โหมดไม่คุมสต็อก',
    summary: 'สต็อกไม่เพี้ยน และร้านที่ไม่อยากนับชิ้นก็ปิดสต็อกได้',
    diagram: 'pack-stock',
    steps: [
      'ตั้งหน่วยย่อยที่สุดเป็น "หน่วยฐาน" เช่น ขวด หรือ ซอง',
      'เพิ่มหน่วยขายแบบแพ็กพร้อมอัตราแปลง เช่น 1 แพ็ก = 12 ขวด ราคาขายแพ็ก 58 บาท',
      'ตอนรับของเข้า 10 แพ็ก สต็อกจะเพิ่ม 120 ขวดอัตโนมัติ พอขายแพ็กหรือปลีกจะตัดจากกองเดียวกันเสมอ',
      'หากร้านของคุณอยากแค่สแกนคิดเงินอย่างเดียว ไม่อยากไล่นับจำนวนชิ้น: แตะแถบ "โหมด: คุมสต็อก" ด้านบนหน้าขายเพื่อสลับเป็น "โหมด: คิดเงินอย่างเดียว (ไม่คุมสต็อก)"',
    ],
    tip: 'ระบบแสดงสต็อก 2 บรรทัดให้ดูง่าย เช่น บรรทัดบน "เหลือ 105 ขวด" บรรทัดล่าง "8 แพ็ก + 9 ขวด"',
  },
  {
    id: 'ch-credit',
    icon: Wallet,
    title: '7. ลงเชื่อลูกค้าประจำ ดูยอดขาย กำไร และปิดกะ',
    summary: 'คุมเงินในลิ้นชักให้ตรง และแยกค่าใช้จ่ายร้านออกจากการซื้อสต็อก',
    diagram: null,
    steps: [
      'ตอนเก็บเงินถ้าลูกค้าขอจดเชื่อ ให้เลือกวิธีจ่ายเป็น "ลงเชื่อ" ใส่ชื่อลูกค้า (และเบอร์ถ้ามี) ยอดนี้จะไม่บวกเข้าเงินสดในลิ้นชักจนกว่าจะมาจ่ายจริง',
      'เมื่อลูกค้ามาจ่ายเงินเชื่อ ให้ไปที่เมนู "ลูกค้าและแต้ม" → กด "รับชำระเงิน" เลือกเงินสดหรือโอน',
      'ดูยอดขาย ต้นทุน และกำไรขั้นต้นรายวัน/รายเดือนได้ที่เมนู "ภาพรวมร้าน" และ "รายงานและปิดกะ"',
      'ค่าเช่า ค่าไฟ ค่าถุง ให้บันทึกในส่วน "ค่าใช้จ่ายร้าน" เพื่อไม่ให้ปนกับเงินที่เอาไปรับของเข้าสต็อก',
      'ก่อนปิดร้านกด "ปิดกะ" แล้วกรอกเงินสดที่นับได้จริงในลิ้นชัก เพื่อเช็กว่าเงินเกินหรือขาดกี่บาท',
    ],
    tip: 'ต้นทุนสินค้าจะถูกจดเก็บไว้ ณ วินาทีที่ขาย ต่อให้วันข้างหน้าขึ้นราคาทุน บิลเก่าก็จะยังแสดงกำไรจริงของวันนั้นไม่เพี้ยน',
  },
  {
    id: 'ch-sync',
    icon: Cloud,
    title: '8. ซิงก์ข้อมูลข้ามเครื่อง & ขายต่อตอนอินเทอร์เน็ตหลุด',
    summary: 'เปิดกี่เครื่องก็ได้ข้อมูลตรงกัน และขายไม่สะดุดแม้เน็ตล่ม',
    diagram: null,
    steps: [
      'เข้าสู่ระบบด้วยอีเมลหรือบัญชี Google เดียวกันทั้งบนคอม iPad และมือถือ จะเปิดเจอร้านเดียวกันและสินค้าชุดเดียวกันเสมอ',
      'เมื่อเพิ่ม/แก้/ลบสินค้าหรือขายของบนเครื่องหนึ่ง อีกเครื่องที่เปิดอยู่จะอัปเดตตามอัตโนมัติ',
      'มุมขวาบนมีปุ่มสถานะ (เช่น "ซิงก์คลาวด์แล้ว") สามารถกดเพื่อดึงข้อมูลล่าสุดจากคลาวด์ได้ทันที',
      'ถ้าเน็ตที่ร้านหลุด ยังกดขายเงินสดและเก็บรายการไว้ในเครื่องได้ พอเน็ตกลับมาจะส่งขึ้นคลาวด์ให้อัตโนมัติโดยไม่บันทึกบิลซ้ำ',
    ],
    tip: 'หลีกเลี่ยงการเปิดหน้าขายค้างข้ามวันโดยไม่รีเฟรช ถ้าเปลี่ยนเครื่องใหม่ให้เช็กมุมขวาบนว่าขึ้น "ซิงก์คลาวด์แล้ว"',
  },
  {
    id: 'ch-backup',
    icon: ShieldCheck,
    title: '9. สำรองข้อมูล ความปลอดภัย และหน้าร้านออนไลน์',
    summary: 'ข้อมูลร้านเป็นของคุณ 100% ส่งออกเก็บไว้ได้ตลอดเวลา',
    diagram: null,
    steps: [
      'สำรองข้อมูล: ไปที่ "ตั้งค่าร้าน" → กด "ส่งออกไฟล์สำรองข้อมูลทั้งร้าน (JSON)" เพื่อเก็บไฟล์ไว้ในเครื่องหรือ Google Drive',
      'ตั้งรหัส PIN เจ้าของร้าน 4–6 หลักของคุณเองในหน้าตั้งค่าร้าน (ร้านจริงไม่ใช้ 1234 อัตโนมัติ)',
      'หน้าร้านออนไลน์: เปิดใช้งานในเมนู "หน้าร้านออนไลน์" เพื่อได้ลิงก์/QR ส่งให้ลูกค้าสั่งล่วงหน้า โดยระบบจะไม่เปิดเผยราคาทุน กำไร หรือสต็อกภายใน',
      'เพิ่มพนักงาน: สามารถแยกสิทธิ์ได้ทั้ง พนักงานขาย พนักงานสต็อก และผู้จัดการร้าน',
    ],
    tip: 'แนะนำให้กดส่งออกไฟล์สำรอง JSON เก็บไว้อาทิตย์ละ 1 ครั้ง เพื่อความอุ่นใจสูงสุด',
  },
  {
    id: 'ch-faq',
    icon: HelpCircle,
    title: '10. แก้ปัญหาที่เจอบ่อย & แจ้งปัญหาให้ทีมงาน',
    summary: 'วิธีแก้เบื้องต้นเมื่อใช้งานแล้วติดขัด',
    diagram: null,
    steps: [
      'กล้องไม่เปิด: ตรวจสอบสิทธิ์กล้องในเบราว์เซอร์ (Safari: การตั้งค่า → Safari → กล้อง → อนุญาต / Chrome: กดไอคอนหน้าช่องเว็บ)',
      'สแกนบนมือถือช้าหรือค้าง: ปิดแท็บอื่นที่เปิดค้างเยอะๆ และตรวจให้ใช้เว็บเวอร์ชันล่าสุด (รีเฟรชหน้า 1 ครั้ง)',
      'หาสินค้าไม่เจอหลังเพิ่มบนอีกเครื่อง: ตรวจว่าเข้าด้วยบัญชีอีเมลเดียวกัน และกดปุ่ม "ซิงก์คลาวด์แล้ว" มุมขวาบน',
      'เจอปัญหาอื่นหรือมีข้อเสนอแนะ: กดปุ่ม "แจ้งปัญหา" มุมขวาล่าง พิมพ์บอกสั้นๆ ว่าเกิดตอนทำอะไร ทีมงานจะตามดูและแก้ไขให้ครับ',
    ],
    tip: 'ช่วงนี้เป็นเวอร์ชันทดลองใช้ฟรี ทุกความคิดเห็นของคุณมีผลต่อการปรับปรุงพารวยในรอบถัดไปโดยตรง',
  },
];

export function HelpCenterView({ onBack, onStartSignup, onOpenFeedback }) {
  const [search, setSearch] = useState('');

  const filteredChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CHAPTERS;
    return CHAPTERS.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.steps.some((s) => s.toLowerCase().includes(q)) ||
        (c.tip && c.tip.toLowerCase().includes(q))
    );
  }, [search]);

  return (
    <div className="landing-shell manual-page">
      <header className="landing-nav no-print">
        <div className="landing-container landing-nav-inner">
          <div className="flex items-center gap-3">
            {onBack && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={16} />
                <span>กลับ</span>
              </button>
            )}
            <div className="landing-brand">
              <img src="/logo.png" alt="พารวย" className="landing-logo" />
              <div className="landing-brand-text">
                <span className="landing-brand-name">คู่มือการใช้งานพารวย</span>
                <span className="landing-brand-sub">{BETA_BADGE_LABEL}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary btn-sm hide-on-mobile" onClick={() => window.print()}>
              <Printer size={15} />
              <span>พิมพ์ / บันทึก PDF</span>
            </button>
            {onOpenFeedback && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenFeedback}>
                <MessageSquarePlus size={15} />
                <span>แจ้งปัญหา</span>
              </button>
            )}
            {onStartSignup && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onStartSignup}>
                สร้างร้านฟรี
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="landing-container py-6">
        <div className="manual-hero-head">
          <div>
            <span className="beta-tag mb-2 inline-block">{BETA_BADGE_LABEL}</span>
            <h1 className="text-2xl font-bold flex items-center gap-2 mb-1">
              <BookOpen size={24} className="text-primary" />
              <span>คู่มือการใช้งาน พารวย POS</span>
            </h1>
            <p className="text-muted text-sm">
              อ่านง่าย ทำตามได้ทีละขั้น มีภาพประกอบทุกขั้นตอนสำคัญ ใช้ได้ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์
            </p>
          </div>
          <div className="manual-search-box no-print">
            <Search size={16} className="input-icon" />
            <input
              type="text"
              className="form-control"
              placeholder="ค้นหาในคู่มือ เช่น ปืนสแกน, ลงเชื่อ, หมู 50 บาท..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="manual-layout-grid">
          {/* Sticky Table of Contents */}
          <aside className="manual-toc no-print" aria-label="สารบัญคู่มือ">
            <div className="manual-toc-card">
              <strong className="manual-toc-title">สารบัญ</strong>
              <nav className="manual-toc-links">
                {CHAPTERS.map((ch) => (
                  <a key={ch.id} href={`#${ch.id}`} className="manual-toc-link">
                    {ch.title}
                  </a>
                ))}
              </nav>
              <div className="manual-toc-footer">
                <a href="/USER_MANUAL_TH.md" download className="text-xs text-muted flex items-center gap-1" style={{ display: 'none' }}>
                  <Download size={13} /> ดาวน์โหลดไฟล์คู่มือ
                </a>
                <button type="button" className="btn btn-secondary btn-sm w-full" onClick={() => window.print()}>
                  <Printer size={14} />
                  <span>พิมพ์ / เซฟเป็น PDF</span>
                </button>
              </div>
            </div>
          </aside>

          {/* Chapters Body */}
          <div className="manual-chapters-col">
            {filteredChapters.length === 0 ? (
              <div className="pos-card-box text-center py-8">
                <p className="text-muted">ไม่พบหัวข้อที่ตรงกับ “{search}”</p>
                <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => setSearch('')}>
                  ล้างคำค้น
                </button>
              </div>
            ) : (
              filteredChapters.map((ch) => {
                const Icon = ch.icon;
                return (
                  <article key={ch.id} id={ch.id} className="manual-chapter-card">
                    <div className="manual-chapter-head">
                      <div className="manual-chapter-icon">
                        <Icon size={20} />
                      </div>
                      <div>
                        <h2>{ch.title}</h2>
                        <p>{ch.summary}</p>
                      </div>
                    </div>

                    {ch.diagram && <ManualDiagram type={ch.diagram} />}

                    <ol className="manual-steps-list">
                      {ch.steps.map((step, i) => (
                        <li key={i}>
                          <span className="manual-step-dot">{i + 1}</span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>

                    {ch.tip && (
                      <div className="manual-tip-box">
                        <Check size={16} className="text-success shrink-0" />
                        <span><strong>คำแนะนำ:</strong> {ch.tip}</span>
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {onOpenFeedback && (
              <div className="manual-feedback-cta no-print">
                <div>
                  <h3>ยังติดปัญหาหรือหาคำตอบไม่เจอ?</h3>
                  <p className="text-sm text-muted">
                    ส่งข้อความหาทีมงานได้โดยตรงเลยครับ เราอ่านทุกเรื่องเพื่อปรับปรุงในรุ่นทดลองใช้ฟรีนี้
                  </p>
                </div>
                <button type="button" className="btn btn-primary" onClick={onOpenFeedback}>
                  <MessageSquarePlus size={16} />
                  <span>ไปหน้าแจ้งปัญหา</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
