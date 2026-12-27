/**
 * qaAccounts.js
 * Deterministic QA Test Accounts & Multi-Tenant Stores for full-system verification.
 * Covers:
 *   - Platform Admin + Store A Owner (ร้านชำสุขใจ)
 *   - Store A Manager (ผู้จัดการร้าน)
 *   - Store A Cashier (พนักงานขาย)
 *   - Store A Stock Staff (พนักงานสต็อก)
 *   - Store B Owner (มินิมาร์ทบ้านสวน — Multi-Tenant Isolation test)
 *   - Store C Owner (ร้านทดสอบแพ็กเกจหมดอายุ — Expiry Data Preservation test)
 *
 * All passwords are hashed with SHA-256 at seed time; NEVER stored in plain text.
 */

import { hashSecret } from '../utils/crypto.js';
import { ROLES } from '../utils/rbac.js';

export const QA_TEST_PASSWORD = 'Paruay@2026';

export const QA_ACCOUNTS_DIRECTORY = [
  {
    id: 'qa_owner_a',
    email: 'owner.a@paruay.test',
    fullName: 'คุณสมชาย (เจ้าของร้าน A + Admin)',
    roleLabel: 'เจ้าของร้าน A + ผู้ดูแลแพลตฟอร์ม',
    storeLabel: 'ร้านชำสุขใจ (Store A)',
    role: ROLES.STORE_OWNER,
    isPlatformAdmin: true,
    storeId: 'store_qa_a',
  },
  {
    id: 'qa_manager_a',
    email: 'manager.a@paruay.test',
    fullName: 'คุณวิไล (ผู้จัดการร้าน A)',
    roleLabel: 'ผู้จัดการร้าน (Manager)',
    storeLabel: 'ร้านชำสุขใจ (Store A)',
    role: ROLES.STORE_MANAGER,
    isPlatformAdmin: false,
    storeId: 'store_qa_a',
  },
  {
    id: 'qa_cashier_a',
    email: 'cashier.a@paruay.test',
    fullName: 'น้องนิด (พนักงานขายร้าน A)',
    roleLabel: 'พนักงานขาย (Cashier)',
    storeLabel: 'ร้านชำสุขใจ (Store A)',
    role: ROLES.CASHIER,
    isPlatformAdmin: false,
    storeId: 'store_qa_a',
  },
  {
    id: 'qa_stock_a',
    email: 'stock.a@paruay.test',
    fullName: 'คุณต้น (พนักงานสต็อกร้าน A)',
    roleLabel: 'พนักงานสต็อก (Stock Staff)',
    storeLabel: 'ร้านชำสุขใจ (Store A)',
    role: ROLES.STOCK_STAFF,
    isPlatformAdmin: false,
    storeId: 'store_qa_a',
  },
  {
    id: 'qa_owner_b',
    email: 'owner.b@paruay.test',
    fullName: 'คุณมาลี (เจ้าของร้าน B)',
    roleLabel: 'เจ้าของร้าน B (ทดสอบแยกข้อมูล)',
    storeLabel: 'มินิมาร์ทบ้านสวน (Store B)',
    role: ROLES.STORE_OWNER,
    isPlatformAdmin: false,
    storeId: 'store_qa_b',
  },
  {
    id: 'qa_owner_c',
    email: 'expired.c@paruay.test',
    fullName: 'คุณประเสริฐ (ทดสอบแพ็กเกจหมดอายุ)',
    roleLabel: 'เจ้าของร้าน C (Pro หมดอายุ)',
    storeLabel: 'ร้านทดสอบแพ็กเกจ (Store C)',
    role: ROLES.STORE_OWNER,
    isPlatformAdmin: false,
    storeId: 'store_qa_c',
  },
];

export async function buildQaSeedRecords() {
  const now = new Date().toISOString();
  const futureTrial = new Date(Date.now() + 14 * 86400000).toISOString();
  const expiredTrial = new Date(Date.now() - 5 * 86400000).toISOString();

  const users = [];
  for (const acc of QA_ACCOUNTS_DIRECTORY) {
    const passwordHash = await hashSecret(QA_TEST_PASSWORD, `pw_${acc.email}`);
    users.push({
      id: acc.id,
      email: acc.email,
      fullName: acc.fullName,
      passwordHash,
      authProvider: 'local',
      emailVerified: true,
      isPlatformAdmin: acc.isPlatformAdmin,
      devices: [{ id: 'dev_qa', label: 'QA Browser Session', lastActiveAt: now, current: true }],
      createdAt: now,
    });
  }

  const stores = [
    {
      id: 'store_qa_a',
      ownerId: 'qa_owner_a',
      name: 'ร้านชำสุขใจ (Store A)',
      slug: 'sukjai-store-a',
      storeType: 'grocery',
      setupMethod: 'starter_pack',
      tagline: 'ของสด ของชำ ครบทุกวัน',
      phone: '081-111-1111',
      lineId: '@sukjai-qa',
      openHours: '06:00 - 21:00',
      onlineStoreEnabled: true,
      isDemo: false,
      members: [
        { userId: 'qa_owner_a', email: 'owner.a@paruay.test', fullName: 'คุณสมชาย (เจ้าของร้าน A + Admin)', role: ROLES.STORE_OWNER, active: true },
        { userId: 'qa_manager_a', email: 'manager.a@paruay.test', fullName: 'คุณวิไล (ผู้จัดการร้าน A)', role: ROLES.STORE_MANAGER, active: true },
        { userId: 'qa_cashier_a', email: 'cashier.a@paruay.test', fullName: 'น้องนิด (พนักงานขายร้าน A)', role: ROLES.CASHIER, active: true },
        { userId: 'qa_stock_a', email: 'stock.a@paruay.test', fullName: 'คุณต้น (พนักงานสต็อกร้าน A)', role: ROLES.STOCK_STAFF, active: true },
      ],
      branches: [
        { id: 'br_a_1', name: 'สาขาหลัก (ตลาดเช้า)', code: 'MAIN', isPrimary: true, active: true },
        { id: 'br_a_2', name: 'สาขา 2 (หน้าโรงเรียน)', code: 'BR02', isPrimary: false, active: true },
      ],
      subscription: { planCode: 'business', status: 'trialing', trialEndsAt: futureTrial, updatedAt: now },
      createdAt: now,
    },
    {
      id: 'store_qa_b',
      ownerId: 'qa_owner_b',
      name: 'มินิมาร์ทบ้านสวน (Store B)',
      slug: 'bansuan-store-b',
      storeType: 'minimart',
      setupMethod: 'empty',
      tagline: 'ร้านทดสอบแยกข้อมูล (Store B)',
      phone: '082-222-2222',
      lineId: '@bansuan-qa',
      openHours: '07:00 - 22:00',
      onlineStoreEnabled: false,
      isDemo: false,
      members: [
        { userId: 'qa_owner_b', email: 'owner.b@paruay.test', fullName: 'คุณมาลี (เจ้าของร้าน B)', role: ROLES.STORE_OWNER, active: true },
      ],
      branches: [
        { id: 'br_b_1', name: 'สาขาหลักบ้านสวน', code: 'MAIN', isPrimary: true, active: true },
      ],
      subscription: { planCode: 'free', status: 'active', updatedAt: now },
      createdAt: now,
    },
    {
      id: 'store_qa_c',
      ownerId: 'qa_owner_c',
      name: 'ร้านทดสอบแพ็กเกจ (Store C)',
      slug: 'expired-store-c',
      storeType: 'grocery',
      setupMethod: 'starter_pack',
      tagline: 'ทดสอบกรณี Pro หมดอายุแต่ข้อมูลไม่หาย',
      phone: '083-333-3333',
      openHours: '06:30 - 20:30',
      onlineStoreEnabled: false,
      isDemo: false,
      members: [
        { userId: 'qa_owner_c', email: 'expired.c@paruay.test', fullName: 'คุณประเสริฐ (ทดสอบแพ็กเกจหมดอายุ)', role: ROLES.STORE_OWNER, active: true },
      ],
      branches: [
        { id: 'br_c_1', name: 'สาขาหลัก', code: 'MAIN', isPrimary: true, active: true },
      ],
      subscription: { planCode: 'pro', status: 'trialing', trialEndsAt: expiredTrial, updatedAt: now },
      createdAt: now,
    },
  ];

  return { users, stores };
}
