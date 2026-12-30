import { AdminVerification } from './components/AdminVerification';
import React, { useEffect, useState, lazy, Suspense } from 'react';
import {
  ShoppingCart,
  LayoutDashboard,
  Package,
  PlusCircle,
  Layers,
  Tag,
  FileText,
  Settings,
  Volume2,
  VolumeX,
  Menu,
  X,
  ChevronRight,
  Smartphone,
  Database,
  MessageSquareText,
  Users,
  Store,
  Shield,
  LogOut,
  Wifi,
  WifiOff,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  Calculator,
  BookOpen,
} from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { useStore } from './context/StoreContext';
import { canAccessView, ROLE_LABELS_TH, ROLES } from './utils/rbac';
import { playClickSound } from './utils/sound';

// Core eager views for instant first paint
import { LandingView } from './views/LandingView';
import { AuthView } from './views/AuthView';
import { OnboardingView } from './views/OnboardingView';
import { PosView } from './views/PosView';
import { GettingStartedBanner, InteractiveGuideModal } from './components/FirstRunGuide';
import { FloatingFeedbackButton } from './components/FloatingFeedbackButton';

// Code-split secondary views to shrink main bundle size
const DashboardView = lazy(() => import('./views/DashboardView').then((m) => ({ default: m.DashboardView })));
const InventoryView = lazy(() => import('./views/InventoryView').then((m) => ({ default: m.InventoryView })));
const RestockView = lazy(() => import('./views/RestockView').then((m) => ({ default: m.RestockView })));
const StockAuditView = lazy(() => import('./views/StockAuditView').then((m) => ({ default: m.StockAuditView })));
const ProductsView = lazy(() => import('./views/ProductsView').then((m) => ({ default: m.ProductsView })));
const ProductHubView = lazy(() => import('./views/ProductHubView').then((m) => ({ default: m.ProductHubView })));
const ReportsView = lazy(() => import('./views/ReportsView').then((m) => ({ default: m.ReportsView })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));
const MobileScannerView = lazy(() => import('./views/MobileScannerView').then((m) => ({ default: m.MobileScannerView })));
const AssistantView = lazy(() => import('./views/AssistantView').then((m) => ({ default: m.AssistantView })));
const CustomersView = lazy(() => import('./views/CustomersView').then((m) => ({ default: m.CustomersView })));
const OnlineStoreManageView = lazy(() => import('./views/OnlineShopView').then((m) => ({ default: m.OnlineStoreManageView })));
const PublicOnlineShopView = lazy(() => import('./views/OnlineShopView').then((m) => ({ default: m.PublicOnlineShopView })));
const FreeToolsView = lazy(() => import('./views/FreeToolsView').then((m) => ({ default: m.FreeToolsView })));
const HelpCenterView = lazy(() => import('./views/HelpCenterView').then((m) => ({ default: m.HelpCenterView })));
import { FeedbackView } from './views/FeedbackView';
const SuperAdminView = lazy(() => import('./views/SuperAdminView').then((m) => ({ default: m.SuperAdminView })));

function parseInitialRoute() {
  if (typeof window === 'undefined') return { publicPage: 'landing', appView: 'pos', pairCode: '', shopSlug: '', toolId: '' };
  const params = new URLSearchParams(window.location.search);
  const path = window.location.pathname || '/';

  // Support /shop/:slug or ?shop=slug
  const shopPathMatch = path.match(/^\/shop\/([^/]+)/);
  const shopSlug = params.get('shop') || (shopPathMatch ? decodeURIComponent(shopPathMatch[1]) : '');
  if (shopSlug) {
    return { publicPage: 'shop', appView: 'pos', pairCode: '', shopSlug, toolId: '' };
  }

  // Support /tools/:tool or ?view=tools
  const toolPathMatch = path.match(/^\/tools(?:\/([^/]+))?/);
  if (params.get('view') === 'tools' || toolPathMatch) {
    return {
      publicPage: 'tools',
      appView: 'pos',
      pairCode: '',
      shopSlug: '',
      toolId: params.get('tool') || toolPathMatch?.[1] || 'barcode-lookup',
    };
  }

  if (path === '/signup' || path === '/login') {
    return { publicPage: path.slice(1), appView: 'pos', pairCode: '', shopSlug: '', toolId: '' };
  }
  if (params.get('view') === 'help' || path === '/manual' || path === '/help') {
    return { publicPage: 'help', appView: 'pos', pairCode: '', shopSlug: '', toolId: '' };
  }

  if (params.get('view') === 'feedback' || path === '/feedback') {
    return { publicPage: 'feedback', appView: 'pos', pairCode: '', shopSlug: '', toolId: '' };
  }

  if (params.get('mode') === 'scanner' || params.has('scanner') || params.has('pair')) {
    return {
      publicPage: 'scanner_direct',
      appView: 'mobileScanner',
      pairCode: params.get('pair') || '',
      shopSlug: '',
      toolId: '',
    };
  }

  return {
    publicPage: 'landing',
    appView: params.get('view') || 'pos',
    pairCode: '',
    shopSlug: '',
    toolId: '',
  };
}

function ViewFallback() {
  return (
    <div className="view-loading-skeleton">
      <div className="skeleton-bar" />
      <div className="skeleton-grid">
        <div className="skeleton-card" />
        <div className="skeleton-card" />
        <div className="skeleton-card" />
      </div>
    </div>
  );
}

export default function App() {
  const initial = parseInitialRoute();
  const {
    currentUser,
    activeStore,
    userStores,
    isAuthenticated,
    isDemoMode,
    needsOnboarding,
    enterDemoMode,
    switchActiveStore,
    signOut,
  } = useAuth();
  const {
    settings,
    setSettings,
    userRole,
    setUserRole,
    isOnline,
    cloudSyncStatus,
    lastSyncError,
    pendingSyncCount,
    triggerSyncNow,
    resetDemoStore,
  } = useStore();

  const [publicPage, setPublicPage] = useState(initial.publicPage); // 'landing' | 'login' | 'signup' | 'tools' | 'help' | 'shop' | 'scanner_direct'
  const [publicShopSlug, setPublicShopSlug] = useState(initial.shopSlug);
  const [publicToolId, setPublicToolId] = useState(initial.toolId);
  const [currentView, setCurrentView] = useState(initial.appView);
  const [isMenuDrawerOpen, setIsMenuDrawerOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);

  const [feedbackOrigin, setFeedbackOrigin] = useState({ name: '' });
  useEffect(() => {
    const restore = e => {
      setPublicPage(e.state?.page || parseInitialRoute().publicPage);
      setIsMenuDrawerOpen(false);
      document.body.scrollTop = 0;
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const visit = (page, path) => {
    window.history.replaceState({ page: publicPage, fromApp: window.history.state?.fromApp }, '', window.location.href);
    window.history.pushState({ page, fromApp: true }, '', path);
    setPublicPage(page);
    document.body.scrollTop = 0;
  };
  const openFeedback = () => {
    const name = ['help','tools','shop'].includes(publicPage) ? publicPage
      : needsOnboarding ? 'onboarding' : isAuthenticated ? (canAccessView(userRole,currentView,currentUser?.isPlatformAdmin) ? currentView : 'pos') : 'public_' + publicPage;
    setFeedbackOrigin({ name });
    visit('feedback', '/feedback');
    window.scrollTo(0, 0);
  };
  const returnHome = () => {
    window.history.replaceState({}, '', '/');
    document.body.scrollTop = 0;
    setPublicPage('landing');
    window.scrollTo(0, 0);
  };
  const openManual = () => {
    setIsMenuDrawerOpen(false);
    visit('help', '/manual');
    window.scrollTo(0, 0);
  };
  const reportButton = <FloatingFeedbackButton onClick={openFeedback} />;

  // 1. Standalone Public Routes (Accessible WITHOUT login)
  if (publicPage === 'scanner_direct') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <MobileScannerView
          initialPairCode={initial.pairCode}
          onExit={() => setPublicPage('landing')}
        />
      </Suspense>
    );
  }

  if (publicPage === 'shop' && publicShopSlug) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <PublicOnlineShopView
          slug={publicShopSlug}
          onBack={() => {
            setPublicShopSlug('');
            returnHome();
          }}
        />
        {reportButton}
      </Suspense>
    );
  }

  if (publicPage === 'tools') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <FreeToolsView
          initialTool={publicToolId}
          onBack={() => setPublicPage('landing')}
          onStartSignup={() => visit('signup', '/signup')}
        />
        {reportButton}
      </Suspense>
    );
  }

  if (publicPage === 'feedback') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <FeedbackView
          onBack={() => window.history.state?.fromApp ? window.history.back() : returnHome()}
          currentViewName={feedbackOrigin.name}
          standalone
        />
      </Suspense>
    );
  }

  if (publicPage === 'help') {
    return (
      <Suspense fallback={<ViewFallback />}>
        <HelpCenterView
          onBack={() => window.history.state?.fromApp ? window.history.back() : returnHome()}
          onStartSignup={!isAuthenticated || isDemoMode ? () => visit('signup', '/signup') : null}
          onOpenFeedback={openFeedback}
        />
      </Suspense>
    );
  }

  // A saved demo session must not intercept a direct sign-up or sign-in link.
  const authLink = publicPage === 'login' || publicPage === 'signup';
  if (!isAuthenticated || (isDemoMode && authLink)) {
    if (authLink) {
      return (
        <>
        <AuthView
          initialMode={publicPage}
          onBack={returnHome}
          onEnterDemo={() => {
            returnHome();
            enterDemoMode(ROLES.STORE_OWNER);
            setCurrentView('pos');
          }}
        />
        {reportButton}</>
      );
    }

    return (
      <>
        <LandingView
          onStartSignup={() => visit('signup', '/signup')}
          onStartLogin={() => visit('login', '/login')}
          onEnterDemo={() => {
            returnHome();
            enterDemoMode(ROLES.STORE_OWNER);
            setCurrentView('pos');
          }}
          onOpenTools={() => {
            setPublicToolId('barcode-lookup');
            setPublicPage('tools');
          }}
          onOpenHelp={openManual}
          onOpenFeedback={openFeedback}
          onOpenPublicShop={(slug) => {
            setPublicShopSlug(slug);
            setPublicPage('shop');
          }}
        />
      </>
    );
  }

  // 3. Authenticated User without a Store -> 4-Step Store Onboarding
  if (currentUser?.needsAdminMfa) return <AdminVerification key={currentUser.id} />;
  if (needsOnboarding && currentUser?.isPlatformAdmin && currentView !== 'onboarding') {
    return <Suspense fallback={<ViewFallback />}>
      <div className="admin-standalone">
        <button type="button" onClick={() => setCurrentView('onboarding')}>สร้างร้าน</button>
        <button type="button" onClick={signOut}>ออกจากระบบ</button>
      </div>
      <SuperAdminView />
    </Suspense>;
  }
  if (needsOnboarding) {
    return (
      <>
      <OnboardingView
        onComplete={({ setupMethod }) => {
          if (setupMethod === 'product_hub' || setupMethod === 'import_excel') {
            setCurrentView('productHub');
          } else {
            setCurrentView('pos');
          }
          setIsGuideModalOpen(true);
        }}
      />
      {reportButton}</>
    );
  }

  // 4. Authenticated Workspace (Real Store OR Isolated Demo Store)
  const allMenuItems = [
    { id: 'pos', label: 'หน้าขายสินค้า', desc: 'คิดเงินและสแกนบาร์โค้ด', icon: ShoppingCart, group: 'ขายหน้าร้าน' },
    { id: 'mobileScanner', label: 'ปืนสแกนมือถือ', desc: 'สแกนไร้สายส่งเข้าจอขาย', icon: Smartphone, group: 'ขายหน้าร้าน' },
    { id: 'dashboard', label: 'ภาพรวมร้าน', desc: 'ยอดขาย กำไร ของใกล้หมด', icon: LayoutDashboard, group: 'เจ้าของร้าน' },
    { id: 'reports', label: 'รายงานและปิดกะ', desc: 'กำไร ค่าใช้จ่าย นับเงินกะ', icon: FileText, group: 'เจ้าของร้าน' },
    { id: 'assistant', label: 'ผู้ช่วยพารวย', desc: 'ถามยอดขายและของควรสั่งเพิ่ม', icon: MessageSquareText, group: 'เจ้าของร้าน' },
    { id: 'inventory', label: 'คลังและสต็อก', desc: 'ดูยอดคงเหลือและปรับราคา', icon: Package, group: 'สินค้าและสต็อก' },
    { id: 'restock', label: 'รับของเข้า', desc: 'เติมสต็อกและคำนวณต้นทุน', icon: PlusCircle, group: 'สินค้าและสต็อก' },
    { id: 'stockAudit', label: 'ตรวจนับสินค้า', desc: 'นับของจริงและปรับยอด', icon: Layers, group: 'สินค้าและสต็อก' },
    { id: 'products', label: 'รายการสินค้า', desc: 'เพิ่ม แก้ไข พิมพ์บาร์โค้ด', icon: Tag, group: 'สินค้าและสต็อก' },
    { id: 'productHub', label: 'คลังสินค้ากลาง', desc: 'ค้นหาบาร์โค้ดและนำเข้า CSV', icon: Database, group: 'สินค้าและสต็อก' },
    { id: 'onlineStore', label: 'หน้าร้านออนไลน์', desc: 'ลิงก์สั่งของล่วงหน้าและ QR', icon: Store, group: 'เติบโตและลูกค้า' },
    { id: 'customers', label: 'ลูกค้าและแต้ม', desc: 'สมาชิก สะสมแต้ม โปรโมชั่น', icon: Users, group: 'เติบโตและลูกค้า' },
    { id: 'settings', label: 'ตั้งค่าร้าน', desc: 'QR พนักงาน สำรองข้อมูล', icon: Settings, group: 'ระบบ' },
    { id: 'feedback', label: 'แจ้งปัญหา', desc: 'แจ้งบั๊กหรือเสนอความคิดเห็น', icon: MessageSquareText, group: 'ระบบ' },
    ...(currentUser?.isPlatformAdmin
      ? [{ id: 'superAdmin', label: 'ศูนย์แอดมิน', desc: 'ภาพรวมผู้ใช้ ร้านค้า และแจ้งปัญหา', icon: Shield, group: 'ระบบ' }]
      : []),
  ];

  // RBAC Menu Filtering
  const visibleMenuItems = allMenuItems.filter((item) =>
    canAccessView(userRole, item.id, currentUser?.isPlatformAdmin)
  );

  // Enforce RBAC on active view
  const safeView = canAccessView(userRole, currentView, currentUser?.isPlatformAdmin)
    ? currentView
    : visibleMenuItems[0]?.id || 'pos';

  const handleNavClick = (viewId) => {
    if (!canAccessView(userRole, viewId, currentUser?.isPlatformAdmin)) return;
    if (viewId === 'feedback') {
      setIsMenuDrawerOpen(false);
      openFeedback();
      return;
    }
    playClickSound();
    document.querySelector('.app-main-content')?.scrollTo(0, 0);
    setCurrentView(viewId);
    setIsMenuDrawerOpen(false);
  };

  return (
    <div className="app-container">
      {/* Isolated Demo Mode Banner */}
      {!isDemoMode && (
        <div className="beta-status">
          <strong>รุ่นทดลองฟรี</strong>
          <span>ใช้ติดขัดตรงไหน กดแจ้งปัญหาได้เลย</span>
        </div>
      )}
      {isDemoMode && (
        <div className="demo-top-banner" role="status">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="demo-banner-tag">ร้านตัวอย่าง</span>
            <span className="hide-on-mobile">ลองขายได้ฟรี บิลนี้แยกจากร้านจริง</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => { if (window.confirm('ล้างข้อมูลที่ลองทำในร้านตัวอย่าง แล้วเริ่มใหม่หรือไม่?')) resetDemoStore(); }}
            >
              <RotateCcw size={13} />
              <span>เริ่มทดลองใหม่</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => {
                window.history.replaceState({}, '', '/signup');
                signOut();
              }}
            >
              สร้างร้านฟรี
            </button>
          </div>
        </div>
      )}

      {/* Top Application Header */}
      <header className="app-header">
        <div className="header-left-group">
          <button
            type="button"
            className="icon-tool-btn hide-on-mobile"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? 'ขยายแถบเมนูซ้าย' : 'ย่อแถบเมนูซ้าย'}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          <div className="header-brand" onClick={() => handleNavClick('pos')}>
            <img src="/logo.png" alt="พารวย" className="brand-logo-img" />
            <div className="brand-titles">
              <h1 className="brand-name">{isDemoMode ? 'พารวย' : activeStore?.name || settings.shopName || 'พารวย'}</h1>
              <span className="brand-tagline">
                {ROLE_LABELS_TH[userRole] || 'เจ้าของร้าน'}
              </span>
            </div>
          </div>

          <span className="header-page-title">
            {visibleMenuItems.find((m) => m.id === safeView)?.label || 'หน้าขายสินค้า'}
          </span>

          {userStores.length > 1 && !isDemoMode && (
            <select
              className="form-control form-control-sm hide-on-mobile"
              style={{ width: 'auto', maxWidth: '180px' }}
              value={activeStore?.id || ''}
              onChange={(e) => switchActiveStore(e.target.value)}
              aria-label="สลับร้านค้า"
            >
              {userStores.map((st) => (
                <option key={st.id} value={st.id}>{st.name}</option>
              ))}
            </select>
          )}
        </div>

        <div className="header-right-badges">
          <FloatingFeedbackButton compact onClick={openFeedback} />
          {/* Online / Cloud Sync Status Button (click to sync immediately across devices) */}
          <button
            type="button"
            className={`sync-pill ${isOnline && cloudSyncStatus !== 'attention' ? 'online' : 'offline'}`}
            onClick={() => triggerSyncNow()}
            title={
              !isOnline
                ? 'กำลังทำงานออฟไลน์ (บันทึกในเครื่อง)'
                : lastSyncError
                ? `ซิงก์มีปัญหา: ${lastSyncError} — แตะเพื่อลองซิงก์ใหม่`
                : 'แตะเพื่อดึงข้อมูลล่าสุดจากคลาวด์ทันที'
            }
            style={{ cursor: 'pointer', border: 'none' }}
          >
            {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span className={pendingSyncCount || cloudSyncStatus === 'attention' ? '' : 'hide-on-mobile'}>
              {!isOnline
                ? 'ออฟไลน์'
                : cloudSyncStatus === 'syncing'
                ? 'กำลังซิงก์...'
                : cloudSyncStatus === 'attention'
                ? 'แตะซิงก์ใหม่'
                : pendingSyncCount > 0
                ? `รอซิงก์ ${pendingSyncCount}`
                : activeStore?.cloudBacked
                ? cloudSyncStatus === 'connected' ? 'เชื่อมคลาวด์แล้ว' : 'กำลังตรวจสอบ'
                : 'พร้อมขาย'}
            </span>
          </button>

          {/* Quick Guide / Walkthrough Button */}
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() => setIsGuideModalOpen(true)}
            title="ดูวิธีใช้งานพารวยทีละขั้นตอน"
          >
            <BookOpen size={15} />
            <span className="hide-on-mobile">วิธีใช้</span>
          </button>

          {/* Sound Toggle */}
          <button
            type="button"
            className="icon-tool-btn"
            onClick={() => setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
            title={settings.soundEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
          >
            {settings.soundEnabled ? <Volume2 size={18} className="text-primary" /> : <VolumeX size={18} className="text-muted" />}
          </button>

          {/* Demo Role Switcher ONLY in Demo Mode (real stores enforce member role strictly!) */}
          {isDemoMode && (
            <select
              className="form-control form-control-sm hide-on-mobile"
              style={{ width: 'auto' }}
              value={userRole}
              onChange={(e) => setUserRole(e.target.value)}
              aria-label="ลองใช้ในมุมมองพนักงาน"
            >
              <option value={ROLES.STORE_OWNER}>มุมมอง: เจ้าของร้าน</option>
              <option value={ROLES.STORE_MANAGER}>มุมมอง: ผู้จัดการ</option>
              <option value={ROLES.CASHIER}>มุมมอง: พนักงานขาย</option>
              <option value={ROLES.STOCK_STAFF}>มุมมอง: พนักงานสต็อก</option>
            </select>
          )}

          <button
            type="button"
            className="btn-header-menu hide-on-desktop"
            onClick={() => setIsMenuDrawerOpen(true)}
            title="เปิดแถบเมนู"
          >
            <Menu size={20} />
            <span className="hide-on-mobile">เมนู</span>
          </button>

          <button
            type="button"
            className="icon-tool-btn"
            onClick={() => {
              signOut();
              setPublicPage('landing');
            }}
            title={isDemoMode ? 'ออกจากร้านตัวอย่าง' : 'ออกจากระบบ'}
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {/* Workspace Body: Collapsible Desktop Left Sidebar + Main View */}
      <div className="app-workspace-shell">
        <aside className={`desktop-sidebar ${sidebarCollapsed ? 'collapsed' : ''}`} aria-label="เมนูร้านค้า">
          <nav className="sidebar-nav-list">
            {visibleMenuItems.map((item, index) => {
              const Icon = item.icon;
              const isActive = safeView === item.id;
              return (
                <button
                  key={item.id}
                  data-group-start={index > 0 && visibleMenuItems[index-1].group !== item.group || undefined}
                  type="button"
                  className={`sidebar-nav-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={item.label}
                >
                  <Icon size={18} className="shrink-0" />
                  {!sidebarCollapsed && <span className="sidebar-nav-label">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-bottom-links">
            <button
              type="button"
              className="sidebar-nav-btn"
              onClick={() => { setPublicToolId('barcode-lookup'); setPublicPage('tools'); }}
              title="เครื่องมือฟรี"
            >
              <Calculator size={18} className="shrink-0" />
              {!sidebarCollapsed && <span className="sidebar-nav-label">เครื่องมือฟรี</span>}
            </button>
            <button
              type="button"
              className="sidebar-nav-btn"
              onClick={openManual}
              title="คู่มือใช้งาน"
            >
              <BookOpen size={18} className="shrink-0" />
              {!sidebarCollapsed && <span className="sidebar-nav-label">คู่มือใช้งาน</span>}
            </button>
          </div>
        </aside>

        <main className="app-main-content">
          {!isDemoMode && (pendingSyncCount > 0 || lastSyncError) && safeView !== 'mobileScanner' && (
            <div
              role="alert"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                padding: '0.6rem 1rem',
                background: lastSyncError ? '#FEF2F2' : '#FFFBEB',
                borderBottom: `1px solid ${lastSyncError ? '#FECACA' : '#FDE68A'}`,
                color: lastSyncError ? '#991B1B' : '#92400E',
                fontSize: '0.84rem',
              }}
            >
              <span>
                {pendingSyncCount > 0
                  ? `มีรายการขาย/การแก้ไขรอส่งขึ้นคลาวด์ ${pendingSyncCount} รายการ — อย่าล้างข้อมูลเบราว์เซอร์จนกว่าจะส่งครบ`
                  : `บันทึกหรือซิงก์ขึ้นคลาวด์ไม่สำเร็จ: ${lastSyncError}`}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => triggerSyncNow()}
              >
                ซิงก์ตอนนี้
              </button>
            </div>
          )}
          {safeView === 'dashboard' && (
            <GettingStartedBanner
              onNavigate={handleNavClick}
              onOpenTour={() => setIsGuideModalOpen(true)}
            />
          )}
          <Suspense fallback={<ViewFallback />}>
            {safeView === 'pos' && <PosView />}
            {safeView === 'mobileScanner' && (
              <MobileScannerView initialPairCode={initial.pairCode} onExit={() => handleNavClick('pos')} />
            )}
            {safeView === 'dashboard' && <DashboardView onNavigate={handleNavClick} />}
            {safeView === 'inventory' && <InventoryView onNavigate={handleNavClick} />}
            {safeView === 'restock' && <RestockView onNavigate={handleNavClick} />}
            {safeView === 'stockAudit' && <StockAuditView />}
            {safeView === 'products' && <ProductsView />}
            {safeView === 'productHub' && <ProductHubView />}
            {safeView === 'reports' && <ReportsView />}
            {safeView === 'assistant' && <AssistantView onNavigate={handleNavClick} />}
            {safeView === 'customers' && <CustomersView />}
            {safeView === 'onlineStore' && (
              <OnlineStoreManageView
                onPreviewShop={(slug) => {
                  setPublicShopSlug(slug);
                  setPublicPage('shop');
                }}
              />
            )}
            {safeView === 'settings' && <SettingsView onOpenFeedback={() => handleNavClick('feedback')} />}
            {safeView === 'feedback' && (
              <FeedbackView
                onBack={() => handleNavClick('pos')}
                currentViewName=""
                standalone={false}
              />
            )}
            {safeView === 'superAdmin' && <SuperAdminView />}
          </Suspense>
        </main>
      </div>

      {/* Floating Feedback Button (hidden inside full-screen camera scanner & feedback page itself) */}


      {/* Interactive 5-Step Walkthrough Modal */}
      <InteractiveGuideModal
        isOpen={isGuideModalOpen}
        onClose={() => setIsGuideModalOpen(false)}
        onNavigate={handleNavClick}
      />

      {/* Mobile Slide-Out Drawer Menu */}
      {isMenuDrawerOpen && (
        <div className="drawer-overlay" onClick={() => setIsMenuDrawerOpen(false)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-brand">
                <img src="/logo.png" alt="พารวย" className="drawer-logo-img" />
                <div>
                  <h3 className="drawer-shop-name">{activeStore?.name || 'พารวย'}</h3>
                  <p className="drawer-tagline">{ROLE_LABELS_TH[userRole] || 'เจ้าของร้าน'}</p>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setIsMenuDrawerOpen(false)} aria-label="ปิดเมนู">
                <X size={20} />
              </button>
            </div>

            <div className="drawer-menu-list">
              <button type="button" className="drawer-menu-item" onClick={openManual}><BookOpen size={18} /> คู่มือใช้งาน</button>
              {visibleMenuItems.map((item) => {
                const Icon = item.icon;
                const isActive = safeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`drawer-menu-item ${isActive ? 'active' : ''}`}
                    onClick={() => handleNavClick(item.id)}
                  >
                    <div className={`item-icon-wrap ${isActive ? 'primary-wrap' : ''}`}>
                      <Icon size={18} />
                    </div>
                    <div className="item-text-wrap">
                      <span className="item-title">{item.label}</span>
                      <span className="item-desc">{item.desc}</span>
                    </div>
                    <ChevronRight size={16} className="text-muted" />
                  </button>
                );
              })}
            </div>

            <div className="drawer-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm w-full"
                onClick={() => {
                  setIsMenuDrawerOpen(false);
                  signOut();
                  setPublicPage('landing');
                }}
              >
                <LogOut size={15} />
                <span>{isDemoMode ? 'ออกจากร้านตัวอย่าง' : 'ออกจากระบบ'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
