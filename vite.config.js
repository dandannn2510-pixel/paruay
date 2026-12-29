import { defineConfig, loadEnv } from 'vite';
import { browserProject } from './production-site.js';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

const VIRTUAL_EMPTY_QA_ID = '\0paruay-empty-qa-accounts';

function stripQaAccountsInProduction(mode) {
  const allowQa = mode !== 'production' || process.env.VITE_ENABLE_QA_ACCOUNTS === 'true';
  return {
    name: 'paruay-strip-qa-accounts-prod',
    enforce: 'pre',
    resolveId(source) {
      if (!allowQa && /(?:^|\/)qaAccounts(?:\.js)?$/.test(source)) {
        return VIRTUAL_EMPTY_QA_ID;
      }
      return null;
    },
    load(id) {
      if (id === VIRTUAL_EMPTY_QA_ID) {
        return 'export const QA_DEFAULT_PASSWORD = ""; export const QA_ACCOUNTS = []; export const QA_STORE_NAME = ""; export const QA_STORE_ID = "";';
      }
      return null;
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const {url, key} = browserProject({...process.env, ...loadEnv(mode, process.cwd())});
  return {
    define: url && key ? {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(url),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(key),
    } : {},
    plugins: [stripQaAccountsInProduction(mode), react(), basicSsl()],
    server: { host: true },
  };
});
