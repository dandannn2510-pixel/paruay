import { defineConfig } from 'vite';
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
export default defineConfig(({ mode }) => ({
  plugins: [stripQaAccountsInProduction(mode), react(), basicSsl()],
  server: {
    host: true,
  },
}));
