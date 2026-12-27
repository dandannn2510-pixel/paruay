import React, { useState } from 'react';
import {
  Search,
  Database,
  Upload,
  Plus,
  CheckCircle2,
  AlertCircle,
  Flag,
  Undo2,
  Share2,
  ShieldCheck,
  FileSpreadsheet,
  Layers,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { GLOBAL_CATEGORIES } from '../data/thaiProductCatalog';
import {
  getAllVerifiedGlobalProducts,
  lookupBarcodeWaterfall,
  listCommunitySubmissions,
  submitCommunityProduct,
  reviewCommunitySubmission,
  reportProductIssue,
  parseDelimitedText,
  autoGuessColumnMapping,
  validateImportRows,
  getProductHubStats,
} from '../services/productHub';
import { generateInStoreBarcode, inspectBarcode } from '../utils/barcode';

export function ProductHubView() {
  const { products, addProduct, bulkImportProducts, undoLastImport, lastImportBatch } = useStore();
  const { currentUser } = useAuth();

  const [activeTab, setActiveTab] = useState('catalog'); // 'catalog' | 'lookup' | 'import' | 'community'
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [toast, setToast] = useState('');

  // Barcode Lookup Waterfall state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Community Submission state
  const [subName, setSubName] = useState('');
  const [subGtin, setSubGtin] = useState('');
  const [subBrand, setSubBrand] = useState('');
  const [subVariant, setSubVariant] = useState('');
  const [subUnit, setSubUnit] = useState('ชิ้น');
  const [subCategory, setSubCategory] = useState('cat_dry_food');
  const [subConsent, setSubConsent] = useState(false);
  const [submissions, setSubmissions] = useState(() => listCommunitySubmissions());

  // Bulk Import Pipeline state
  const [importText, setImportText] = useState('');
  const [parsedImport, setParsedImport] = useState(null);
  const [colMapping, setColMapping] = useState({
    name: '',
    barcode: '',
    sellPrice: '',
    costPrice: '',
    stock: '',
    unit: '',
  });
  const [validationResult, setValidationResult] = useState(null);

  const stats = getProductHubStats();
  const globalCatalog = getAllVerifiedGlobalProducts();

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const handleAddGlobalToStore = (gp) => {
    const already = products.some(
      (p) =>
        (gp.gtin && String(p.barcode || '').trim() === String(gp.gtin).trim()) ||
        p.name.toLowerCase() === gp.productNameTh.toLowerCase()
    );
    if (already) {
      showToast(`"${gp.productNameTh}" มีอยู่ในร้านของคุณแล้ว`);
      return;
    }

    const units =
      gp.packUnit && gp.conversionRate > 1
        ? [
            {
              id: 'u_' + Date.now(),
              unitName: `${gp.packUnit} ${gp.conversionRate} ${gp.unit}`,
              conversionRate: gp.conversionRate,
              sellPrice: Math.round((gp.suggestedRetail || 10) * gp.conversionRate * 0.92),
              barcode: '',
            },
          ]
        : [];

    addProduct({
      name: gp.productNameTh,
      barcode: gp.gtin || generateInStoreBarcode(Date.now() % 9999999),
      categoryId: gp.category || 'cat_dry_food',
      type: gp.isWeighted ? 'fresh' : 'packaged',
      isWeighted: Boolean(gp.isWeighted),
      unit: gp.unit || 'ชิ้น',
      baseUnit: gp.unit || 'ชิ้น',
      sellPrice: gp.suggestedRetail || 10,
      costPrice: gp.suggestedCost || 0,
      stock: gp.isWeighted ? 5 : (gp.conversionRate || 1) * 2,
      minStockAlert: gp.isWeighted ? 2 : 5,
      units,
      globalProductId: gp.id,
    });
    showToast(`เพิ่ม "${gp.productNameTh}" เข้าร้านแล้ว`);
  };

  const handleWaterfallLookup = async (e) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    setLookupLoading(true);
    try {
      const res = await lookupBarcodeWaterfall(lookupInput.trim(), products, { allowExternalApi: true });
      setLookupResult(res);
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSubmitCommunity = (e) => {
    e.preventDefault();
    if (!subConsent) {
      showToast('กรุณายืนยันความยินยอมแบ่งปันข้อมูลสินค้าทั่วไปก่อนส่ง');
      return;
    }
    const res = submitCommunityProduct(
      {
        gtin: subGtin,
        productNameTh: subName,
        brand: subBrand,
        variant: subVariant,
        unit: subUnit,
        category: subCategory,
      },
      currentUser?.email || ''
    );
    if (!res.success) {
      showToast(res.error);
      return;
    }
    setSubmissions(listCommunitySubmissions());
    setSubName('');
    setSubGtin('');
    setSubBrand('');
    setSubVariant('');
    setSubConsent(false);
    showToast('ส่งข้อมูลสินค้าเข้าคิวตรวจสอบเรียบร้อยแล้ว');
  };

  const handleModerate = (id, nextStatus) => {
    reviewCommunitySubmission(id, nextStatus, 'ตรวจสอบโดยผู้ดูแล', currentUser?.email || 'reviewer');
    setSubmissions(listCommunitySubmissions());
    showToast(`อัปเดตสถานะเป็น ${nextStatus} แล้ว`);
  };

  const handleReportIssue = (gp) => {
    reportProductIssue({
      globalProductId: gp.id,
      productName: gp.productNameTh,
      issueType: 'wrong_name',
      detail: 'ผู้ใช้แจ้งตรวจสอบข้อมูลสินค้า',
      reportedBy: currentUser?.email || 'user',
    });
    showToast(`ส่งรายงานตรวจสอบข้อมูล "${gp.productNameTh}" แล้ว`);
  };

  // Bulk Import Handlers
  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      setImportText(text);
      runParse(text);
    };
    reader.readAsText(file, 'utf-8');
  };

  const runParse = (raw) => {
    const parsed = parseDelimitedText(raw);
    setParsedImport(parsed);
    if (parsed.headers.length > 0) {
      const guessed = autoGuessColumnMapping(parsed.headers);
      setColMapping(guessed);
      setValidationResult(validateImportRows(parsed.rows, guessed, products));
    } else {
      setValidationResult(null);
    }
  };

  const handleMappingChange = (field, headerName) => {
    const next = { ...colMapping, [field]: headerName };
    setColMapping(next);
    if (parsedImport?.rows) {
      setValidationResult(validateImportRows(parsedImport.rows, next, products));
    }
  };

  const handleCommitImport = () => {
    if (!validationResult || validationResult.validRows.length === 0) return;
    const res = bulkImportProducts(validationResult.validRows);
    if (res) {
      showToast(`นำเข้าสินค้าใหม่สำเร็จ ${res.count} รายการ`);
      setImportText('');
      setParsedImport(null);
      setValidationResult(null);
    }
  };

  const filteredCatalog = globalCatalog.filter((gp) => {
    const q = search.toLowerCase().trim();
    const matchQ =
      !q ||
      gp.productNameTh.toLowerCase().includes(q) ||
      (gp.brand && gp.brand.toLowerCase().includes(q)) ||
      (gp.subcategory && gp.subcategory.toLowerCase().includes(q)) ||
      (gp.gtin && gp.gtin.includes(q));
    const matchCat = categoryFilter === 'all' || gp.category === categoryFilter;
    return matchQ && matchCat;
  });

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>คลังสินค้ากลางพารวย (Product Hub)</h2>
          <p className="section-subtitle">
            ค้นหาบาร์โค้ด นำเข้าสินค้าจาก CSV/Excel/JSON และเลือกชุดสินค้าเริ่มต้นสำหรับร้านค้าไทย
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="status-pill status-normal">
            สินค้าผ่านการตรวจสอบ: {stats.verifiedGlobalCount} รายการ
          </span>
        </div>
      </div>

      {toast && (
        <div className="inline-alert inline-alert-success mb-4" role="status">
          <CheckCircle2 size={18} />
          <span>{toast}</span>
        </div>
      )}

      {/* Privacy Notice */}
      <div className="inline-alert inline-alert-info mb-4">
        <ShieldCheck size={18} />
        <span>
          คลังสินค้ากลางเก็บเฉพาะชื่อสินค้า ยี่ห้อ ขนาด หมวดหมู่ และบาร์โค้ดเท่านั้น
          ราคาทุน ราคาขาย สต็อก และยอดขายของร้านคุณจะไม่ถูกเปิดเผยสู่ฐานข้อมูลกลาง
        </span>
      </div>

      {/* Sub Navigation Tabs */}
      <div className="tab-strip mb-4">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'catalog' ? 'active' : ''}`}
          onClick={() => setActiveTab('catalog')}
        >
          <Database size={16} />
          <span>ชุดสินค้าเริ่มต้น ({globalCatalog.length})</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'lookup' ? 'active' : ''}`}
          onClick={() => setActiveTab('lookup')}
        >
          <Search size={16} />
          <span>ค้นหาบาร์โค้ดตามลำดับ</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'import' ? 'active' : ''}`}
          onClick={() => setActiveTab('import')}
        >
          <FileSpreadsheet size={16} />
          <span>นำเข้า CSV / Excel / JSON</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'community' ? 'active' : ''}`}
          onClick={() => setActiveTab('community')}
        >
          <Share2 size={16} />
          <span>คลังสินค้าชุมชน ({submissions.length})</span>
        </button>
      </div>

      {/* TAB 1: Curated Thai Starter Catalog */}
      {activeTab === 'catalog' && (
        <div>
          <div className="filter-controls-bar">
            <div className="search-input-wrapper flex-1">
              <Search size={18} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="ค้นหาชื่อสินค้า หมวดย่อย หรือบาร์โค้ด..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="form-control select-dropdown"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">ทุกหมวดหมู่ ({globalCatalog.length})</option>
              {GLOBAL_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.nameTh}</option>
              ))}
            </select>
          </div>

          <div className="table-responsive-wrapper">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>สินค้า</th>
                  <th>หมวดย่อย</th>
                  <th>หน่วย / แปลงหน่วย</th>
                  <th>แหล่งข้อมูล</th>
                  <th className="text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredCatalog.map((gp) => (
                  <tr key={gp.id}>
                    <td>
                      <strong className="block">{gp.productNameTh}</strong>
                      <span className="text-xs text-muted font-mono">
                        {gp.gtin ? gp.gtin : 'พร้อมผูกบาร์โค้ดจริงของร้าน'}
                      </span>
                    </td>
                    <td>{gp.subcategory || '-'}</td>
                    <td>
                      <span className="badge-tag tag-discrete">{gp.unit}</span>
                      {gp.packUnit && gp.conversionRate > 1 && (
                        <span className="text-xs text-muted ml-2">
                          1 {gp.packUnit} = {gp.conversionRate} {gp.unit}
                        </span>
                      )}
                    </td>
                    <td>
                      <span className="text-xs text-muted">{gp.dataSource}</span>
                    </td>
                    <td>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleAddGlobalToStore(gp)}
                        >
                          <Plus size={14} />
                          <span>เพิ่มเข้าร้าน</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="แจ้งข้อมูลไม่ถูกต้อง"
                          onClick={() => handleReportIssue(gp)}
                        >
                          <Flag size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Barcode Lookup Waterfall */}
      {activeTab === 'lookup' && (
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Search size={18} className="text-primary" />
            <span>ค้นหาบาร์โค้ดตามลำดับ (Store -&gt; Cache -&gt; Product Hub -&gt; Open Food Facts)</span>
          </h3>

          <form onSubmit={handleWaterfallLookup} className="flex gap-2 mb-4">
            <input
              type="text"
              className="form-control font-mono flex-1"
              placeholder="กรอกหรือยิงบาร์โค้ด EAN-13 / EAN-8 / UPC เช่น 8850999320004 หรือ 2000000000164"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={lookupLoading}>
              {lookupLoading ? 'กำลังค้นหา...' : 'ค้นหา'}
            </button>
          </form>

          {lookupResult && (
            <div className="lookup-result-box">
              <div className="flex items-center justify-between mb-2">
                <strong>ผลการตรวจสอบบาร์โค้ด ({lookupResult.validation?.type})</strong>
                <span className={`status-pill ${lookupResult.validation?.valid ? 'status-normal' : 'status-out'}`}>
                  {lookupResult.validation?.valid ? 'รูปแบบถูกต้อง' : lookupResult.validation?.error || 'ไม่ผ่าน Check Digit'}
                </span>
              </div>

              {lookupResult.found ? (
                <div className="lookup-found-card">
                  <div className="text-xs text-muted mb-1">แหล่งที่พบ: {lookupResult.sourceLabel}</div>
                  {lookupResult.product ? (
                    <div>
                      <strong className="text-base">{lookupResult.product.name}</strong>
                      <p className="text-sm text-muted">
                        ราคาขาย {Number(lookupResult.product.sellPrice).toFixed(2)} บาท / {lookupResult.product.unit} — คงเหลือ {lookupResult.product.stock} {lookupResult.product.baseUnit || lookupResult.product.unit}
                      </p>
                    </div>
                  ) : lookupResult.globalProduct ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <strong className="text-base">{lookupResult.globalProduct.productNameTh}</strong>
                        <p className="text-xs text-muted">
                          {lookupResult.globalProduct.brand ? `ยี่ห้อ: ${lookupResult.globalProduct.brand} | ` : ''}
                          {lookupResult.globalProduct.attribution || lookupResult.globalProduct.dataSource}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleAddGlobalToStore(lookupResult.globalProduct)}
                      >
                        <Plus size={14} />
                        <span>เพิ่มเข้าร้าน</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="inline-alert inline-alert-warning">
                  <AlertCircle size={18} />
                  <span>ยังไม่มีสินค้านี้ในฐานข้อมูล — คุณสามารถกรอกเพิ่มเข้าร้านเองและส่งเข้าคลังชุมชนได้</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Bulk Data Import Pipeline */}
      {activeTab === 'import' && (
        <div className="pos-card-box">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <h3 className="card-box-title mb-0">
              <Upload size={18} className="text-primary" />
              <span>นำเข้าสินค้าจำนวนมาก (CSV / Excel TSV / JSON)</span>
            </h3>
            {lastImportBatch && (
              <button
                type="button"
                className="btn btn-outline-danger btn-sm"
                onClick={() => {
                  undoLastImport();
                  showToast('ย้อนกลับการนำเข้าครั้งล่าสุดแล้ว');
                }}
              >
                <Undo2 size={14} />
                <span>ยกเลิกการนำเข้าล่าสุด ({lastImportBatch.count} รายการ)</span>
              </button>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">อัปโหลดไฟล์ .csv หรือ .json หรือวางตารางที่คัดลอกจาก Excel ด้านล่าง</label>
            <input type="file" accept=".csv,.tsv,.txt,.json" className="form-control mb-2" onChange={handleImportFile} />
            <textarea
              rows={5}
              className="form-control font-mono text-xs"
              placeholder={'ชื่อสินค้า,บาร์โค้ด,ราคาขาย,ราคาทุน,คงเหลือ,หน่วย\nน้ำดื่มตัวอย่าง,2000000099018,7,4.5,48,ขวด'}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
          </div>

          <div className="flex gap-2 mb-4">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => runParse(importText)}
              disabled={!importText.trim()}
            >
              <Layers size={16} />
              <span>ตรวจสอบและดูตัวอย่างก่อนบันทึก</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const sample = 'ชื่อสินค้า,บาร์โค้ด,ราคาขาย,ราคาทุน,คงเหลือ,หน่วย\nน้ำดื่มขวดเล็ก 600 มล.,2000000088012,7,4.5,60,ขวด\nขนมกรอบรสสาหร่าย,2000000088029,20,16,24,ซอง';
                setImportText(sample);
                runParse(sample);
              }}
            >
              ใส่ข้อมูลตัวอย่าง CSV
            </button>
          </div>

          {parsedImport?.error && (
            <div className="inline-alert inline-alert-danger mb-3">{parsedImport.error}</div>
          )}

          {parsedImport?.headers?.length > 0 && (
            <div className="mb-4">
              <h4 className="font-bold text-sm mb-2">จับคู่คอลัมน์ (Column Mapping)</h4>
              <div className="mapping-grid">
                {[
                  { key: 'name', label: 'ชื่อสินค้า *' },
                  { key: 'barcode', label: 'บาร์โค้ด' },
                  { key: 'sellPrice', label: 'ราคาขาย *' },
                  { key: 'costPrice', label: 'ราคาทุน' },
                  { key: 'stock', label: 'สต็อกตั้งต้น' },
                  { key: 'unit', label: 'หน่วย' },
                ].map((f) => (
                  <div key={f.key} className="form-group mb-0">
                    <label className="form-label text-xs">{f.label}</label>
                    <select
                      className="form-control form-control-sm"
                      value={colMapping[f.key] || ''}
                      onChange={(e) => handleMappingChange(f.key, e.target.value)}
                    >
                      <option value="">-- ไม่เลือก --</option>
                      {parsedImport.headers.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {validationResult && (
            <div>
              <div className="flex flex-wrap gap-2 mb-3">
                <span className="status-pill status-normal">พร้อมนำเข้า: {validationResult.validRows.length} รายการ</span>
                <span className="status-pill status-low">พบซ้ำ (ข้าม): {validationResult.duplicateRows.length} รายการ</span>
                <span className="status-pill status-out">ข้อมูลไม่ถูกต้อง: {validationResult.errorRows.length} รายการ</span>
              </div>

              {validationResult.errorRows.length > 0 && (
                <div className="inline-alert inline-alert-danger mb-3">
                  <div>
                    <strong>รายการที่ผิดพลาด:</strong>
                    {validationResult.errorRows.slice(0, 5).map((er, i) => (
                      <div key={i} className="text-xs">แถว {er.rowNum}: {er.name || '-'} — {er.reason}</div>
                    ))}
                  </div>
                </div>
              )}

              {validationResult.duplicateRows.length > 0 && (
                <div className="inline-alert inline-alert-warning mb-3">
                  <div>
                    <strong>รายการซ้ำที่จะไม่นำเข้าซ้ำ:</strong>
                    {validationResult.duplicateRows.slice(0, 5).map((dr, i) => (
                      <div key={i} className="text-xs">แถว {dr.rowNum}: {dr.name} ({dr.barcode || '-'}) — {dr.reason}</div>
                    ))}
                  </div>
                </div>
              )}

              {validationResult.validRows.length > 0 && (
                <button type="button" className="btn btn-primary btn-large" onClick={handleCommitImport}>
                  <CheckCircle2 size={18} />
                  <span>ยืนยันนำเข้า {validationResult.validRows.length} รายการเข้าร้าน</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Community Product Database */}
      {activeTab === 'community' && (
        <div className="dashboard-sections-grid">
          <div className="pos-card-box">
            <h3 className="card-box-title">
              <Share2 size={18} className="text-primary" />
              <span>ช่วยเพิ่มสินค้านี้ให้ร้านอื่นค้นหาได้ด้วยไหม?</span>
            </h3>
            <p className="text-xs text-muted mb-3">
              ข้อมูลที่จะแบ่งปันมีเฉพาะชื่อสินค้า ยี่ห้อ ขนาด หน่วย หมวดหมู่ และบาร์โค้ดสากล ไม่รวมราคาทุน ราคาขาย หรือสต็อกของร้านคุณ
            </p>
            <form onSubmit={handleSubmitCommunity}>
              <div className="form-group">
                <label className="form-label">ชื่อสินค้าภาษาไทย *</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="เช่น น้ำดื่ม 600 มล. แบรนด์..."
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  required
                />
              </div>
              <div className="form-row">
                <div className="form-group flex-1">
                  <label className="form-label">รหัสบาร์โค้ดสากล (GTIN / EAN-13)</label>
                  <input
                    type="text"
                    className="form-control font-mono"
                    placeholder="885..."
                    value={subGtin}
                    onChange={(e) => setSubGtin(e.target.value)}
                  />
                  {subGtin && !inspectBarcode(subGtin).valid && (
                    <span className="text-xs text-danger mt-1">{inspectBarcode(subGtin).error}</span>
                  )}
                </div>
                <div className="form-group flex-1">
                  <label className="form-label">ยี่ห้อ</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="เช่น ชื่อแบรนด์"
                    value={subBrand}
                    onChange={(e) => setSubBrand(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group flex-1">
                  <label className="form-label">ขนาด / รสชาติ</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="เช่น 600 มล. รสจืด"
                    value={subVariant}
                    onChange={(e) => setSubVariant(e.target.value)}
                  />
                </div>
                <div className="form-group" style={{ width: '110px' }}>
                  <label className="form-label">หน่วย</label>
                  <input
                    type="text"
                    className="form-control"
                    value={subUnit}
                    onChange={(e) => setSubUnit(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">หมวดหมู่</label>
                <select className="form-control" value={subCategory} onChange={(e) => setSubCategory(e.target.value)}>
                  {GLOBAL_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.nameTh}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs mb-3 cursor-pointer">
                <input type="checkbox" checked={subConsent} onChange={(e) => setSubConsent(e.target.checked)} />
                <span>ฉันยินยอมแบ่งปันข้อมูลสินค้าทั่วไปนี้ให้ร้านค้าอื่นค้นหาได้ (ไม่รวมราคาและสต็อกร้าน)</span>
              </label>
              <button type="submit" className="btn btn-primary w-full">
                ส่งข้อมูลเข้าคิวตรวจสอบ
              </button>
            </form>
          </div>

          <div className="pos-card-box">
            <h3 className="card-box-title">
              <ShieldCheck size={18} className="text-success" />
              <span>คิวตรวจสอบข้อมูลสินค้าชุมชน ({submissions.length})</span>
            </h3>
            {submissions.length === 0 ? (
              <p className="text-sm text-muted py-6 text-center">ยังไม่มีรายการส่งเข้าตรวจสอบ</p>
            ) : (
              <div className="flex flex-col gap-2">
                {submissions.map((s) => (
                  <div key={s.id} className="community-sub-row">
                    <div>
                      <strong className="block">{s.productNameTh}</strong>
                      <span className="text-xs text-muted font-mono">
                        {s.gtin || 'ไม่มี GTIN'} | {s.brand || '-'} | สถานะ: {s.status}
                      </span>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        onClick={() => handleModerate(s.id, 'verified')}
                      >
                        อนุมัติ
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleModerate(s.id, 'needs_review')}
                      >
                        รอตรวจ
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm"
                        onClick={() => handleModerate(s.id, 'rejected')}
                      >
                        ปฏิเสธ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
