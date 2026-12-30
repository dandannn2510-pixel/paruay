/**
 * AuthContext.jsx
 * Multi-Tenant Authentication, Store Management, Onboarding & Demo Mode Controller.
 *
 * Security & Environment Architecture:
 *   - Primary Auth: Supabase Auth when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured.
 *   - Local Offline Fallback: PBKDF2-HMAC-SHA256 (120,000 iterations + random salt) — NEVER plain SHA-256.
 *   - Strict Production Isolation: QA test accounts are dynamically imported ONLY when ALLOW_QA_ACCOUNTS=true
 *     (dev/staging), so ZERO QA code or test passwords enter Production bundles.
 *   - Client Rate Limiting: Blocks brute-force login attempts after 5 failures for 60 seconds.
 *   - Honest Mode Reporting: Exposes `authMode` ('cloud_supabase' | 'local_browser' | 'demo')
 *     so UI never misleads users about cross-device cloud sync.
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getSupabaseClient } from '../utils/supabase';
import { hashSecret, verifySecret } from '../utils/crypto';
import { ROLES, normalizeRole } from '../utils/rbac';
import { DEFAULT_PLANS, resolveEffectivePlan } from '../utils/plans';
import { ALLOW_QA_ACCOUNTS } from '../utils/env';
import { CURRENT_TERMS_VERSION, CURRENT_PRIVACY_VERSION } from '../utils/legal';
import {
  ensureCloudProfile,
  fetchUserCloudStores,
  createCloudStore,
  updateCloudStoreMeta,
  upsertCloudStoreProductsBatch,
  createUuid,
} from '../services/cloudStore';
import { INITIAL_PRODUCTS } from '../data/initialData';

const AuthContext = createContext(null);

const USERS_KEY = 'paruay_saas_users_v2';
const STORES_KEY = 'paruay_saas_stores_v2';
const SESSION_KEY = 'paruay_saas_session_v2';
const PLANS_OVERRIDE_KEY = 'paruay_saas_plans_override_v2';
const AUDIT_KEY = 'paruay_saas_platform_audit_v2';
const LOGIN_LIMIT_KEY = 'paruay_login_attempts_v2';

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

function checkLoginRateLimit() {
  const rec = safeJsonParse(localStorage.getItem(LOGIN_LIMIT_KEY), { fails: 0, lockedUntil: 0 });
  if (rec.lockedUntil && rec.lockedUntil > Date.now()) {
    const secs = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
    return { allowed: false, waitSeconds: secs };
  }
  return { allowed: true, waitSeconds: 0 };
}

function recordLoginAttempt(success) {
  try {
    if (success) {
      localStorage.removeItem(LOGIN_LIMIT_KEY);
      return;
    }
    const rec = safeJsonParse(localStorage.getItem(LOGIN_LIMIT_KEY), { fails: 0, lockedUntil: 0 });
    const nextFails = (rec.fails || 0) + 1;
    const lockedUntil = nextFails >= 5 ? Date.now() + 60_000 : 0;
    localStorage.setItem(LOGIN_LIMIT_KEY, JSON.stringify({ fails: nextFails, lockedUntil }));
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }) {
  const [challengeId,setChallengeId] = useState(null);
  const [verifiedAdminId, setVerifiedAdminId] = useState(null);
  const [users, setUsers] = useState(() => safeJsonParse(localStorage.getItem(USERS_KEY), []));
  const [stores, setStores] = useState(() => safeJsonParse(localStorage.getItem(STORES_KEY), []));
  const [session, setSession] = useState(() => safeJsonParse(localStorage.getItem(SESSION_KEY), null));
  const [plansCatalog, setPlansCatalog] = useState(() => ({
    ...DEFAULT_PLANS,
    ...safeJsonParse(localStorage.getItem(PLANS_OVERRIDE_KEY), {}),
  }));
  const [platformAuditLogs, setPlatformAuditLogs] = useState(() =>
    safeJsonParse(localStorage.getItem(AUDIT_KEY), [])
  );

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

  // Rehydrate live Supabase Auth session on mount AND subscribe to OAuth/Email callbacks (enables Google Sign-In & cross-device login!)
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let active = true;

    let authVersion = 0;
    async function hydrateCloudUser(cloudUser) {
      if (!active || !cloudUser) return;
      const version = ++authVersion;
      try {
        const cleanEmail = String(cloudUser.email || '').toLowerCase();
        const displayName =
          cloudUser.user_metadata?.full_name ||
          cloudUser.user_metadata?.name ||
          cleanEmail.split('@')[0];

        setUsers((prev) => {
          const idx = prev.findIndex((u) => u.id === cloudUser.id);
          const nextUser = {
            id: cloudUser.id,
            email: cleanEmail,
            fullName: displayName,
            authProvider: 'supabase',
            emailVerified: Boolean(cloudUser.email_confirmed_at || cloudUser.app_metadata?.provider === 'google'),
            isPlatformAdmin: false,
            devices: [{ id: 'dev_cloud', label: 'Cloud Session', lastActiveAt: new Date().toISOString(), current: true }],
            createdAt: cloudUser.created_at || new Date().toISOString(),
          };
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { ...copy[idx], ...nextUser };
            return copy;
          }
          return [...prev, nextUser];
        });

        // Best-effort profile & cloud stores fetch (also reads server-side is_platform_admin flag!)
        const profRes = await ensureCloudProfile(cloudUser).catch(() => ({ ok: false, isPlatformAdmin: false }));
        if (!active || version !== authVersion) return;
        setChallengeId(profRes.needsAdminMfa ? cloudUser.id : null);
        setVerifiedAdminId(profRes?.isPlatformAdmin ? cloudUser.id : null);
        if (profRes?.isPlatformAdmin) {
          setUsers((prev) =>
            prev.map((u) => (u.id === cloudUser.id ? { ...u, isPlatformAdmin: true } : u))
          );
        }
        const cloudStoresRes = await fetchUserCloudStores(cloudUser.id).catch(() => ({ ok: false, stores: [] }));
        if (!active || version !== authVersion) return;

        let firstCloudStoreId = null;
        if (cloudStoresRes.ok) {
          firstCloudStoreId = cloudStoresRes.stores[0]?.id || null;
          // Replace stale local-only ghost stores for this cloud user with the authoritative Cloud stores!
          setStores((prev) => {
            const cloudIds = new Set(cloudStoresRes.stores.map((s) => s.id));
            const others = prev.filter(
              (s) =>
                !cloudIds.has(s.id) &&
                !(s.cloudBacked && (s.ownerId === cloudUser.id || s.members?.some(m => m.userId === cloudUser.id))) &&
                !(s.ownerId === cloudUser.id && !s.cloudBacked && !/^[0-9a-f-]{36}$/i.test(String(s.id)))
            );
            return [...others, ...cloudStoresRes.stores];
          });
        }

        // ALWAYS establish authenticated session for signed-in Supabase users (0 stores -> Onboarding, >=1 store -> POS)
        // Prefer cloud-backed UUID store over any local-only store ID so every device opens the exact same store!
        setSession((prev) => {
          const validCloudIds = new Set((cloudStoresRes.stores || []).map((s) => s.id));
          const prevStillValidCloud =
            prev?.userId === cloudUser.id && prev?.activeStoreId && validCloudIds.has(prev.activeStoreId);
          return {
            mode: 'authenticated',
            authProvider: 'supabase',
            userId: cloudUser.id,
            activeStoreId: prevStillValidCloud ? prev.activeStoreId : firstCloudStoreId || null,
            loggedInAt: new Date().toISOString(),
          };
        });

        // Clean OAuth hash/code params from URL bar after sign-in completes
        if (
          typeof window !== 'undefined' &&
          (window.location.hash.includes('access_token=') || window.location.search.includes('code='))
        ) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      } catch {
        // Offline or Supabase not migrated yet
      }
    }

    const { data: authSub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if ((event === 'SIGNED_IN' || event === 'MFA_CHALLENGE_VERIFIED' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') && nextSession?.user) {
        hydrateCloudUser(nextSession.user);
      } else if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !nextSession)) {
        authVersion++;
        setVerifiedAdminId(null); setChallengeId(null);
        setSession((prev) => (prev?.authProvider === 'supabase' ? null : prev));
      }
    });

    return () => {
      active = false;
      authSub?.subscription?.unsubscribe?.();
    };
  }, []);

  const storedUser =
    session?.mode === 'demo'
      ? {
          id: 'demo_user',
          email: 'demo@paruay.local',
          fullName: 'ผู้ทดลองใช้งาน',
          emailVerified: true,
          isPlatformAdmin: false,
          authProvider: 'demo',
        }
      : users.find((u) => u.id === session?.userId) || null;

  const currentUser = storedUser && { ...storedUser, needsAdminMfa: challengeId === storedUser.id && storedUser.authProvider === 'supabase', isPlatformAdmin: Boolean(verifiedAdminId && verifiedAdminId === storedUser.id && storedUser.authProvider === 'supabase') };

  const authMode =
    session?.mode === 'demo'
      ? 'demo'
      : currentUser?.authProvider === 'supabase'
      ? 'cloud_supabase'
      : currentUser
      ? 'local_browser'
      : 'guest';

  const userStores =
    session?.mode === 'demo'
      ? [
          {
            id: 'store_demo',
            name: 'ร้านตัวอย่าง พารวย',
            slug: 'demo-shop',
            storeType: 'grocery',
            isDemo: true,
            ownerId: 'demo_user',
            members: [
              {
                userId: 'demo_user',
                email: 'demo@paruay.local',
                fullName: 'ผู้ทดลองใช้งาน',
                role: ROLES.STORE_OWNER,
              },
            ],
            branches: [{ id: 'branch_demo_main', name: 'สาขาหลัก (ตัวอย่าง)', isPrimary: true }],
            subscription: {
              planCode: 'free',
              status: 'active',
            },
          },
        ]
      : currentUser
      ? stores.filter(
          (st) =>
            st.ownerId === currentUser.id ||
            (Array.isArray(st.members) &&
              st.members.some((m) => m.userId === currentUser.id && m.active !== false))
        )
      : [];

  const activeStore =
    userStores.find((st) => st.id === session?.activeStoreId) || userStores[0] || null;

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
  // Sign Up, Sign In (Supabase Primary -> PBKDF2 Local Offline Fallback)
  // --------------------------------------------------------------------------
  const signUp = async ({ email, password, fullName, termsAccepted = false, termsVersion = CURRENT_TERMS_VERSION, privacyVersion = CURRENT_PRIVACY_VERSION }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'กรุณากรอกอีเมลให้ถูกต้อง' };
    }
    if (!password || password.length < 8) {
      return { success: false, error: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร' };
    }
    if (!termsAccepted) {
      return { success: false, error: 'กรุณายอมรับข้อตกลงการทดลองใช้งานและนโยบายความเป็นส่วนตัวก่อนสมัคร' };
    }

    if (users.some((u) => u.email === cleanEmail)) {
      return { success: false, error: 'อีเมลนี้สมัครใช้งานแล้ว กรุณาเข้าสู่ระบบ' };
    }

    const acceptedAt = new Date().toISOString();
    let authProvider = 'local';
    let remoteUserId = null;
    const supabase = getSupabaseClient();

    if (supabase) {
      try {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              full_name: fullName || '',
              terms_version: termsVersion,
              privacy_version: privacyVersion,
              terms_accepted_at: acceptedAt,
            },
            emailRedirectTo: window.location.origin + '/',
          },
        });
        if (error || !data?.user?.id) {
          return { success: false, error: 'สมัครไม่สำเร็จ ลองตรวจอีเมลและรหัสผ่าน หากเคยสมัครแล้วให้เข้าสู่ระบบ' };
        }
        if (!data.session) {
          return { success: true, verificationRequired: true };
        }
        if (data.session) {
          authProvider = 'supabase';
          remoteUserId = data.user.id;
          await ensureCloudProfile(data.user);
        }
      } catch {
        return { success: false, error: 'ติดต่อระบบสมัครสมาชิกไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่' };
      }
    }

    const passwordHash = await hashSecret(password, `pw_${cleanEmail}`);
    const deviceLabel = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 60) : 'Web Browser';

    const newUser = {
      id: remoteUserId || 'usr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      email: cleanEmail,
      fullName: String(fullName || '').trim() || cleanEmail.split('@')[0],
      passwordHash: authProvider === 'supabase' ? '' : passwordHash,
      authProvider,
      emailVerified: authProvider === 'local',
      termsVersion,
      privacyVersion,
      termsAcceptedAt: acceptedAt,
      // SECURITY: Never auto-grant platform_admin to public signups in production!
      isPlatformAdmin: false,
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

    setUsers((prev) => [...prev.filter(u => u.id !== newUser.id), newUser]);
    setSession({
      mode: 'authenticated',
      authProvider,
      userId: newUser.id,
      activeStoreId: null,
      loggedInAt: new Date().toISOString(),
    });
    appendAudit('user_signup', 'profile', newUser.id, { authProvider }, cleanEmail);

    return { success: true, user: newUser, authProvider, needsOnboarding: true };
  };

  const signIn = async ({ email, password }) => {
    const rate = checkLoginRateLimit();
    if (!rate.allowed) {
      return {
        success: false,
        error: `ลองเข้าสู่ระบบผิดหลายครั้ง กรุณารอ ${rate.waitSeconds} วินาทีแล้วลองใหม่`,
      };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();

    // 1. Try real Supabase Auth first when cloud is configured
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (!error && data?.user) {
          recordLoginAttempt(true);
          const profRes = await ensureCloudProfile(data.user).catch(() => ({ isPlatformAdmin: false }));
          const cloudStoresRes = await fetchUserCloudStores(data.user.id);
          const cloudStores = cloudStoresRes.ok ? cloudStoresRes.stores : [];

          setChallengeId(profRes.needsAdminMfa ? data.user.id : null);
          setVerifiedAdminId(profRes?.isPlatformAdmin ? data.user.id : null);
          const cloudUserRec = {
            id: data.user.id,
            email: cleanEmail,
            fullName: data.user.user_metadata?.full_name || cleanEmail.split('@')[0],
            authProvider: 'supabase',
            emailVerified: Boolean(data.user.email_confirmed_at),
            isPlatformAdmin: Boolean(profRes?.isPlatformAdmin),
            devices: [{ id: 'dev_' + Date.now(), label: 'อุปกรณ์ปัจจุบัน', lastActiveAt: new Date().toISOString(), current: true }],
            createdAt: data.user.created_at || new Date().toISOString(),
          };

          setUsers((prev) => [...prev.filter((u) => u.id !== cloudUserRec.id), cloudUserRec]);
          if (cloudStores.length > 0) {
            setStores((prev) => {
              const ids = new Set(cloudStores.map((s) => s.id));
              return [...prev.filter((s) => !ids.has(s.id)), ...cloudStores];
            });
          }

          setSession({
            mode: 'authenticated',
            authProvider: 'supabase',
            userId: cloudUserRec.id,
            activeStoreId: cloudStores[0]?.id || null,
            loggedInAt: new Date().toISOString(),
          });
          appendAudit('user_signin_cloud', 'profile', cloudUserRec.id, {}, cleanEmail);
          return { success: true, user: cloudUserRec, needsOnboarding: cloudStores.length === 0 };
        }
        // SECURITY: In Production cloud mode, never fall back to local-only passwords after Supabase rejects credentials!
        if (!ALLOW_QA_ACCOUNTS) {
          recordLoginAttempt(false);
          return { success: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง (หรือยังไม่ได้ยืนยันอีเมล)' };
        }
      } catch {
        if (!ALLOW_QA_ACCOUNTS) {
          return { success: false, error: 'ติดต่อระบบเข้าสู่ระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่' };
        }
      }
    }

    // 2. Local offline-first account verification (PBKDF2-HMAC-SHA256)
    const user = users.find((u) => u.email === cleanEmail && u.authProvider !== 'supabase');
    if (!user) {
      recordLoginAttempt(false);
      return { success: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };
    }

    const ok = await verifySecret(password, user.passwordHash, `pw_${cleanEmail}`);
    if (!ok) {
      recordLoginAttempt(false);
      return { success: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };
    }

    recordLoginAttempt(true);

    // Transparently upgrade any legacy hash to PBKDF2 on successful login
    if (user.passwordHash && !user.passwordHash.startsWith('pbkdf2_sha256$')) {
      const upgradedHash = await hashSecret(password, `pw_${cleanEmail}`);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, passwordHash: upgradedHash } : u))
      );
    }

    const ownedOrJoined = stores.filter(
      (st) =>
        st.ownerId === user.id ||
        (Array.isArray(st.members) &&
          st.members.some((m) => m.userId === user.id && m.active !== false))
    );

    setSession({
      mode: 'authenticated',
      authProvider: 'local',
      userId: user.id,
      activeStoreId: ownedOrJoined[0]?.id || null,
      loggedInAt: new Date().toISOString(),
    });
    appendAudit('user_signin_local', 'profile', user.id, {}, cleanEmail);

    return { success: true, user, needsOnboarding: ownedOrJoined.length === 0 };
  };

  const signInWithGoogle = async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        success: false,
        error: 'ยังไม่ได้ตั้งค่า Google OAuth บน Supabase กรุณาสมัครด้วยอีเมลก่อน',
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
    if (supabase && session?.authProvider === 'supabase') {
      try { await supabase.auth.signOut(); } catch { /* ignore */ }
    }
    setVerifiedAdminId(null); setChallengeId(null);
    setSession(null);
  };

  // Global session revocation across every logged-in device (Supabase Auth)
  const signOutAllDevices = async () => {
    const supabase = getSupabaseClient();
    if (supabase && session?.authProvider === 'supabase') {
      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch {
        // fall through to clear local session
      }
    }
    appendAudit('sessions_revoked_global', 'profile', currentUser?.id || '', {}, currentUser?.email || '');
    setVerifiedAdminId(null); setChallengeId(null);
    setSession(null);
    return { success: true };
  };

  // Standard 2FA / MFA (TOTP) helpers backed by Supabase Auth
  const getMfaStatus = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase || session?.authProvider !== 'supabase') {
      return { supported: false, enabled: false, factors: [] };
    }
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) return { supported: true, enabled: false, factors: [], error: error.message };
      const totp = Array.isArray(data?.totp) ? data.totp : [];
      const verified = totp.filter((f) => f.status === 'verified');
      return { supported: true, enabled: verified.length > 0, factors: totp, verifiedCount: verified.length };
    } catch (err) {
      return { supported: false, enabled: false, factors: [], error: err?.message || '' };
    }
  }, [session?.authProvider]);

  const enrollMfaTotp = async (friendlyName = 'PARUAY Authenticator') => {
    const supabase = getSupabaseClient();
    if (!supabase || session?.authProvider !== 'supabase') {
      return { success: false, error: '2FA ใช้ได้กับบัญชีคลาวด์ Supabase เท่านั้น' };
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName });
    if (error) return { success: false, error: error.message };
    return { success: true, factorId: data.id, qrCode: data.totp?.qr_code, secret: data.totp?.secret };
  };

  const verifyMfaTotp = async (factorId, code) => {
    const supabase = getSupabaseClient();
    if (!supabase) return { success: false, error: 'ไม่พบการเชื่อมต่อคลาวด์' };
    const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
    if (chErr) return { success: false, error: chErr.message };
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code: String(code || '').trim(),
    });
    if (verErr) return { success: false, error: 'รหัส 6 หลักไม่ถูกต้อง ลองใหม่อีกครั้ง' };
    if (currentUser?.needsAdminMfa) {
      const check = await supabase.rpc('is_platform_admin');
      if (check.error || check.data !== true) return {success:false,error:'ตรวจสิทธิ์ไม่สำเร็จ กรุณาเข้าสู่ระบบใหม่'};
      setVerifiedAdminId(currentUser.id);
      setChallengeId(null);
    }
    appendAudit('mfa_totp_enabled', 'profile', currentUser?.id || '', {}, currentUser?.email || '');
    return { success: true };
  };

  const unenrollMfaFactor = async (factorId) => {
    if (currentUser?.isPlatformAdmin) return {success:false,error:'บัญชีผู้ดูแลต้องคงการยืนยันสองขั้นตอนไว้'};
    const supabase = getSupabaseClient();
    if (!supabase) return { success: false, error: 'ไม่พบการเชื่อมต่อคลาวด์' };
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) return { success: false, error: error.message };
    appendAudit('mfa_totp_disabled', 'profile', currentUser?.id || '', {}, currentUser?.email || '');
    return { success: true };
  };

  const changePassword = async ({ currentPassword, newPassword }) => {
    if (!currentUser || session?.mode === 'demo') {
      return { success: false, error: 'ไม่สามารถเปลี่ยนรหัสผ่านในโหมดร้านตัวอย่างได้' };
    }
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร' };
    }

    if (currentUser.authProvider === 'supabase') {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) return { success: false, error: error.message };
        return { success: true };
      }
    }

    const ok = await verifySecret(currentPassword, currentUser.passwordHash, `pw_${currentUser.email}`);
    if (!ok) return { success: false, error: 'รหัสผ่านเดิมไม่ถูกต้อง' };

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
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: window.location.origin,
        });
        if (error) return { success: false, error: 'ส่งอีเมลไม่ได้ กรุณาลองอีกครั้งภายหลัง' };
        return {
          success: true,
          message: 'หากอีเมลนี้ลงทะเบียนบนระบบคลาวด์ไว้ ลิงก์ตั้งรหัสผ่านใหม่ถูกส่งไปแล้ว',
        };
      } catch {
        // fall through
      }
    }
    return {
      success: true,
      message: 'โหมดใช้งานในเครื่องยังไม่ได้เชื่อมระบบส่งอีเมล กรุณาเชื่อมต่อ Supabase Auth ในหน้าตั้งค่าคลาวด์',
    };
  };

  // --------------------------------------------------------------------------
  // Demo Mode & Store Creation (Cloud-Backed when Supabase Authenticated)
  // --------------------------------------------------------------------------
  const enterDemoMode = (role = ROLES.STORE_OWNER) => {
    setSession({
      mode: 'demo',
      authProvider: 'demo',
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

  const createStore = async ({
    name,
    storeType = 'grocery',
    setupMethod = 'starter_pack',
    importLegacy = false,
  }) => {
    if (!currentUser || session?.mode === 'demo') {
      return { success: false, error: 'กรุณาเข้าสู่ระบบก่อนสร้างร้านค้า' };
    }
    const cleanName = String(name || '').trim();
    if (!cleanName) return { success: false, error: 'กรุณาตั้งชื่อร้านค้า' };

    const slug = slugifyStoreName(cleanName);
    let newStoreId = importLegacy
      ? 'store_legacy'
      : 'store_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    let cloudBacked = false;

    if (currentUser.authProvider === 'supabase') {
      const cloudRes = await createCloudStore({
        userId: currentUser.id,
        name: cleanName,
        slug,
        storeType,
        email: currentUser.email,
        fullName: currentUser.fullName,
      });
      if (cloudRes.ok && cloudRes.store?.id) {
        newStoreId = cloudRes.store.id;
        cloudBacked = true;
        // If owner explicitly chose starter_pack on a new cloud store, seed real UUID rows into Supabase once
        // so EVERY device immediately sees the exact same catalog!
        if (setupMethod === 'starter_pack' && !importLegacy) {
          const seededStarter = INITIAL_PRODUCTS.map((p) => ({
            ...p,
            id: createUuid(),
          }));
          await upsertCloudStoreProductsBatch(newStoreId, seededStarter).catch(() => {});
        }
      } else {
        return {
          success: false,
          error: 'บันทึกร้านบนคลาวด์ไม่ได้ ลองเช็กอินเทอร์เน็ตแล้วกดอีกครั้ง หากยังติดขัดให้กดแจ้งปัญหา',
        };
      }
    }

    const newStore = {
      id: newStoreId,
      ownerId: currentUser.id,
      name: cleanName,
      slug,
      storeType,
      setupMethod,
      isDemo: false,
      cloudBacked,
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
    setSession((prev) => ({ ...prev, activeStoreId: newStoreId }));
    appendAudit('store_created', 'store', newStoreId, { storeType, cloudBacked }, currentUser.email);

    return { success: true, store: newStore };
  };

  const switchActiveStore = (storeId) => {
    if (!userStores.some((s) => s.id === storeId)) return false;
    setSession((prev) => ({ ...prev, activeStoreId: storeId }));
    return true;
  };

  const updateStoreMeta = (storeId, patch) => {
    if (!storeId || storeId === 'store_demo') return false;
    const target = userStores.find((s) => s.id === storeId);
    if (!target) return false;
    setStores((prev) =>
      prev.map((s) => (s.id === storeId ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s))
    );
    if (target.cloudBacked) {
      updateCloudStoreMeta(storeId, patch).catch(() => {});
    }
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
        error: 'ช่วงทดลองรองรับสูงสุด 5 สาขาต่อร้าน',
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
    if (!currentUser || currentUser.authProvider === 'supabase' || session?.mode === 'demo') return false;
    const uid = currentUser.id;
    setUsers((prev) => prev.filter((u) => u.id !== uid));
    setStores((prev) => prev.filter((s) => s.ownerId !== uid));
    setSession(null);
    appendAudit('account_deleted', 'profile', uid, {}, currentUser.email);
    return true;
  };

  // STRICTLY DEV/STAGING ONLY: Never executable or bundled in Production!
  const seedQaAccounts = async () => {
    if (!ALLOW_QA_ACCOUNTS) {
      return { success: false, error: 'บัญชีทดสอบปิดใช้งานในสภาพแวดล้อมจริง (Production)' };
    }
    const mod = await import('../data/qaAccounts');
    const { users: qaUsers, stores: qaStores } = await mod.buildQaSeedRecords();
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
          phone: '',
          lineId: '',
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
      actualMrrBaht: 0,
      dataScope: authMode === 'cloud_supabase' ? 'คลาวด์ + เครื่องนี้' : 'เฉพาะข้อมูลในเบราว์เซอร์นี้',
    };
  }, [users, stores, authMode]);

  return (
    <AuthContext.Provider
      value={{
        session,
        currentUser,
        authMode,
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
        signOutAllDevices,
        getMfaStatus,
        enrollMfaTotp,
        verifyMfaTotp,
        unenrollMfaFactor,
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
