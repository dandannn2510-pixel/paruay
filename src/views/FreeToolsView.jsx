import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Barcode,
  TrendingUp,
  Calculator,
  Package,
  Scale,
  Tag,
  QrCode,
  Printer,
  Banknote,
  Search,
  CheckCircle2,
  Share2,
  Download,
} from 'lucide-react';
import {
  bahtToSatang,
  satangToBaht,
  formatBaht,
  calcWeightFromBudget,
  calcPriceFromWeight,
  calcChangeSatang,
} from '../utils/money';
import {
  generateInStoreBarcode,
  getEan13BinaryPattern,
  inspectBarcode,
} from '../utils/barcode';
import { lookupBarcodeWaterfall } from '../services/productHub';

const TOOLS_LIST = [
  { id: 'barcode-lookup', label: '1. ค้นหาสินค้าจากบาร์โค้ด', icon: Search },
  { id: 'profit-calc', label: '2. เครื่องคำนวณกำไร', icon: TrendingUp },
  { id: 'price-from-cost', label: '3. คำนวณราคาขายจากต้นทุน', icon: Calculator },
  { id: 'pack-unit-price', label: '4. ราคาต่อชิ้นจากราคายกแพ็ก', icon: Package },
  { id: 'weight-price', label: '5. คำนวณน้ำหนักและราคา', icon: Scale },
  { id: 'price-tag', label: '6. สร้างป้ายราคาสินค้า', icon: Tag },
  { id: 'instore-barcode', label: '7. สร้างบาร์โค้ดภายในร้าน', icon: Barcode },
  { id: 'shop-qr', label: '8. สร้าง QR Code ลิงก์ร้านค้า', icon: QrCode },
  { id: 'printable-list', label: '9. สร้างรายการสินค้าเพื่อพิมพ์', icon: Printer },
  { id: 'change-calc', label: '10. เครื่องคำนวณเงินทอน', icon: Banknote },
];

function computeThaiChangeBreakdown(changeBaht) {
  let remaining = Math.round(changeBaht * 100);
  const denoms = [
    { label: 'แบงก์ 1,000', val: 100000 },
    { label: 'แบงก์ 500', val: 50000 },
    { label: 'แบงก์ 100', val: 10000 },
    { label: 'แบงก์ 50', val: 5000 },
    { label: 'แบงก์ 20', val: 2000 },
    { label: 'เหรียญ 10', val: 1000 },
    { label: 'เหรียญ 5', val: 500 },
    { label: 'เหรียญ 2', val: 200 },
    { label: 'เหรียญ 1', val: 100 },
    { label: 'เหรียญ 50 สตางค์', val: 50 },
    { label: 'เหรียญ 25 สตางค์', val: 25 },
  ];
  const out = [];
  for (const d of denoms) {
    const count = Math.floor(remaining / d.val);
    if (count > 0) {
      out.push({ label: d.label, count });
      remaining -= count * d.val;
    }
  }
  return out;
}

export function FreeToolsView({ initialTool = 'barcode-lookup', onBack, onStartSignup }) {
  const [activeTool, setActiveTool] = useState(
    TOOLS_LIST.some((t) => t.id === initialTool) ? initialTool : 'barcode-lookup'
  );
  const [copiedLink, setCopiedLink] = useState(false);

  // Tool 1: Barcode Lookup
  const [bcCode, setBcCode] = useState('');
  const [bcResult, setBcResult] = useState(null);
  const [bcLoading, setBcLoading] = useState(false);

  // Tool 2: Profit Calculator
  const [pCost, setPCost] = useState('45');
  const [pSell, setPSell] = useState('58');
  const [pQty, setPQty] = useState('10');

  // Tool 3: Selling Price from Cost
  const [cCost, setCCost] = useState('24');
  const [cTargetMargin, setCTargetMargin] = useState('20');

  // Tool 4: Pack -> Per Unit Price
  const [packPrice, setPackPrice] = useState('46');
  const [packCount, setPackCount] = useState('12');

  // Tool 5: Weight & Price
  const [wPricePerKg, setWPricePerKg] = useState('160');
  const [wBudget, setWBudget] = useState('50');
  const [wKg, setWKg] = useState('0.500');

  // Tool 6: Price Tag Generator
  const [tagName, setTagName] = useState('น้ำดื่ม 600 มล.');
  const [tagPrice, setTagPrice] = useState('7');
  const [tagUnit, setTagUnit] = useState('ขวด');
  const [tagNote, setTagNote] = useState('แพ็ก 12 ขวด 58 บาท');

  // Tool 7: In-store Barcode Generator
  const [bcSeed, setBcSeed] = useState('1001');
  const [bcProdName, setBcProdName] = useState('หมูเนื้อแดงสด');
  const generatedCode = generateInStoreBarcode(Number(bcSeed) || 1);
  const generatedPattern = getEan13BinaryPattern(generatedCode);

  // Tool 8: Shop QR Code Generator
  const [qrUrl, setQrUrl] = useState('https://paruay-rosy.vercel.app/?shop=demo-shop');
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!qrUrl.trim()) return;
    QRCode.toDataURL(qrUrl.trim(), { width: 260, margin: 2 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [qrUrl]);

  // Tool 9: Printable Product List
  const [listItems, setListItems] = useState([
    { name: 'น้ำดื่ม 600 มล.', price: '7', unit: 'ขวด' },
    { name: 'บะหมี่ต้มยำกุ้ง', price: '7', unit: 'ซอง' },
    { name: 'ไข่ไก่เบอร์ 2 (แผง)', price: '145', unit: 'แผง' },
  ]);
  const [newListName, setNewListName] = useState('');
  const [newListPrice, setNewListPrice] = useState('');
  const [newListUnit, setNewListUnit] = useState('ชิ้น');

  // Tool 10: Change Calculator
  const [chBill, setChBill] = useState('137.50');
  const [chCash, setChCash] = useState('500');

  const handleSelectTool = (toolId) => {
    setActiveTool(toolId);
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('view', 'tools');
      u.searchParams.set('tool', toolId);
      window.history.replaceState({}, '', u.toString());
    } catch {
      // ignore
    }
  };

  const handleShareToolUrl = () => {
    try {
      navigator.clipboard?.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  // Calculations
  const profitPerUnitSatang = bahtToSatang(pSell) - bahtToSatang(pCost);
  const profitTotalSatang = profitPerUnitSatang * (Number(pQty) || 0);
  const marginPct = Number(pSell) > 0 ? ((satangToBaht(profitPerUnitSatang) / Number(pSell)) * 100) : 0;
  const markupPct = Number(pCost) > 0 ? ((satangToBaht(profitPerUnitSatang) / Number(pCost)) * 100) : 0;

  const targetMarginNum = Math.min(95, Math.max(0, Number(cTargetMargin) || 0));
  const suggestedSellByMargin = Number(cCost) > 0 ? Number(cCost) / (1 - targetMarginNum / 100) : 0;
  const suggestedSellByMarkup = Number(cCost) > 0 ? Number(cCost) * (1 + targetMarginNum / 100) : 0;

  const perUnitFromPack = Number(packCount) > 0 ? Number(packPrice) / Number(packCount) : 0;
  const weightFromBudgetRes = calcWeightFromBudget(wBudget, wPricePerKg, 0.5);
  const priceFromWeightRes = calcPriceFromWeight(Number(wKg) || 0, Number(wPricePerKg) || 0);
  const changeRes = calcChangeSatang(bahtToSatang(chCash), bahtToSatang(chBill));
  const changeBreakdown = changeRes.sufficient ? computeThaiChangeBreakdown(satangToBaht(changeRes.changeSatang)) : [];

  return (
    <div className="tools-page">
      <header className="landing-nav">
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
                <span className="landing-brand-name">เครื่องมือร้านค้าฟรี</span>
                <span className="landing-brand-sub">พารวย — ใช้งานได้ทันทีไม่ต้องสมัครสมาชิก</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleShareToolUrl}>
              {copiedLink ? <CheckCircle2 size={15} className="text-success" /> : <Share2 size={15} />}
              <span>{copiedLink ? 'คัดลอกลิงก์แล้ว' : 'แชร์เครื่องมือนี้'}</span>
            </button>
            {onStartSignup && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onStartSignup}>
                สร้างร้านฟรี
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="landing-container tools-layout">
        <aside className="tools-sidebar" aria-label="รายการเครื่องมือฟรี">
          {TOOLS_LIST.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                className={`tools-nav-btn ${activeTool === tool.id ? 'active' : ''}`}
                onClick={() => handleSelectTool(tool.id)}
              >
                <Icon size={17} />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </aside>

        <section className="tools-workspace">
          {/* 1. Barcode Lookup */}
          {activeTool === 'barcode-lookup' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องมือค้นหาสินค้าจากบาร์โค้ด</h1>
              <p className="tool-desc">ตรวจสอบความถูกต้องของเลข GTIN (EAN-13 / EAN-8 / UPC) และค้นหาในฐานข้อมูลกลาง</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBcLoading(true);
                  const res = await lookupBarcodeWaterfall(bcCode, [], { allowExternalApi: true });
                  setBcResult(res);
                  setBcLoading(false);
                }}
                className="flex gap-2 mt-3"
              >
                <input
                  type="text"
                  className="form-control font-mono flex-1"
                  placeholder="ใส่เลขบาร์โค้ด เช่น 8850999320004"
                  value={bcCode}
                  onChange={(e) => setBcCode(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={bcLoading}>
                  {bcLoading ? 'กำลังค้นหา...' : 'ค้นหา'}
                </button>
              </form>
              {bcCode && (
                <p className="text-xs text-muted mt-2">
                  รูปแบบที่ตรวจพบ: <strong>{inspectBarcode(bcCode).type}</strong> —{' '}
                  {inspectBarcode(bcCode).valid ? 'Check Digit ถูกต้อง' : inspectBarcode(bcCode).error}
                </p>
              )}
              {bcResult && (
                <div className="tool-result-box mt-3">
                  {bcResult.found && bcResult.globalProduct ? (
                    <div>
                      <strong>{bcResult.globalProduct.productNameTh}</strong>
                      <p className="text-xs text-muted mt-1">
                        แหล่งข้อมูล: {bcResult.sourceLabel}
                      </p>
                    </div>
                  ) : (
                    <span>ไม่พบข้อมูลสินค้าในคลังกลางสำหรับรหัสนี้</span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 2. Profit Calculator */}
          {activeTool === 'profit-calc' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องคำนวณกำไรร้านค้า</h1>
              <p className="tool-desc">คำนวณกำไรต่อชิ้น กำไรรวม อัตรากำไรขั้นต้น (Margin) และ Markup ด้วยหน่วยสตางค์แม่นยำ</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ราคาทุน (บาท)</label>
                  <input type="number" step="0.25" className="form-control" value={pCost} onChange={(e) => setPCost(e.target.value)} />
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">ราคาขาย (บาท)</label>
                  <input type="number" step="0.25" className="form-control" value={pSell} onChange={(e) => setPSell(e.target.value)} />
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">จำนวนที่ขาย</label>
                  <input type="number" min="1" className="form-control" value={pQty} onChange={(e) => setPQty(e.target.value)} />
                </div>
              </div>
              <div className="tool-metrics-row mt-3">
                <div className="tool-metric">
                  <span>กำไรต่อชิ้น</span>
                  <strong className="tabular-nums text-success">{formatBaht(satangToBaht(profitPerUnitSatang))} ฿</strong>
                </div>
                <div className="tool-metric">
                  <span>กำไรรวม ({pQty} ชิ้น)</span>
                  <strong className="tabular-nums text-primary">{formatBaht(satangToBaht(profitTotalSatang))} ฿</strong>
                </div>
                <div className="tool-metric">
                  <span>Margin / Markup</span>
                  <strong className="tabular-nums">{marginPct.toFixed(1)}% / {markupPct.toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          )}

          {/* 3. Price From Cost */}
          {activeTool === 'price-from-cost' && (
            <div className="pos-card-box">
              <h1 className="tool-title">คำนวณราคาขายจากต้นทุน</h1>
              <p className="tool-desc">ใส่ราคาทุนและเปอร์เซ็นต์กำไรที่ต้องการ เพื่อตั้งราคาขายหน้าร้านไม่ให้ขาดทุน</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ต้นทุนสินค้า (บาท)</label>
                  <input type="number" step="0.25" className="form-control" value={cCost} onChange={(e) => setCCost(e.target.value)} />
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">กำไรที่ต้องการ (%)</label>
                  <input type="number" min="1" max="90" className="form-control" value={cTargetMargin} onChange={(e) => setCTargetMargin(e.target.value)} />
                </div>
              </div>
              <div className="tool-metrics-row mt-3">
                <div className="tool-metric">
                  <span>ราคาขาย (คิดแบบ Margin {targetMarginNum}%)</span>
                  <strong className="tabular-nums text-primary">{formatBaht(suggestedSellByMargin)} ฿</strong>
                </div>
                <div className="tool-metric">
                  <span>ราคาขาย (คิดแบบบวกเพิ่ม Markup {targetMarginNum}%)</span>
                  <strong className="tabular-nums">{formatBaht(suggestedSellByMarkup)} ฿</strong>
                </div>
              </div>
            </div>
          )}

          {/* 4. Pack to Unit Price */}
          {activeTool === 'pack-unit-price' && (
            <div className="pos-card-box">
              <h1 className="tool-title">คำนวณราคาต่อชิ้นจากราคายกแพ็ก / ยกลัง</h1>
              <p className="tool-desc">ช่วยเทียบต้นทุนเวลาซื้อของจากแม็คโครหรือร้านค้าส่ง</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ราคายกแพ็ก / ยกลัง (บาท)</label>
                  <input type="number" step="0.25" className="form-control" value={packPrice} onChange={(e) => setPackPrice(e.target.value)} />
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">จำนวนชิ้นใน 1 แพ็ก</label>
                  <input type="number" min="1" className="form-control" value={packCount} onChange={(e) => setPackCount(e.target.value)} />
                </div>
              </div>
              <div className="tool-result-box mt-3">
                <span>ต้นทุนเฉลี่ยต่อชิ้น: </span>
                <strong className="tabular-nums text-xl text-primary">{formatBaht(perUnitFromPack)} บาท / ชิ้น</strong>
              </div>
            </div>
          )}

          {/* 5. Weight & Price Calculator */}
          {activeTool === 'weight-price' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องคำนวณน้ำหนักและราคา (ของสด / แบ่งขาย)</h1>
              <p className="tool-desc">คำนวณได้ทั้งชั่งน้ำหนักเป็นเงิน และลูกค้าบอกจำนวนเงินเพื่อหาน้ำหนัก</p>
              <div className="form-group mt-3">
                <label className="form-label">ราคาขายต่อกิโลกรัม (บาท/กก.)</label>
                <input type="number" step="1" className="form-control" value={wPricePerKg} onChange={(e) => setWPricePerKg(e.target.value)} />
              </div>
              <div className="form-row">
                <div className="form-group flex-1">
                  <label className="form-label">ลูกค้าขอซื้อเป็นเงิน (บาท)</label>
                  <input type="number" step="1" className="form-control" value={wBudget} onChange={(e) => setWBudget(e.target.value)} />
                  <div className="tool-result-box mt-2">
                    น้ำหนักที่ได้: <strong className="tabular-nums text-primary">{weightFromBudgetRes.weightGrams} กรัม ({weightFromBudgetRes.weightKg} กก.)</strong>
                  </div>
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">หรือชั่งได้น้ำหนัก (กิโลกรัม)</label>
                  <input type="number" step="0.005" className="form-control" value={wKg} onChange={(e) => setWKg(e.target.value)} />
                  <div className="tool-result-box mt-2">
                    คิดเป็นเงิน: <strong className="tabular-nums text-success">{formatBaht(priceFromWeightRes.totalBaht)} บาท</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. Printable Price Tag */}
          {activeTool === 'price-tag' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องสร้างป้ายราคาสินค้า</h1>
              <p className="tool-desc">กรอกข้อมูลแล้วกดพิมพ์ติดชั้นวางได้ทันที</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ชื่อสินค้า</label>
                  <input type="text" className="form-control" value={tagName} onChange={(e) => setTagName(e.target.value)} />
                </div>
                <div className="form-group" style={{ width: '120px' }}>
                  <label className="form-label">ราคา (บาท)</label>
                  <input type="number" className="form-control" value={tagPrice} onChange={(e) => setTagPrice(e.target.value)} />
                </div>
                <div className="form-group" style={{ width: '100px' }}>
                  <label className="form-label">หน่วย</label>
                  <input type="text" className="form-control" value={tagUnit} onChange={(e) => setTagUnit(e.target.value)} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">ข้อความเพิ่มเติมบนป้าย</label>
                <input type="text" className="form-control" value={tagNote} onChange={(e) => setTagNote(e.target.value)} />
              </div>

              <div className="printable-price-tag my-4">
                <div className="tag-head">{tagName}</div>
                <div className="tag-price tabular-nums">{Number(tagPrice || 0).toLocaleString('th-TH')} <span>บาท / {tagUnit}</span></div>
                {tagNote && <div className="tag-note">{tagNote}</div>}
              </div>

              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={16} />
                <span>พิมพ์ป้ายราคา</span>
              </button>
            </div>
          )}

          {/* 7. In-Store Barcode Generator */}
          {activeTool === 'instore-barcode' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องสร้างบาร์โค้ดภายในร้าน (EAN-13 Prefix 20)</h1>
              <p className="tool-desc">สร้างรหัสตามมาตรฐาน GS1 สำหรับสินค้าที่ไม่มีบาร์โค้ด เช่น ของสด ผัก ข้าวสารตักแบ่งขาย</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ชื่อสินค้าบนสติกเกอร์</label>
                  <input type="text" className="form-control" value={bcProdName} onChange={(e) => setBcProdName(e.target.value)} />
                </div>
                <div className="form-group" style={{ width: '160px' }}>
                  <label className="form-label">ลำดับรหัสสินค้า</label>
                  <input type="number" min="1" className="form-control font-mono" value={bcSeed} onChange={(e) => setBcSeed(e.target.value)} />
                </div>
              </div>

              <div className="barcode-preview-box my-4">
                <strong className="block mb-2">{bcProdName}</strong>
                {generatedPattern && (
                  <svg width="240" height="72" viewBox={`0 0 ${generatedPattern.length * 2} 72`} role="img" aria-label={generatedCode}>
                    <rect width="100%" height="100%" fill="#ffffff" />
                    {generatedPattern.split('').map((bit, i) =>
                      bit === '1' ? <rect key={i} x={i * 2} y="4" width="2" height="60" fill="#171717" /> : null
                    )}
                  </svg>
                )}
                <div className="font-mono font-bold mt-1">{generatedCode}</div>
              </div>

              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={16} />
                <span>พิมพ์บาร์โค้ด</span>
              </button>
            </div>
          )}

          {/* 8. Shop QR Code Generator */}
          {activeTool === 'shop-qr' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องสร้าง QR Code ลิงก์ร้านค้า</h1>
              <p className="tool-desc">ใส่ลิงก์หน้าร้านออนไลน์ เพจ หรือ LINE ของร้านเพื่อสร้าง QR Code ติดหน้าร้าน</p>
              <div className="form-group mt-3">
                <label className="form-label">ลิงก์ (URL)</label>
                <input type="url" className="form-control" value={qrUrl} onChange={(e) => setQrUrl(e.target.value)} />
              </div>
              {qrDataUrl && (
                <div className="flex flex-col items-center my-4">
                  <img src={qrDataUrl} alt="QR Code ร้านค้า" className="qr-generated-img" />
                  <a href={qrDataUrl} download="paruay-shop-qr.png" className="btn btn-primary mt-3">
                    <Download size={16} />
                    <span>ดาวน์โหลดรูป QR Code (PNG)</span>
                  </a>
                </div>
              )}
            </div>
          )}

          {/* 9. Printable Product List */}
          {activeTool === 'printable-list' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องสร้างรายการสินค้าเพื่อพิมพ์</h1>
              <p className="tool-desc">จัดทำใบรายการราคาสินค้าหน้าร้านสำหรับติดป้ายหรือแจกลูกค้า</p>
              <div className="form-row mt-3">
                <input type="text" className="form-control flex-1" placeholder="ชื่อสินค้า" value={newListName} onChange={(e) => setNewListName(e.target.value)} />
                <input type="number" className="form-control" style={{ width: '100px' }} placeholder="ราคา" value={newListPrice} onChange={(e) => setNewListPrice(e.target.value)} />
                <input type="text" className="form-control" style={{ width: '90px' }} placeholder="หน่วย" value={newListUnit} onChange={(e) => setNewListUnit(e.target.value)} />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (!newListName.trim() || !newListPrice) return;
                    setListItems((prev) => [...prev, { name: newListName.trim(), price: newListPrice, unit: newListUnit || 'ชิ้น' }]);
                    setNewListName('');
                    setNewListPrice('');
                  }}
                >
                  เพิ่ม
                </button>
              </div>
              <table className="pos-table mt-4">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>รายการสินค้า</th>
                    <th className="text-right">ราคา (บาท)</th>
                    <th>หน่วย</th>
                  </tr>
                </thead>
                <tbody>
                  {listItems.map((it, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>{it.name}</td>
                      <td className="text-right tabular-nums font-bold">{Number(it.price).toFixed(2)}</td>
                      <td>{it.unit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button type="button" className="btn btn-primary mt-3" onClick={() => window.print()}>
                <Printer size={16} />
                <span>พิมพ์รายการสินค้า</span>
              </button>
            </div>
          )}

          {/* 10. Change Calculator */}
          {activeTool === 'change-calc' && (
            <div className="pos-card-box">
              <h1 className="tool-title">เครื่องคำนวณเงินทอน</h1>
              <p className="tool-desc">คำนวณเงินทอนแม่นยำถึงระดับสตางค์ พร้อมแนะนำการหยิบธนบัตรและเหรียญ</p>
              <div className="form-row mt-3">
                <div className="form-group flex-1">
                  <label className="form-label">ยอดซื้อทั้งหมด (บาท)</label>
                  <input type="number" step="0.25" className="form-control" value={chBill} onChange={(e) => setChBill(e.target.value)} />
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">เงินสดที่รับจากลูกค้า (บาท)</label>
                  <input type="number" step="1" className="form-control" value={chCash} onChange={(e) => setChCash(e.target.value)} />
                </div>
              </div>
              <div className="tool-result-box mt-3">
                {changeRes.sufficient ? (
                  <div>
                    <span>เงินทอน: </span>
                    <strong className="tabular-nums text-2xl text-success">
                      {formatBaht(satangToBaht(changeRes.changeSatang))} บาท
                    </strong>
                    {changeBreakdown.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {changeBreakdown.map((b, i) => (
                          <span key={i} className="badge-tag tag-discrete">{b.label} x {b.count}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <strong className="text-danger tabular-nums">
                    เงินที่รับยังขาดอีก {formatBaht(satangToBaht(changeRes.shortfallSatang))} บาท
                  </strong>
                )}
              </div>
            </div>
          )}

          {/* Gentle non-intrusive CTA */}
          {onStartSignup && (
            <div className="tools-soft-cta mt-4">
              <div>
                <strong>อยากบันทึกสินค้าและคำนวณยอดขายอัตโนมัติในร้านของคุณ?</strong>
                <p className="text-xs text-muted">เปิดร้านฟรีบนพารวยได้ทันที ไม่มีค่าใช้จ่ายเริ่มต้น</p>
              </div>
              <button type="button" className="btn btn-primary" onClick={onStartSignup}>
                สร้างร้านฟรี
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
