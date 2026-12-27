import React, { useState, useMemo } from 'react';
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
  BarChart3,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { GLOBAL_CATEGORIES } from '../data/thaiProductCatalog';
import {
  getSeparatedProductHubDatasets,
  lookupBarcodeWaterfall,
  listCommunitySubmissions,
  submitCommunityProduct,
  reviewCommunitySubmission,
  reportProductIssue,
  parseDelimitedText,
  autoGuessColumnMapping,
  validateImportRows,
  getProductHubStats,
  SOURCE_LABELS_TH,
} from '../services/productHub';
import { generateInStoreBarcode, inspectBarcode } from '../utils/barcode';

const PAGE_SIZE = 40;

const VERIFICATION_BADGE_TH = {
  verified: { label: 'ตรวจจากฉลากแล้ว', cls: 'status-normal' },
  barcode_available: { label: 'มีบาร์โค้ดสากล (Open Data)', cls: 'status-normal' },
  local_product: { label: 'รหัสร้านค้า (20...)', cls: 'status-low' },
  starter_template: { label: 'ต้นแบบรอผูกบาร์โค้ด', cls: 'status-low' },
  pending: { label: 'รอตรวจสอบ', cls: 'status-low' },
  needs_review: { label: 'รอตรวจสอบ', cls: 'status-low' },
  rejected: { label: 'ไม่ผ่าน', cls: 'status-out' },
};

export function ProductHubView() {
  const { products, addProduct, bulkImportProducts, undoLastImport, lastImportBatch } = useStore();
  const { currentUser } = useAuth();

  const [activeTab, setActiveTab] = useState('catalog'); // 'catalog' | 'lookup' | 'import' | 'community' | 'quality'
  const [sourceFilter, setSourceFilter] = useState('external_open_data'); // 'external_open_data' | 'starter_template' | 'local_product' | 'community_verified' | 'all'
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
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
  const datasets = useMemo(() => getSeparatedProductHubDatasets(), [submissions]);

  const activeSourceList = useMemo(() => {
    if (sourceFilter === 'external_open_data') return datasets.externalOpenData;
    if (sourceFilter === 'starter_template') return datasets.starterTemplates;
    if (sourceFilter === 'local_product') return datasets.localTemplates;
    if (sourceFilter === 'community_verified') return datasets.verifiedCommunity;
    return [
      ...datasets.externalOpenData,
      ...datasets.verifiedCommunity,
      ...datasets.starterTemplates,
      ...datasets.localTemplates,
    ];
  }, [datasets, sourceFilter]);

  const filteredCatalog = useMemo(() => {
    const q = search.toLowerCase().trim();
    return activeSourceList.filter((gp) => {
      const matchQ =
        !q ||
        gp.productNameTh.toLowerCase().includes(q) ||
        (gp.productNameEn && gp.productNameEn.toLowerCase().includes(q)) ||
        (gp.brand && gp.brand.toLowerCase().includes(q)) ||
        (gp.subcategory && gp.subcategory.toLowerCase().includes(q)) ||
        (gp.gtin && gp.gtin.includes(q));
      const matchCat = categoryFilter === 'all' || gp.category === categoryFilter;
      return matchQ && matchCat;
    });
  }, [activeSourceList, search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredCatalog.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedCatalog = filteredCatalog.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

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
      image: gp.imageUrl || '',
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
    showToast('ส่งข้อมูลสินค้าเข้าคิวตรวจสอบแล้ว');
  };

  const handleModerate = (id, nextStatus) => {
    reviewCommunitySubmission(id, nextStatus, 'ตรวจสอบโดยผู้ดูแล', currentUser?.email || 'reviewer');
    setSubmissions(listCommunitySubmissions());
    showToast('อัปเดตสถานะแล้ว');
  };

  const handleReportIssue = (gp) => {
    reportProductIssue({
      globalProductId: gp.id,
      productName: gp.productNameTh,
      issueType: 'wrong_name',
      detail: 'ผู้ใช้แจ้งตรวจสอบข้อมูลสินค้า',
      reportedBy: currentUser?.email || 'user',
    });
    showToast(`แจ้งตรวจสอบข้อมูล "${gp.productNameTh}" แล้ว`);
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

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>คลังสินค้ากลางพารวย</h2>
          <p className="section-subtitle">
            ค้นหาสินค้าด้วยบาร์โค้ด นำเข้ารายการจาก Excel/CSV และเลือกเพิ่มสินค้าจากฐานข้อมูลเปิดของไทย
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="status-pill status-normal">
            บาร์โค้ดสากลพร้อมใช้: {stats.validGlobalGtinCount} รายการ
          </span>
          <span className="status-pill status-low">
            ชุดสินค้าเริ่มต้น: {stats.starterTemplateCount + stats.localBarcodeTemplateCount} รายการ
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
          ราคาทุน ราคาขาย สต็อก และยอดขายของร้านคุณไม่ถูกส่งออกไปยังฐานข้อมูลกลาง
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
          <span>คลังสินค้า ({stats.totalCatalogCount})</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'lookup' ? 'active' : ''}`}
          onClick={() => setActiveTab('lookup')}
        >
          <Search size={16} />
          <span>ค้นหาสินค้าด้วยบาร์โค้ด</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'import' ? 'active' : ''}`}
          onClick={() => setActiveTab('import')}
        >
          <FileSpreadsheet size={16} />
          <span>นำเข้า Excel / CSV / JSON</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'community' ? 'active' : ''}`}
          onClick={() => setActiveTab('community')}
        >
          <Share2 size={16} />
          <span>ส่งสินค้าเข้าคลังชุมชน ({submissions.length})</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'quality' ? 'active' : ''}`}
          onClick={() => setActiveTab('quality')}
        >
          <BarChart3 size={16} />
          <span>คุณภาพข้อมูล</span>
        </button>
      </div>

      {/* TAB 1: Separated Catalog Browser */}
      {activeTab === 'catalog' && (
        <div>
          {/* Separated Source Pills — honest separation of Open Data vs Templates vs Local */}
          <div className="hub-source-pills" role="tablist" aria-label="แยกแหล่งข้อมูลสินค้า">
            <button
              type="button"
              className={`hub-source-pill ${sourceFilter === 'external_open_data' ? 'active' : ''}`}
              onClick={() => { setSourceFilter('external_open_data'); setPage(1); }}
            >
              Open Food Facts ไทย ({datasets.externalOpenData.length})
            </button>
            <button
              type="button"
              className={`hub-source-pill ${sourceFilter === 'starter_template' ? 'active' : ''}`}
              onClick={() => { setSourceFilter('starter_template'); setPage(1); }}
            >
              ชุดสินค้าเริ่มต้น · รอผูกบาร์โค้ด ({datasets.starterTemplates.length})
            </button>
            <button
              type="button"
              className={`hub-source-pill ${sourceFilter === 'local_product' ? 'active' : ''}`}
              onClick={() => { setSourceFilter('local_product'); setPage(1); }}
            >
              รหัสบาร์โค้ดร้านค้า 20... ({datasets.localTemplates.length})
            </button>
            <button
              type="button"
              className={`hub-source-pill ${sourceFilter === 'community_verified' ? 'active' : ''}`}
              onClick={() => { setSourceFilter('community_verified'); setPage(1); }}
            >
              ชุมชนพารวยตรวจแล้ว ({datasets.verifiedCommunity.length})
            </button>
          </div>

          {sourceFilter === 'external_open_data' && (
            <div className="inline-alert inline-alert-info mb-3 text-xs">
              <span>
                <strong>แหล่งข้อมูลเปิดแยกส่วน:</strong> รายการในแท็บนี้นำเข้าจาก Open Food Facts (สัญญาอนุญาต ODbL 1.0 · รูปภาพ CC BY-SA 4.0)
                ผ่านการตรวจรูปแบบบาร์โค้ด GTIN จริงแล้วทั้งหมด {datasets.externalOpenData.length} รายการ
                (รหัสสินค้าไทย GS1 885 จำนวน {stats.gs1Thailand885Count} รายการ) — แยกขาดจากข้อมูลราคาและสต็อกส่วนตัวของร้านค้า
              </span>
            </div>
          )}

          {sourceFilter === 'starter_template' && (
            <div className="inline-alert inline-alert-warning mb-3 text-xs">
              <span>
                ชุดสินค้าเริ่มต้น {datasets.starterTemplates.length} รายการนี้เป็นแม่แบบชื่อสินค้าทั่วไป ยังไม่มีรหัสบาร์โค้ดแบรนด์จริง (ไม่ถูกนับรวมเป็นบาร์โค้ดผ่านการตรวจสอบ)
                คุณสามารถเพิ่มเข้าร้านแล้วค่อยยิงบาร์โค้ดจริงของสินค้ามาผูกภายหลังได้
              </span>
            </div>
          )}

          <div className="filter-controls-bar">
            <div className="search-input-wrapper flex-1">
              <Search size={18} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="ค้นหาชื่อสินค้า ยี่ห้อ หรือบาร์โค้ด เช่น 885..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <select
              className="form-control select-dropdown"
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
            >
              <option value="all">ทุกหมวดหมู่ ({activeSourceList.length})</option>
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
                  <th>ยี่ห้อ / ขนาด</th>
                  <th>หน่วย</th>
                  <th>แหล่งข้อมูลและสถานะ</th>
                  <th className="text-center">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {pagedCatalog.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-8 text-muted">
                      ไม่พบสินค้าที่ตรงกับคำค้นหา
                    </td>
                  </tr>
                ) : (
                  pagedCatalog.map((gp) => {
                    const badge = VERIFICATION_BADGE_TH[gp.verificationStatus] || VERIFICATION_BADGE_TH.starter_template;
                    return (
                      <tr key={gp.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            {gp.imageUrl ? (
                              <img
                                src={gp.imageUrl}
                                alt={gp.productNameTh}
                                className="hub-thumb"
                                loading="lazy"
                              />
                            ) : null}
                            <div>
                              <strong className="block">{gp.productNameTh}</strong>
                              <span className="text-xs text-muted font-mono">
                                {gp.gtin ? `${gp.gtin} (${gp.barcodeType})` : 'ยังไม่มีบาร์โค้ด (ต้นแบบ)'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="text-sm">{gp.brand || '-'}</div>
                          <div className="text-xs text-muted">{gp.variant || gp.subcategory || ''}</div>
                        </td>
                        <td>
                          <span className="badge-tag tag-discrete">{gp.unit}</span>
                          {gp.packUnit && gp.conversionRate > 1 && (
                            <span className="text-xs text-muted ml-2">
                              1 {gp.packUnit} = {gp.conversionRate} {gp.unit}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="text-xs font-medium">{SOURCE_LABELS_TH[gp.dataSource] || gp.dataSource}</div>
                          <span className={`status-pill ${badge.cls} mt-1`}>{badge.label}</span>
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
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-3">
              <span className="text-xs text-muted">
                แสดง {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredCatalog.length)} จาก {filteredCatalog.length} รายการ
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                  <span>ก่อนหน้า</span>
                </button>
                <span className="text-xs font-medium">
                  หน้า {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <span>ถัดไป</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Barcode Lookup */}
      {activeTab === 'lookup' && (
        <div className="pos-card-box">
          <h3 className="card-box-title">
            <Search size={18} className="text-primary" />
            <span>ค้นหาสินค้าด้วยบาร์โค้ด</span>
          </h3>
          <p className="text-xs text-muted mb-3">
            ระบบค้นหาเรียงจาก: สินค้าในร้าน → แคชในเครื่อง → คลังสินค้าพารวยและชุดข้อมูล Open Food Facts ไทย → ค้นหาออนไลน์จาก Open Food Facts API
          </p>

          <form onSubmit={handleWaterfallLookup} className="flex gap-2 mb-4">
            <input
              type="text"
              className="form-control font-mono flex-1"
              placeholder="กรอกหรือยิงบาร์โค้ด เช่น 8851613101378 หรือ 2000000000164"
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
                <strong>ผลการตรวจบาร์โค้ด ({lookupResult.validation?.type})</strong>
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
                      <div className="flex items-center gap-3">
                        {lookupResult.globalProduct.imageUrl && (
                          <img src={lookupResult.globalProduct.imageUrl} alt={lookupResult.globalProduct.productNameTh} className="hub-thumb" />
                        )}
                        <div>
                          <strong className="text-base">{lookupResult.globalProduct.productNameTh}</strong>
                          <p className="text-xs text-muted">
                            {lookupResult.globalProduct.brand ? `ยี่ห้อ: ${lookupResult.globalProduct.brand} · ` : ''}
                            {lookupResult.globalProduct.attribution || SOURCE_LABELS_TH[lookupResult.globalProduct.dataSource] || lookupResult.globalProduct.dataSource}
                          </p>
                        </div>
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
                  <span>ยังไม่มีสินค้านี้ในคลังกลาง — เพิ่มเข้าร้านด้วยตัวเองและส่งเข้าคลังชุมชนได้เลย</span>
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
              <span>นำเข้าสินค้าจำนวนมาก (Excel TSV / CSV / JSON)</span>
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
            <label className="form-label">อัปโหลดไฟล์ .csv / .json หรือคัดลอกตารางจาก Excel มาวางด้านล่าง</label>
            <input type="file" accept=".csv,.tsv,.txt,.json" className="form-control mb-2" onChange={handleImportFile} />
            <textarea
              rows={5}
              className="form-control font-mono text-xs"
              placeholder={'ชื่อสินค้า,บาร์โค้ด,ราคาขาย,ราคาทุน,คงเหลือ,หน่วย\nน้ำดื่มขวดเล็ก 600 มล.,2000000099018,7,4.5,48,ขวด'}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
          </div>

          <div className="flex gap-2 mb-4 flex-wrap">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => runParse(importText)}
              disabled={!importText.trim()}
            >
              <Layers size={16} />
              <span>ตรวจข้อมูลก่อนบันทึก</span>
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
              ใส่ตัวอย่างตาราง CSV
            </button>
          </div>

          {parsedImport?.error && (
            <div className="inline-alert inline-alert-danger mb-3">{parsedImport.error}</div>
          )}

          {parsedImport?.headers?.length > 0 && (
            <div className="mb-4">
              <h4 className="font-bold text-sm mb-2">จับคู่คอลัมน์</h4>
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
                <span className="status-pill status-out">ข้อมูลไม่ครบ: {validationResult.errorRows.length} รายการ</span>
              </div>

              {validationResult.errorRows.length > 0 && (
                <div className="inline-alert inline-alert-danger mb-3">
                  <div>
                    <strong>รายการที่ต้องแก้ไข:</strong>
                    {validationResult.errorRows.slice(0, 5).map((er, i) => (
                      <div key={i} className="text-xs">แถว {er.rowNum}: {er.name || '-'} — {er.reason}</div>
                    ))}
                  </div>
                </div>
              )}

              {validationResult.duplicateRows.length > 0 && (
                <div className="inline-alert inline-alert-warning mb-3">
                  <div>
                    <strong>รายการซ้ำ (ข้ามอัตโนมัติ):</strong>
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
                  placeholder="เช่น น้ำดื่ม 600 มล. ตรา..."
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
                    placeholder="ระบุชื่อแบรนด์"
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
                        {s.gtin || 'ไม่มี GTIN'} · {s.brand || '-'} · {VERIFICATION_BADGE_TH[s.status]?.label || s.status}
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

      {/* TAB 5: Data Quality Dashboard (Transparent & Honest Metrics) */}
      {activeTab === 'quality' && (
        <div>
          <div className="hub-dq-grid">
            <div className="hub-dq-card">
              <span className="hub-dq-label">สินค้าในคลังทั้งหมด</span>
              <span className="hub-dq-value">{stats.totalCatalogCount}</span>
              <span className="hub-dq-sub">รวมทุกแหล่งข้อมูล (แยกประเภทชัดเจน)</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">มีบาร์โค้ดสากลถูกต้อง (GTIN)</span>
              <span className="hub-dq-value text-success">{stats.validGlobalGtinCount}</span>
              <span className="hub-dq-sub">รหัสไทย GS1 885 จำนวน {stats.gs1Thailand885Count} รายการ</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">ตรวจเทียบฉลากจริงแล้ว</span>
              <span className="hub-dq-value">{stats.verifiedGlobalCount}</span>
              <span className="hub-dq-sub">ไม่นับรวมแม่แบบต้นแบบหรือข้อมูลดิบที่ยังไม่ตรวจฉลาก</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">อัตราค้นหาบาร์โค้ดเจอ</span>
              <span className="hub-dq-value">{stats.hitRatePct === null ? 'ยังไม่มีข้อมูล' : `${stats.hitRatePct}%`}</span>
              <span className="hub-dq-sub">เจอ {stats.barcodeHits} · ไม่เจอ {stats.barcodeMisses} ครั้ง</span>
            </div>
          </div>

          <div className="hub-dq-grid">
            <div className="hub-dq-card">
              <span className="hub-dq-label">Open Food Facts ไทย (ODbL 1.0)</span>
              <span className="hub-dq-value">{stats.openFoodFactsCount}</span>
              <span className="hub-dq-sub">มีรูป CC BY-SA 4.0: {stats.withImageCount} รายการ</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">ชุดสินค้าเริ่มต้น (รอผูกบาร์โค้ด)</span>
              <span className="hub-dq-value">{stats.starterTemplateCount}</span>
              <span className="hub-dq-sub">รหัสบาร์โค้ดร้าน 20...: {stats.localBarcodeTemplateCount} รายการ</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">มีชื่อภาษาไทย</span>
              <span className="hub-dq-value">{stats.withThaiNameCount}</span>
              <span className="hub-dq-sub">จากทั้งหมด {stats.totalCatalogCount} รายการ</span>
            </div>
            <div className="hub-dq-card">
              <span className="hub-dq-label">รอตรวจสอบ / แจ้งแก้ไข</span>
              <span className="hub-dq-value">{stats.pendingSubmissions} / {stats.openReports}</span>
              <span className="hub-dq-sub">ส่งเข้าชุมชนรอตรวจ · รายงานข้อมูลผิด</span>
            </div>
          </div>

          <div className="pos-card-box">
            <h3 className="card-box-title">
              <AlertCircle size={18} className="text-warning" />
              <span>บาร์โค้ดที่ร้านค้าค้นหาแล้วไม่พบล่าสุด ({stats.recentMisses.length})</span>
            </h3>
            {stats.recentMisses.length === 0 ? (
              <p className="text-sm text-muted">ยังไม่มีประวัติบาร์โค้ดที่ค้นหาไม่พบในเครื่องนี้</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stats.recentMisses.map((m) => (
                  <button
                    key={m.barcode}
                    type="button"
                    className="hub-miss-chip"
                    onClick={() => {
                      setSubGtin(m.barcode);
                      setActiveTab('community');
                    }}
                    title="คลิกเพื่อเพิ่มข้อมูลสินค้านี้เข้าคลังชุมชน"
                  >
                    <span>{m.barcode}</span>
                    <Plus size={12} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
