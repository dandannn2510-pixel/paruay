/**
 * plans.js
 * Public Beta Mode configuration for PARUAY POS.
 *
 * Right now, all paid tiers are hidden and ALL features are unlocked FREE
 * during Public Beta so shopkeepers can test everything and send feedback.
 */

export const PUBLIC_BETA_MODE = true;
export const BETA_BADGE_LABEL = 'เวอร์ชันทดลองใช้ฟรี';
export const BETA_NOTICE_TH =
  'ตอนนี้พารวยเปิดให้ทดลองใช้ฟรีครบทุกฟังก์ชัน ยังไม่เก็บค่าใช้จ่าย หากเจอปัญหา ใช้งานติดขัด หรืออยากให้เพิ่มอะไร กดปุ่ม "แจ้งปัญหา" มุมขวาล่างได้เลยครับ';

export const PLAN_CODES = {
  FREE: 'free',
  PRO: 'pro',
  BUSINESS: 'business',
};

const ALL_BETA_FEATURES = {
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
};

export const DEFAULT_PLANS = {
  free: {
    code: 'free',
    nameTh: 'ทดลองใช้ฟรี',
    badge: 'เปิดให้ใช้ทุกฟังก์ชัน',
    priceMonthlyBaht: 0,
    maxStores: 5,
    maxBranches: 5,
    maxStaff: 25,
    description: 'เปิดให้ร้านค้าใช้งานครบทุกฟีเจอร์ฟรีในช่วงทดลองใช้งาน เพื่อช่วยกันทดสอบและปรับปรุงระบบ',
    highlights: [
      'หน้าขายสินค้า POS สแกนบาร์โค้ดด้วยมือถือ และต่อปืนสแกนไร้สาย',
      'ขายสินค้าชั่งน้ำหนักและขายตามงบที่ลูกค้าบอก',
      'จัดการสต็อก แปลงหน่วยแพ็ก-ชิ้น และโหมดคิดเงินอย่างเดียว',
      'ระบบลงเชื่อลูกค้าประจำ รายงานยอดขาย กำไร และปิดกะ',
      'เพิ่มพนักงานหลายคน แยกสิทธิ์ และหน้าร้านออนไลน์รับออเดอร์ล่วงหน้า',
      'ส่งออกข้อมูลร้านของคุณเป็น CSV / JSON ได้ตลอดเวลา',
    ],
    features: PUBLIC_BETA_MODE
      ? ALL_BETA_FEATURES
      : {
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
    badge: 'เร็วๆ นี้',
    priceMonthlyBaht: 0,
    maxStores: 5,
    maxBranches: 5,
    maxStaff: 25,
    description: 'ยังไม่มีการเก็บเงินในช่วงทดลองใช้งาน',
    highlights: [
      'ครบทุกฟังก์ชันที่เปิดให้ใช้งานฟรีตอนนี้',
    ],
    features: ALL_BETA_FEATURES,
  },
  business: {
    code: 'business',
    nameTh: 'ธุรกิจ',
    badge: 'เร็วๆ นี้',
    priceMonthlyBaht: 0,
    maxStores: 5,
    maxBranches: 5,
    maxStaff: 25,
    description: 'ยังไม่มีการเก็บเงินในช่วงทดลองใช้งาน',
    highlights: [
      'ครบทุกฟังก์ชันที่เปิดให้ใช้งานฟรีตอนนี้',
    ],
    features: ALL_BETA_FEATURES,
  },
};

export const PAYMENT_GATEWAY_STATUS = {
  connected: false,
  messageTh: BETA_NOTICE_TH,
};

/**
 * Evaluate active effective plan.
 * During PUBLIC_BETA_MODE, everyone enjoys full features free.
 * When a paid plan expires (after beta), NEVER delete store data — gracefully downgrade to FREE.
 */
export function resolveEffectivePlan(subscription, plansCatalog = DEFAULT_PLANS, now = new Date()) {
  if (PUBLIC_BETA_MODE) {
    return {
      plan: {
        ...(plansCatalog.free || DEFAULT_PLANS.free),
        nameTh: 'ทดลองใช้ฟรี (เปิดครบทุกฟังก์ชัน)',
        maxBranches: 5,
        maxStaff: 25,
        features: ALL_BETA_FEATURES,
      },
      isExpired: false,
      isTrial: false,
      isBeta: true,
      effectiveCode: 'free',
    };
  }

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
