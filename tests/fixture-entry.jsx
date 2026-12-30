import React from 'react';
import {createRoot} from 'react-dom/client';
import {AuthProvider,useAuth} from '../src/context/AuthContext.jsx';
import {StoreProvider,useStore} from '../src/context/StoreContext.jsx';
import {OnboardingView} from '../src/views/OnboardingView.jsx';

function Probe(){
  window.auth=useAuth();
  window.shop=useStore();
  return window.auth.currentUser ? null : <OnboardingView />;
}
createRoot(document.body).render(<AuthProvider><StoreProvider><Probe /></StoreProvider></AuthProvider>);