/**
 * rbac.js
 * Role-Based Access Control (RBAC) matrix for PARUAY SaaS.
 * Enforced in UI navigation, StoreContext action guards, and mirrored in PostgreSQL RLS policies.
 */

export const ROLES = {
  PLATFORM_ADMIN: 'platform_admin',
  STORE_OWNER: 'store_owner',
  STORE_MANAGER: 'store_manager',
  CASHIER: 'cashier',
  STOCK_STAFF: 'stock_staff',
};

export const ROLE_LABELS_TH = {
  platform_admin: 'ผู้ดูแลแพลตฟอร์ม',
  store_owner: 'เจ้าของร้าน',
  store_manager: 'ผู้จัดการร้าน',
  cashier: 'พนักงานขาย',
  stock_staff: 'พนักงานสต็อก',
};

export const PERMISSIONS = {
  POS_SELL: 'pos:sell',
  POS_DISCOUNT: 'pos:discount',
  POS_REFUND_VOID: 'pos:refund_void',
  SHIFT_MANAGE: 'shift:manage',
  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_EDIT: 'inventory:edit',
  RESTOCK: 'inventory:restock',
  STOCK_AUDIT: 'inventory:audit',
  PRODUCT_CREATE_EDIT: 'product:write',
  PRODUCT_DELETE: 'product:delete',
  PRODUCT_HUB_IMPORT: 'product_hub:import',
  REPORTS_FINANCE: 'reports:finance',
  EXPENSES_MANAGE: 'expenses:manage',
  CUSTOMERS_MANAGE: 'customers:manage',
  ONLINE_STORE_MANAGE: 'online_store:manage',
  ASSISTANT_USE: 'assistant:use',
  SETTINGS_MANAGE: 'settings:manage',
  STAFF_MANAGE: 'staff:manage',
  SUBSCRIPTION_MANAGE: 'subscription:manage',
  PLATFORM_ADMIN: 'platform:admin',
};

const ROLE_PERMISSIONS = {
  [ROLES.PLATFORM_ADMIN]: [
    PERMISSIONS.PLATFORM_ADMIN,
    PERMISSIONS.PRODUCT_HUB_IMPORT,
  ],
  [ROLES.STORE_OWNER]: [
    PERMISSIONS.POS_SELL,
    PERMISSIONS.POS_DISCOUNT,
    PERMISSIONS.POS_REFUND_VOID,
    PERMISSIONS.SHIFT_MANAGE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_EDIT,
    PERMISSIONS.RESTOCK,
    PERMISSIONS.STOCK_AUDIT,
    PERMISSIONS.PRODUCT_CREATE_EDIT,
    PERMISSIONS.PRODUCT_DELETE,
    PERMISSIONS.PRODUCT_HUB_IMPORT,
    PERMISSIONS.REPORTS_FINANCE,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.CUSTOMERS_MANAGE,
    PERMISSIONS.ONLINE_STORE_MANAGE,
    PERMISSIONS.ASSISTANT_USE,
    PERMISSIONS.SETTINGS_MANAGE,
    PERMISSIONS.STAFF_MANAGE,
    PERMISSIONS.SUBSCRIPTION_MANAGE,
  ],
  [ROLES.STORE_MANAGER]: [
    PERMISSIONS.POS_SELL,
    PERMISSIONS.POS_DISCOUNT,
    PERMISSIONS.POS_REFUND_VOID,
    PERMISSIONS.SHIFT_MANAGE,
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_EDIT,
    PERMISSIONS.RESTOCK,
    PERMISSIONS.STOCK_AUDIT,
    PERMISSIONS.PRODUCT_CREATE_EDIT,
    PERMISSIONS.PRODUCT_HUB_IMPORT,
    PERMISSIONS.REPORTS_FINANCE,
    PERMISSIONS.EXPENSES_MANAGE,
    PERMISSIONS.CUSTOMERS_MANAGE,
    PERMISSIONS.ONLINE_STORE_MANAGE,
    PERMISSIONS.ASSISTANT_USE,
  ],
  [ROLES.CASHIER]: [
    PERMISSIONS.POS_SELL,
    PERMISSIONS.SHIFT_MANAGE,
    PERMISSIONS.CUSTOMERS_MANAGE,
  ],
  [ROLES.STOCK_STAFF]: [
    PERMISSIONS.INVENTORY_VIEW,
    PERMISSIONS.INVENTORY_EDIT,
    PERMISSIONS.RESTOCK,
    PERMISSIONS.STOCK_AUDIT,
    PERMISSIONS.PRODUCT_CREATE_EDIT,
    PERMISSIONS.PRODUCT_HUB_IMPORT,
  ],
};

// Map legacy 'owner' role seamlessly to 'store_owner'
export function normalizeRole(role) {
  if (role === 'owner') return ROLES.STORE_OWNER;
  if (ROLE_PERMISSIONS[role]) return role;
  return ROLES.CASHIER;
}

export function hasPermission(role, permission) {
  const norm = normalizeRole(role);
  const list = ROLE_PERMISSIONS[norm] || [];
  return list.includes(permission);
}

// View-level access map
export const VIEW_REQUIRED_PERMISSION = {
  pos: PERMISSIONS.POS_SELL,
  mobileScanner: PERMISSIONS.POS_SELL,
  dashboard: PERMISSIONS.REPORTS_FINANCE,
  inventory: PERMISSIONS.INVENTORY_VIEW,
  restock: PERMISSIONS.RESTOCK,
  stockAudit: PERMISSIONS.STOCK_AUDIT,
  products: PERMISSIONS.PRODUCT_CREATE_EDIT,
  productHub: PERMISSIONS.PRODUCT_HUB_IMPORT,
  reports: PERMISSIONS.REPORTS_FINANCE,
  customers: PERMISSIONS.CUSTOMERS_MANAGE,
  onlineStore: PERMISSIONS.ONLINE_STORE_MANAGE,
  assistant: PERMISSIONS.ASSISTANT_USE,
  settings: PERMISSIONS.SETTINGS_MANAGE,
  superAdmin: PERMISSIONS.PLATFORM_ADMIN,
};

export function canAccessView(role, viewId, isPlatformAdmin = false) {
  if (viewId === 'superAdmin') {
    return Boolean(isPlatformAdmin || normalizeRole(role) === ROLES.PLATFORM_ADMIN);
  }
  const req = VIEW_REQUIRED_PERMISSION[viewId];
  if (!req) return true;
  return hasPermission(role, req);
}

/**
 * Prevent privilege escalation: only store_owner can assign/change roles in their store,
 * and nobody can self-escalate to platform_admin or store_owner.
 */
export function canAssignRole(actorRole, targetNewRole) {
  const actor = normalizeRole(actorRole);
  const target = normalizeRole(targetNewRole);
  if (target === ROLES.PLATFORM_ADMIN) return false;
  if (actor !== ROLES.STORE_OWNER) return false;
  return [ROLES.STORE_MANAGER, ROLES.CASHIER, ROLES.STOCK_STAFF].includes(target);
}
