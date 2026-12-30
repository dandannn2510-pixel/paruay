import { LegalPage } from './views/LegalPage';
import React, { StrictMode, Component } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-thai/400.css';
import '@fontsource/ibm-plex-sans-thai/500.css';
import '@fontsource/ibm-plex-sans-thai/600.css';
import '@fontsource/ibm-plex-sans-thai/700.css';
import './index.css';
import './styles/paruay-pro.css';
import './styles/beta.css';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider } from './context/StoreContext';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('PARUAY ErrorBoundary caught:', error, errorInfo);
  }

  handleReload = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
            textAlign: 'center',
            background: '#F7F8FA',
            color: '#171717',
            fontFamily: "'IBM Plex Sans Thai', 'Inter', sans-serif",
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              padding: '2rem',
              borderRadius: '12px',
              border: '1px solid #E5E7EB',
              maxWidth: '420px',
              width: '100%',
            }}
          >
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem', color: '#C62828' }}>
              เกิดข้อผิดพลาดในการแสดงผล
            </h2>
            <p style={{ fontSize: '0.9rem', color: '#626873', marginBottom: '1.25rem' }}>
              ลองโหลดหน้าใหม่แล้วตรวจบิลล่าสุดก่อนคิดเงินซ้ำ หากยังพบปัญหา กรุณาแจ้งหน้าที่เกิดเหตุ
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                width: '100%',
                minHeight: '44px',
                background: '#C62828',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.95rem',
                cursor: 'pointer',
              }}
            >
              โหลดหน้าใหม่
            </button>
            <a href="/feedback" style={{display: "block", marginTop: 16}}>แจ้งปัญหา</a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Register PWA Service Worker for Offline-First capability
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      {['/privacy','/terms'].includes(location.pathname) ? <LegalPage/> : <AuthProvider>
        <StoreProvider>
          <App />
        </StoreProvider>
      </AuthProvider>}
    </ErrorBoundary>
  </StrictMode>
);

// One anonymous page load per document, outside React StrictMode.
async function recordVisit(){
  if(location.hostname!=='www.paruay.top'||navigator.doNotTrack==='1'||navigator.globalPrivacyControl||navigator.webdriver)return;
  try {
    if(localStorage.getItem('visit-opt-v1')!=='yes')return;
    const day=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    const key='paruay-visit-day';
    let visit=JSON.parse(localStorage.getItem(key)||'null');
    if(visit?.day!==day){
      visit={day,id:crypto.randomUUID()};
      localStorage.setItem(key,JSON.stringify(visit));
    }
    const {getSupabaseClient,getSupabaseConfig}=await import('./utils/supabase.js');
    if(getSupabaseConfig().url!==import.meta.env.VITE_SUPABASE_URL?.trim())return;
    await getSupabaseClient()?.rpc('visit_web',{p_device:visit.id});
  } catch { /* Metrics must never interrupt checkout. */ }
}
void recordVisit();
