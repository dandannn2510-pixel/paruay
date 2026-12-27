import React, { useState } from 'react';
import { Shield, Database, Users, Store, Activity, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getProductHubStats } from '../services/productHub';
import { PAYMENT_GATEWAY_STATUS } from '../utils/plans';

export function SuperAdminView() {
  const { currentUser, plansCatalog, updatePlanConfig, getPlatformSummary, platformAuditLogs } = useAuth();
  const [notice, setNotice] = useState('');

  if (!currentUser?.isPlatformAdmin) {
    return (
      <div className="page-shell">
        <div className="inline-alert inline-alert-danger">
          <AlertCircle size={18} />
          <span>พื้นที่นี้จำกัดเฉพาะผู้ดูแลแพลตฟอร์ม (Platform Admin) เท่านั้น</span>
        </div>
      </div>
    );
  }

  const summary = getPlatformSummary();
  const hubStats = getProductHubStats();

  return (
    <div className="page-shell">
      <div className="section-header">
        <div>
          <h2>พื้นที่ผู้ดูแลแพลตฟอร์ม (Super Admin)</h2>
          <p className="section-subtitle">
            จัดการแพ็กเกจ ตรวจสอบคลังสินค้ากลาง และบันทึกประวัติระบบภายใต้หลัก Least Privilege
          </p>
        </div>
        <span className="status-pill status-normal">
          <Shield size={14} /> แยกออกจากข้อมูลการค้าส่วนตัวของร้าน
        </span>
      </div>

      {notice && (
        <div className="inline-alert inline-alert-success mb-4">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      <div className="inline-alert inline-alert-info mb-4">
        <AlertCircle size={18} />
        <span>
          หลัก Least Privilege: หน้านี้แสดงเฉพาะจำนวนรวมและสถานะระบบ ไม่เปิดดูราคาทุน ยอดขาย หรือข้อมูลลูกค้ารายร้าน และสถานะ Payment Gateway ปัจจุบัน: {PAYMENT_GATEWAY_STATUS.messageTh}
        </span>
      </div>

      {/* Platform KPI Grid */}
      <div className="metrics-grid mb-6">
        <div className="metric-card">
          <div className="metric-icon-wrap"><Store size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">ร้านค้าที่ลงทะเบียน</span>
            <h3 className="metric-number tabular-nums">{summary.totalStores}</h3>
            <span className="metric-meta">Free {summary.freeCount} / Pro {summary.proCount} / Biz {summary.bizCount}</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><Users size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">บัญชีผู้ใช้ทั้งหมด</span>
            <h3 className="metric-number tabular-nums">{summary.totalUsers}</h3>
            <span className="metric-meta">รายได้จริง (MRR): {summary.actualMrrBaht} บาท</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><Database size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">สินค้าในคลังกลาง</span>
            <h3 className="metric-number tabular-nums">{hubStats.verifiedGlobalCount}</h3>
            <span className="metric-meta">รอตรวจ {hubStats.pendingSubmissions} | แจ้งผิด {hubStats.openReports}</span>
          </div>
        </div>
        <div className="metric-card">
          <div className="metric-icon-wrap"><Activity size={20} /></div>
          <div className="metric-info">
            <span className="metric-label">การค้นหาบาร์โค้ด</span>
            <h3 className="metric-number tabular-nums">{hubStats.barcodeHits} / {hubStats.barcodeMisses}</h3>
            <span className="metric-meta">พบ / ไม่พบในฐานข้อมูล</span>
          </div>
        </div>
      </div>

      {/* Plan Pricing & Feature Flag Manager */}
      <div className="pos-card-box mb-6">
        <h3 className="card-box-title">จัดการแพ็กเกจและราคาเริ่มต้น (Feature Flags)</h3>
        <div className="table-responsive-wrapper">
          <table className="pos-table text-sm">
            <thead>
              <tr>
                <th>แพ็กเกจ</th>
                <th>ราคา/เดือน (บาท)</th>
                <th>สาขาสูงสุด</th>
                <th>พนักงานสูงสุด</th>
                <th>ปรับราคา</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(plansCatalog).map((plan) => (
                <tr key={plan.code}>
                  <td><strong>{plan.nameTh} ({plan.code.toUpperCase()})</strong></td>
                  <td className="tabular-nums font-bold">{plan.priceMonthlyBaht}</td>
                  <td className="tabular-nums">{plan.maxBranches}</td>
                  <td className="tabular-nums">{plan.maxStaff}</td>
                  <td>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          const val = window.prompt(`กำหนดราคาใหม่สำหรับ ${plan.nameTh} (บาท/เดือน):`, String(plan.priceMonthlyBaht));
                          if (val !== null && Number.isFinite(Number(val)) && Number(val) >= 0) {
                            updatePlanConfig(plan.code, { priceMonthlyBaht: Number(val) });
                            setNotice(`อัปเดตราคาแพ็กเกจ ${plan.nameTh} เป็น ${val} บาท/เดือนแล้ว`);
                          }
                        }}
                      >
                        แก้ราคา
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Platform Audit Logs */}
      <div className="pos-card-box">
        <h3 className="card-box-title">บันทึกเหตุการณ์ระบบ (Audit Log — ล่าสุด {platformAuditLogs.length} รายการ)</h3>
        {platformAuditLogs.length === 0 ? (
          <p className="text-sm text-muted py-4 text-center">ยังไม่มีบันทึกเหตุการณ์</p>
        ) : (
          <div className="table-responsive-wrapper">
            <table className="pos-table text-xs">
              <thead>
                <tr>
                  <th>เวลา</th>
                  <th>เหตุการณ์</th>
                  <th>ประเภท</th>
                  <th>ผู้ดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {platformAuditLogs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="font-mono">{new Date(log.createdAt).toLocaleString('th-TH')}</td>
                    <td><strong>{log.action}</strong></td>
                    <td>{log.entityType}</td>
                    <td>{log.actorEmail || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
