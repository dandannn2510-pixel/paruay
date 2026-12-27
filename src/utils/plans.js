/**
 * plans.js
 * Freemium SaaS Subscription Plans & Feature Flags for PARUAY POS.
 * Note: Payment Gateway is NOT yet connected; live payment collection is disabled honestly.
 */

export const PLAN_CODES = {
  FREE: 'free',
  PRO: 'pro',
  BUSINESS: 'business',
};

export const DEFAULT_PLANS = {
  free: {
    code: 'free',
    nameTh: 'ฟรี',
    badge: 'เริ่มต้น',
    priceMonthlyBaht: 0,
    maxStores: 1,
    maxBranches: 1,
    maxStaff: 1,
    description: 'เหมาะกับร้านค้าที่เพิ่งเริ่มจดยอดและคุมสต็อก',
    highlights: [
      '1 ร้านค้า / 1 สาขา',
      'หน้าขายสินค้า POS และสแกนบาร์โค้ด',
      'ขายสินค้าชั่งน้ำหนักและแบ่งขาย',
      'จัดการสินค้าและสต็อกพื้นฐาน',
      'รายงานยอดขายพื้นฐานและปิดกะ',
      'ส่งออกข้อมูลของร้านได้ตลอดเวลา',
    ],
    features: {
      pos: true,
      barcode: true,
      basicStock: true,
      basicReports: true,
      exportData: true,
      advancedReports: false,
      multiStaff: false,
      onlineStore: false,
      loyalty: false,
      smartAssistant: false,
      smartReorder: false,
      promotions: false,
      multiBranch: false,
      branchTransfer: false,
    },
  },
  pro: {
    code: 'pro',
    nameTh: 'โปร',
    badge: 'แนะนำ',
    priceMonthlyBaht: 149,
    maxStores: 1,
    maxBranches: 1,
    maxStaff: 5,
    description: 'เหมาะกับร้านที่อยากรู้กำไรละเอียด มีพนักงาน และรับออเดอร์ออนไลน์',
    highlights: [
      'ครบทุกฟังก์ชันในแพ็กเกจฟรี',
      'รายงานกำไรขั้นต้น ต้นทุน และค่าใช้จ่ายเชิงลึก',
      'เพิ่มพนักงานหลายคนพร้อมแยกสิทธิ์',
      'หน้าร้านออนไลน์รับสั่งล่วงหน้า',
      'ระบบสมาชิก สะสมแต้ม และโปรโมชั่น',
      'ผู้ช่วยพารวยสรุปยอดและช่วยแนะนำของที่ควรสั่งเพิ่ม',
    ],
    features: {
      pos: true,
      barcode: true,
      basicStock: true,
      basicReports: true,
      exportData: true,
      advancedReports: true,
      multiStaff: true,
      onlineStore: true,
      loyalty: true,
      smartAssistant: true,
      smartReorder: true,
      promotions: true,
      multiBranch: false,
      branchTransfer: false,
    },
  },
  business: {
    code: 'business',
    nameTh: 'ธุรกิจ',
    badge: 'หลายสาขา',
    priceMonthlyBaht: 299,
    maxStores: 5,
    maxBranches: 5,
    maxStaff: 25,
    description: 'เหมาะกับร้านที่มีหลายสาขา ต้องการเทียบยอดและโอนสต็อกข้ามสาขา',
    highlights: [
      'ครบทุกฟังก์ชันในแพ็กเกจโปร',
      'รองรับสูงสุด 5 สาขา',
      'เปรียบเทียบยอดขายและกำไรรายสาขา',
      'โอนสินค้าระหว่างสาขาพร้อมบันทึกประวัติ',
      'จัดการสิทธิ์พนักงานขั้นสูง',
      'รายงานรวมทุกสาขาและการดูแลเพิ่มเติม',
    ],
    features: {
      pos: true,
      barcode: true,
      basicStock: true,
      basicReports: true,
      exportData: true,
      advancedReports: true,
      multiStaff: true,
      onlineStore: true,
      loyalty: true,
      smartAssistant: true,
      smartReorder: true,
      promotions: true,
      multiBranch: true,
      branchTransfer: true,
    },
  },
};

export const PAYMENT_GATEWAY_STATUS = {
  connected: false,
  messageTh: 'ยังไม่เชื่อมต่อระบบชำระเงินออนไลน์อัตโนมัติ (ช่วงเริ่มต้นใช้งานสามารถเปิดทดลองใช้แพ็กเกจโปรได้ฟรีโดยไม่ตัดเงิน)',
};

/**
 * Evaluate active effective plan.
 * CRITICAL RULE: If a paid plan or trial expires, NEVER delete store data.
 * Gracefully downgrade to FREE permissions while keeping all store data & export accessible.
 */
export function resolveEffectivePlan(subscription, plansCatalog = DEFAULT_PLANS, now = new Date()) {
  if (!subscription) {
    return {
      plan: plansCatalog.free,
      isExpired: false,
      isTrial: false,
      effectiveCode: 'free',
    };
  }

  const targetPlan = plansCatalog[subscription.planCode] || plansCatalog.free;
  const nowMs = now.getTime();

  if (subscription.status === 'trialing' && subscription.trialEndsAt) {
    const endMs = new Date(subscription.trialEndsAt).getTime();
    if (endMs < nowMs) {
      return {
        plan: plansCatalog.free,
        originalPlan: targetPlan,
        isExpired: true,
        isTrial: false,
        effectiveCode: 'free',
        noticeTh: 'ช่วงทดลองใช้งานสิ้นสุดแล้ว ระบบปรับเป็นแพ็กเกจฟรีโดยข้อมูลร้านทั้งหมดยังอยู่ครบและส่งออกได้ตลอดเวลา',
      };
    }
    return {
      plan: targetPlan,
      isExpired: false,
      isTrial: true,
      effectiveCode: targetPlan.code,
    };
  }

  if (subscription.status === 'expired' || subscription.status === 'cancelled') {
    return {
      plan: plansCatalog.free,
      originalPlan: targetPlan,
      isExpired: true,
      isTrial: false,
      effectiveCode: 'free',
      noticeTh: 'แพ็กเกจหมดอายุแล้ว ข้อมูลสินค้าและประวัติการขายทั้งหมดยังปลอดภัยและส่งออกได้',
    };
  }

  if (subscription.currentPeriodEnd && targetPlan.code !== 'free') {
    const endMs = new Date(subscription.currentPeriodEnd).getTime();
    if (endMs < nowMs) {
      return {
        plan: plansCatalog.free,
        originalPlan: targetPlan,
        isExpired: true,
        isTrial: false,
        effectiveCode: 'free',
        noticeTh: 'แพ็กเกจหมดอายุแล้ว ระบบลดระดับสิทธิ์เป็นแพ็กเกจฟรีโดยไม่ลบข้อมูลใดๆ',
      };
    }
  }

  return {
    plan: targetPlan,
    isExpired: false,
    isTrial: false,
    effectiveCode: targetPlan.code,
  };
}

export function hasFeatureFlag(subscription, featureKey, plansCatalog = DEFAULT_PLANS) {
  const { plan } = resolveEffectivePlan(subscription, plansCatalog);
  return Boolean(plan?.features?.[featureKey]);
}
