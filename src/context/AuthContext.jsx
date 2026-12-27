/**
 * AuthContext.jsx
 * Multi-Tenant Authentication, Store Management, Onboarding & Demo Mode Controller.
 *
 * Isolation Guarantees:
 *   - Every registered store has its own unique storeId (`store_<id>`).
 *   - Demo mode uses `store_demo` which is strictly isolated from real stores and cloud DB.
 *   - Legacy v1 local users have their data automatically preserved under `store_legacy` without loss.
 *   - Passwords are NEVER stored in plain text (SHA-256 salted hash locally, or Supabase Auth when configured).
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getSupabaseClient } from '../utils/supabase';
import { hashSecret, verifySecret } from '../utils/crypto';
import { ROLES, normalizeRole } from '../utils/rbac';
import { DEFAULT_PLANS, resolveEffectivePlan } from '../utils/plans';
import { buildQaSeedRecords } from '../data/qaAccounts';

const AuthContext = createContext(null);

const USERS_KEY = 'paruay_saas_users_v2';
const STORES_KEY = 'paruay_saas_stores_v2';
const SESSION_KEY = 'paruay_saas_session_v2';
const PLANS_OVERRIDE_KEY = 'paruay_saas_plans_override_v2';
const AUDIT_KEY = 'paruay_saas_platform_audit_v2';

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function slugifyStoreName(name) {
  const ascii = String(name || 'shop')
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 6);
  return (ascii || 'paruay-shop') + '-' + suffix;
}

export function hasLegacyV1Data() {
  try {
    return Boolean(
      localStorage.getItem('paruay_pos_products') ||
      localStorage.getItem('paruay_pos_sales_history')
    );
  } catch {
    return false;
  }
}

export function AuthProvider({ children }) {
  const [users, setUsers] = useState(() =>
    safeJsonParse(localStorage.getItem(USERS_KEY), [])
  );
  const [stores, setStores] = useState(() =>
    safeJsonParse(localStorage.getItem(STORES_KEY), [])
  );
  const [session, setSession] = useState(() =>
    safeJsonParse(localStorage.getItem(SESSION_KEY), null)
  );
  const [plansCatalog, setPlansCatalog] = useState(() => ({
    ...DEFAULT_PLANS,
    ...safeJsonParse(localStorage.getItem(PLANS_OVERRIDE_KEY), {}),
  }));
  const [platformAuditLogs, setPlatformAuditLogs] = useState(() =>
    safeJsonParse(localStorage.getItem(AUDIT_KEY), [])
  );

  // Sync to localStorage
  useEffect(() => {
    try { localStorage.setItem(USERS_KEY, JSON.stringify(users)); } catch { /* ignore */ }
  }, [users]);

  useEffect(() => {
    try { localStorage.setItem(STORES_KEY, JSON.stringify(stores)); } catch { /* ignore */ }
  }, [stores]);

  useEffect(() => {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch { /* ignore */ }
  }, [session]);

  useEffect(() => {
    try { localStorage.setItem(PLANS_OVERRIDE_KEY, JSON.stringify(plansCatalog)); } catch { /* ignore */ }
  }, [plansCatalog]);

  useEffect(() => {
    try { localStorage.setItem(AUDIT_KEY, JSON.stringify(platformAuditLogs.slice(0, 200))); } catch { /* ignore */ }
  }, [platformAuditLogs]);

  const appendAudit = useCallback((action, entityType, entityId, metadata = {}, actorEmail = '') => {
    const entry = {
      id: 'audit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      action,
      entityType,
      entityId,
      actorEmail,
      metadata,
      createdAt: new Date().toISOString(),
    };
    setPlatformAuditLogs((prev) => [entry, ...prev.slice(0, 199)]);
  }, []);

  const currentUser = session?.mode === 'demo'
    ? {
        id: 'demo_user',
        email: 'demo@paruay.local',
        fullName: 'ผู้ทดลองใช้งาน',
        emailVerified: true,
        isPlatformAdmin: false,
      }
    : users.find((u) => u.id === session?.userId) || null;

  // Stores accessible ONLY to the logged-in user (strict multi-tenant boundary!)
  const userStores = session?.mode === 'demo'
    ? [
        {
          id: 'store_demo',
          name: 'ร้านตัวอย่าง พารวย',
          slug: 'demo-shop',
          storeType: 'grocery',
          isDemo: true,
          ownerId: 'demo_user',
          members: [{ userId: 'demo_user', email: 'demo@paruay.local', fullName: 'ผู้ทดลองใช้งาน', role: ROLES.STORE_OWNER }],
          branches: [{ id: 'branch_demo_main', name: 'สาขาหลัก (ตัวอย่าง)', isPrimary: true }],
          subscription: { planCode: 'pro', status: 'trialing', trialEndsAt: new Date(Date.now() + 14 * 86400000).toISOString() },
        },
      ]
    : currentUser
    ? stores.filter(
        (st) =>
          st.ownerId === currentUser.id ||
          (Array.isArray(st.members) && st.members.some((m) => m.userId === currentUser.id && m.active !== false))
      )
    : [];

  const activeStore =
    userStores.find((st) => st.id === session?.activeStoreId) || userStores[0] || null;

  // Resolve user's role in the active store
  const activeRole = (() => {
    if (!currentUser || !activeStore) return ROLES.CASHIER;
    if (session?.mode === 'demo') return normalizeRole(session?.demoRole || ROLES.STORE_OWNER);
    if (activeStore.ownerId === currentUser.id) return ROLES.STORE_OWNER;
    const member = (activeStore.members || []).find((m) => m.userId === currentUser.id);
    return normalizeRole(member?.role || ROLES.CASHIER);
  })();

  const effectivePlanInfo = activeStore
    ? resolveEffectivePlan(activeStore.subscription, plansCatalog)
    : resolveEffectivePlan(null, plansCatalog);

  // --------------------------------------------------------------------------
  // Auth Actions: Sign Up, Login, Logout, Password Reset, Devices, Delete
  // --------------------------------------------------------------------------
  const signUp = async ({ email, password, fullName }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'กรุณากรอกอีเมลให้ถูกต้อง' };
    }
    if (!password || password.length < 8) {
      return { success: false, error: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร' };
    }

    if (users.some((u) => u.email === cleanEmail)) {
      return { success: false, error: 'อีเมลนี้สมัครใช้งานแล้ว กรุณาเข้าสู่ระบบ' };
    }

    // Attempt Supabase Auth signup if configured (non-blocking fallback to local SaaS account)
    let authProvider = 'local';
    let remoteUserId = null;
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { full_name: fullName || '' } },
        });
        if (!error && data?.user?.id) {
          authProvider = 'supabase';
          remoteUserId = data.user.id;
        }
      } catch {
        // Fallback to local auth
      }
    }

    const passwordHash = await hashSecret(password, `pw_${cleanEmail}`);
    const isFirstPlatformUser = users.length === 0;
    const deviceLabel = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 60) : 'Web Browser';

    const newUser = {
      id: remoteUserId || 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      email: cleanEmail,
      fullName: String(fullName || '').trim() || cleanEmail.split('@')[0],
      passwordHash,
      authProvider,
      emailVerified: authProvider === 'local',
      isPlatformAdmin: isFirstPlatformUser,
      devices: [
        {
          id: 'dev_' + Date.now(),
          label: deviceLabel,
          lastActiveAt: new Date().toISOString(),
          current: true,
        },
      ],
      createdAt: new Date().toISOString(),
    };

    setUsers((prev) => [...prev, newUser]);
    setSession({
      mode: 'authenticated',
      userId: newUser.id,
      activeStoreId: null, // triggers onboarding
      loggedInAt: new Date().toISOString(),
    });
    appendAudit('user_signup', 'profile', newUser.id, { authProvider }, cleanEmail);

    return { success: true, user: newUser, needsOnboarding: true };
  };

  const signIn = async ({ email, password }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = users.find((u) => u.email === cleanEmail);

    if (!user) {
      // Try Supabase Auth sign in if cloud configured
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });
          if (!error && data?.user) {
            const passwordHash = await hashSecret(password, `pw_${cleanEmail}`);
            const importedUser = {
              id: data.user.id,
              email: cleanEmail,
              fullName: data.user.user_metadata?.full_name || cleanEmail.split('@')[0],
              passwordHash,
              authProvider: 'supabase',
              emailVerified: Boolean(data.user.email_confirmed_at),
              isPlatformAdmin: false,
              devices: [{ id: 'dev_' + Date.now(), label: 'อุปกรณ์ปัจจุบัน', lastActiveAt: new Date().toISOString(), current: true }],
              createdAt: new Date().toISOString(),
            };
            setUsers((prev) => [...prev, importedUser]);
            setSession({
              mode: 'authenticated',
              userId: importedUser.id,
              activeStoreId: null,
              loggedInAt: new Date().toISOString(),
            });
            return { success: true, user: importedUser };
          }
        } catch {
          // continue to error
        }
      }
      return { success: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };
    }

    const ok = await verifySecret(password, user.passwordHash, `pw_${cleanEmail}`);
    if (!ok) {
      return { success: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };
    }

    const ownedOrJoined = stores.filter(
      (st) =>
        st.ownerId === user.id ||
        (Array.isArray(st.members) && st.members.some((m) => m.userId === user.id && m.active !== false))
    );

    setSession({
      mode: 'authenticated',
      userId: user.id,
      activeStoreId: ownedOrJoined[0]?.id || null,
      loggedInAt: new Date().toISOString(),
    });
    appendAudit('user_signin', 'profile', user.id, {}, cleanEmail);

    return {
      success: true,
      user,
      needsOnboarding: ownedOrJoined.length === 0,
    };
  };

  const signInWithGoogle = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        success: false,
        error: 'ยังไม่ได้ตั้งค่า Google OAuth บน Supabase กรุณาสมัครด้วยอีเมลก่อน หรือตั้งค่าในหน้าเชื่อมต่อคลาวด์',
      };
    }
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || 'ไม่สามารถเชื่อมต่อ Google ได้' };
    }
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      try { await supabase.auth.signOut(); } catch { /* ignore */ }
    }
    setSession(null);
  };

  const changePassword = async ({ currentPassword, newPassword }) => {
    if (!currentUser || session?.mode === 'demo') {
      return { success: false, error: 'ไม่สามารถเปลี่ยนรหัสผ่านในโหมดร้านตัวอย่างได้' };
    }
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' };
    }
    const ok = await verifySecret(currentPassword, currentUser.passwordHash, `pw_${currentUser.email}`);
    if (!ok) {
      return { success: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' };
    }
    const nextHash = await hashSecret(newPassword, `pw_${currentUser.email}`);
    setUsers((prev) =>
      prev.map((u) => (u.id === currentUser.id ? { ...u, passwordHash: nextHash } : u))
    );
    appendAudit('password_changed', 'profile', currentUser.id, {}, currentUser.email);
    return { success: true };
  };

  const requestPasswordReset = async (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin,
        });
        return {
          success: true,
          message: 'หากอีเมลนี้มีอยู่ในระบบ ลิงก์ตั้งรหัสผ่านใหม่ถูกส่งไปแล้ว',
        };
      } catch {
        // fall through
      }
    }
    return {
      success: true,
      message: 'โหมดใช้งานในเครื่องยังไม่ได้เชื่อม Email Server กรุณาติดต่อผู้ดูแลระบบหรือตั้งค่า Supabase Auth เพื่อส่งอีเมลรีเซ็ตจริง',
    };
  };

  // --------------------------------------------------------------------------
  // Demo Mode & Store Creation (Onboarding)
  // --------------------------------------------------------------------------
  const enterDemoMode = (role = ROLES.STORE_OWNER) => {
    setSession({
      mode: 'demo',
      userId: 'demo_user',
      activeStoreId: 'store_demo',
      demoRole: role,
      loggedInAt: new Date().toISOString(),
    });
  };

  const setDemoRole = (role) => {
    if (session?.mode !== 'demo') return;
    setSession((prev) => ({ ...prev, demoRole: normalizeRole(role) }));
  };

  const createStore = ({
    name,
    storeType = 'grocery',
    setupMethod = 'starter_pack',
    importLegacy = false,
  }) => {
    if (!currentUser || session?.mode === 'demo') {
      return { success: false, error: 'กรุณาเข้าสู่ระบบก่อนสร้างร้านค้า' };
    }
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return { success: false, error: 'กรุณาตั้งชื่อร้านค้า' };
    }

    const newStoreId = importLegacy ? 'store_legacy' : 'store_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const newStore = {
      id: newStoreId,
      ownerId: currentUser.id,
      name: cleanName,
      slug: slugifyStoreName(cleanName),
      storeType,
      setupMethod,
      isDemo: false,
      onlineStoreEnabled: false,
      lineId: '',
      openHours: '06:00 - 21:00',
      members: [
        {
          userId: currentUser.id,
          email: currentUser.email,
          fullName: currentUser.fullName,
          role: ROLES.STORE_OWNER,
          active: true,
        },
      ],
      branches: [
        {
          id: 'branch_' + Date.now(),
          name: 'สาขาหลัก',
          code: 'MAIN',
          isPrimary: true,
          active: true,
        },
      ],
      subscription: {
        planCode: 'free',
        status: 'active',
        updatedAt: new Date().toISOString(),
      },
      createdAt: new Date().toISOString(),
    };

    setStores((prev) => [...prev.filter((s) => s.id !== newStoreId), newStore]);
    setSession((prev) => ({
      ...prev,
      activeStoreId: newStoreId,
    }));
    appendAudit('store_created', 'store', newStoreId, { storeType, setupMethod }, currentUser.email);

    return { success: true, store: newStore };
  };

  const switchActiveStore = (storeId) => {
    if (!userStores.some((s) => s.id === storeId)) return false;
    setSession((prev) => ({ ...prev, activeStoreId: storeId }));
    return true;
  };

  const updateStoreMeta = (storeId, patch) => {
    if (!storeId || storeId === 'store_demo') return false;
    // Security: Verify caller belongs to this store
    if (!userStores.some((s) => s.id === storeId)) return false;
    setStores((prev) =>
      prev.map((s) => (s.id === storeId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s))
    );
    return true;
  };

  const addStoreBranch = (storeId, branchName) => {
    const clean = String(branchName || '').trim();
    if (!clean) return { success: false, error: 'กรุณาระบุชื่อสาขา' };
    const target = stores.find((s) => s.id === storeId);
    if (!target) return { success: false, error: 'ไม่พบร้านค้า' };
    const planInfo = resolveEffectivePlan(target.subscription, plansCatalog);
    if ((target.branches?.length || 1) >= planInfo.plan.maxBranches) {
      return {
        success: false,
        error: `แพ็กเกจ ${planInfo.plan.nameTh} รองรับสูงสุด ${planInfo.plan.maxBranches} สาขา`,
      };
    }
    const nextBranch = {
      id: 'branch_' + Date.now(),
      name: clean,
      code: 'BR' + String((target.branches?.length || 1) + 1).padStart(2, '0'),
      isPrimary: false,
      active: true,
    };
    updateStoreMeta(storeId, { branches: [...(target.branches || []), nextBranch] });
    return { success: true, branch: nextBranch };
  };

  const addStoreStaff = async ({ storeId, email, fullName, role, tempPassword }) => {
    if (activeRole !== ROLES.STORE_OWNER) {
      return { success: false, error: 'เฉพาะเจ้าของร้านเท่านั้นที่เพิ่มพนักงานได้' };
    }
    const targetRole = normalizeRole(role);
    if (targetRole === ROLES.PLATFORM_ADMIN || targetRole === ROLES.STORE_OWNER) {
      return { success: false, error: 'ไม่สามารถกำหนดบทบาทนี้ผ่านเมนูพนักงานได้' };
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'กรุณากรอกอีเมลพนักงานให้ถูกต้อง' };
    }
    let staffUser = users.find((u) => u.email === cleanEmail);
    if (!staffUser) {
      if (!tempPassword || tempPassword.length < 8) {
        return { success: false, error: 'กรุณากำหนดรหัสผ่านเริ่มต้นอย่างน้อย 8 ตัวอักษร' };
      }
      const passwordHash = await hashSecret(tempPassword, `pw_${cleanEmail}`);
      staffUser = {
        id: 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        email: cleanEmail,
        fullName: fullName || cleanEmail.split('@')[0],
        passwordHash,
        authProvider: 'local',
        emailVerified: true,
        isPlatformAdmin: false,
        devices: [],
        createdAt: new Date().toISOString(),
      };
      setUsers((prev) => [...prev, staffUser]);
    }

    const targetStore = stores.find((s) => s.id === storeId);
    if (!targetStore) return { success: false, error: 'ไม่พบร้านค้า' };

    const nextMembers = [
      ...(targetStore.members || []).filter((m) => m.userId !== staffUser.id),
      {
        userId: staffUser.id,
        email: staffUser.email,
        fullName: staffUser.fullName,
        role: targetRole,
        active: true,
      },
    ];
    updateStoreMeta(storeId, { members: nextMembers });
    appendAudit('staff_added', 'store_member', staffUser.id, { storeId, role: targetRole }, currentUser?.email);
    return { success: true };
  };

  const updateStoreSubscription = (storeId, nextSubscription) => {
    if (!storeId || storeId === 'store_demo') return false;
    setStores((prev) =>
      prev.map((s) =>
        s.id === storeId
          ? {
              ...s,
              subscription: {
                ...(s.subscription || {}),
                ...nextSubscription,
                updatedAt: new Date().toISOString(),
              },
            }
          : s
      )
    );
    appendAudit('subscription_updated', 'subscription', storeId, nextSubscription, currentUser?.email);
    return true;
  };

  const updatePlanConfig = (planCode, patch) => {
    if (!currentUser?.isPlatformAdmin) return false;
    setPlansCatalog((prev) => ({
      ...prev,
      [planCode]: { ...prev[planCode], ...patch },
    }));
    appendAudit('plan_config_updated', 'subscription_plan', planCode, patch, currentUser?.email);
    return true;
  };

  const deleteCurrentAccount = async () => {
    if (!currentUser || session?.mode === 'demo') return false;
    const uid = currentUser.id;
    setUsers((prev) => prev.filter((u) => u.id !== uid));
    setStores((prev) => prev.filter((s) => s.ownerId !== uid));
    setSession(null);
    appendAudit('account_deleted', 'profile', uid, {}, currentUser.email);
    return true;
  };

  const seedQaAccounts = async () => {
    const { users: qaUsers, stores: qaStores } = await buildQaSeedRecords();
    setUsers((prev) => {
      const qaEmails = new Set(qaUsers.map((u) => u.email));
      return [...prev.filter((u) => !qaEmails.has(u.email)), ...qaUsers];
    });
    setStores((prev) => {
      const qaIds = new Set(qaStores.map((s) => s.id));
      return [...prev.filter((s) => !qaIds.has(s.id)), ...qaStores];
    });
    appendAudit('qa_accounts_seeded', 'system', 'qa_pack', { count: qaUsers.length }, 'qa_setup');
    return { success: true, count: qaUsers.length };
  };

  // Public lookup for Online Storefront (/shop/:slug) — ONLY exposes safe public fields!
  const getPublicStoreBySlug = useCallback(
    (slug) => {
      const clean = String(slug || '').trim().toLowerCase();
      if (clean === 'demo-shop') {
        return {
          id: 'store_demo',
          name: 'ร้านตัวอย่าง พารวย',
          slug: 'demo-shop',
          tagline: 'ของสด ของชำ ครบทุกวัน',
          openHours: '06:00 - 21:00',
          phone: '081-987-6543',
          lineId: '@paruay-demo',
          onlineStoreEnabled: true,
          isDemo: true,
        };
      }
      const match = stores.find((s) => s.slug?.toLowerCase() === clean && s.onlineStoreEnabled);
      if (!match) return null;
      return {
        id: match.id,
        name: match.name,
        slug: match.slug,
        tagline: match.tagline || '',
        openHours: match.openHours || '06:00 - 21:00',
        phone: match.phone || '',
        lineId: match.lineId || '',
        onlineStoreEnabled: true,
        isDemo: false,
      };
    },
    [stores]
  );

  // Aggregate platform stats for Super Admin (Least Privilege: counts only, NO private sales/costs!)
  const getPlatformSummary = useCallback(() => {
    const freeCount = stores.filter((s) => (s.subscription?.planCode || 'free') === 'free').length;
    const proCount = stores.filter((s) => s.subscription?.planCode === 'pro').length;
    const bizCount = stores.filter((s) => s.subscription?.planCode === 'business').length;
    return {
      totalUsers: users.length,
      totalStores: stores.length,
      freeCount,
      proCount,
      bizCount,
      actualMrrBaht: 0, // Honest: payment gateway not connected yet
    };
  }, [users, stores]);

  return (
    <AuthContext.Provider
      value={{
        session,
        currentUser,
        userStores,
        activeStore,
        activeRole,
        isAuthenticated: Boolean(currentUser),
        isDemoMode: session?.mode === 'demo',
        needsOnboarding: Boolean(currentUser && session?.mode !== 'demo' && !activeStore),
        plansCatalog,
        effectivePlanInfo,
        platformAuditLogs,
        signUp,
        signIn,
        signInWithGoogle,
        signOut,
        changePassword,
        requestPasswordReset,
        enterDemoMode,
        setDemoRole,
        createStore,
        switchActiveStore,
        updateStoreMeta,
        addStoreBranch,
        addStoreStaff,
        updateStoreSubscription,
        updatePlanConfig,
        deleteCurrentAccount,
        getPublicStoreBySlug,
        getPlatformSummary,
        appendAudit,
        seedQaAccounts,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
