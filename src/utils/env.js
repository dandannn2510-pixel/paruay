/**
 * env.js
 * Strict Environment Separation: Development | Staging | Production
 *
 * SECURITY RULE:
 *   QA test accounts and test passwords MUST NEVER be enabled or bundled in Production.
 *   In `vite build` (Production), `import.meta.env.DEV` is statically replaced with `false`,
 *   allowing dead-code elimination to completely exclude `qaAccounts.js` from the bundle.
 */

export const IS_DEV = Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

export const IS_STAGING = Boolean(
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_ENV === 'staging'
);

export const ALLOW_QA_ACCOUNTS = Boolean(
  typeof import.meta !== 'undefined' &&
    (import.meta.env?.DEV === true || import.meta.env?.VITE_ENABLE_QA_ACCOUNTS === 'true')
);

export const APP_ENV = IS_DEV ? 'development' : IS_STAGING ? 'staging' : 'production';
