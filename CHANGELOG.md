# Changelog — PARUAY POS (พารวย)

## [2.0.0] — Multi-Tenant Retail SaaS Platform Upgrade

### Security & Critical Bug Fixes
- **Fixed:** Runtime crash in `SettingsView.jsx` caused by missing `React, { useState, useRef }` imports.
- **Fixed:** Removed hardcoded Gemini API key (`CENTRAL_DEFAULT_KEY`) from `src/utils/aiVisionScanner.js` and hardcoded Supabase credentials from `src/utils/supabase.js`.
- **Fixed:** Updated `.gitignore` to exclude `.env`, `.env.local`, `.env.production`, `.env.development` while preserving `.env.example`.
- **Fixed:** Resolved React Rules-of-Hooks violations across modals (`ProductEditModal`, `PaymentModal`, `WeightCalculatorModal`, `EasyAddProductModal`, `TwoShotAddProductModal`, `UnregisteredItemModal`, `ReceiptModal`).
- **Fixed:** Replaced plain-text PIN comparison with Web Crypto SHA-256 salted PIN hashing (`src/utils/crypto.js`).

### Database, Financial Accuracy & Offline-First
- **Added:** Integer Satang monetary arithmetic engine (`src/utils/money.js`) eliminating floating-point drift, plus `Asia/Bangkok` timezone date utilities.
- **Added:** IndexedDB Local-First persistence (`src/services/localDb.js`) and Offline Sync Queue with Idempotency Keys, retry, and conflict detection (`src/services/syncEngine.js`).
- **Added:** Full Multi-Tenant PostgreSQL/Supabase migration (`migrations/001_multi_tenant_saas.sql`) with Row Level Security (RLS), atomic `record_sale_atomic()` RPC, and rollback script.
- **Added:** Vercel keep-alive endpoint (`api/keepalive.js` + `vercel.json`) to prevent Supabase Free Tier 7-day auto-pause, plus database architecture guide addressing storage & sleep limits.

### SaaS Platform, Product Hub & Retail Features
- **Added:** Public Landing Page with honest copy, real system preview, Pricing (FREE / PRO / BUSINESS), FAQ, Legal drafts (Privacy Policy, Terms of Service), and isolated Demo Mode ("ร้านตัวอย่าง").
- **Added:** Multi-Tenant Authentication (Email + Supabase Auth integration + local isolated multi-store support), 4-step Store Onboarding (<3 min target), RBAC (5 roles), and Data Export/Delete account tools.
- **Added:** PARUAY Product Hub with GTIN-8/12/13/14 validation, 6-step Barcode Lookup Waterfall (including live Open Food Facts API with ODbL attribution), Community Submission & Moderation queue, CSV/JSON/TSV Bulk Import with Duplicate Detection & Undo.
- **Added:** Unified Base Unit & Conversion Rate inventory system (pack/single share one stock pool), Refunds/Void bills with reason, Split Payments, Operating Expenses (separate from stock purchases), Historical Cost Snapshot, and Smart Reorder recommendations.
- **Added:** PARUAY Smart Assistant (rule-based Thai retail Q&A backed by real store metrics).
- **Added:** 10 Free Public Retail Tools (no signup required, shareable URLs).
- **Added:** Public Online Storefront (`/shop/:slug`) with pickup pre-orders, stock reservation/release, and LINE contact.
- **Added:** Customer Loyalty & Promotions module, Subscription & Feature Flags, and Least-Privilege Super Admin console with Audit Log.
- **Added:** PWA Manifest (`public/manifest.json`), Service Worker (`public/sw.js`), SEO assets (`robots.txt`, `sitemap.xml`).

### Design System & Copy
- **Changed:** Upgraded visual identity to `#C62828` Primary Red / `#F7F8FA` Background / `#FFFFFF` Surface with IBM Plex Sans Thai + Inter typography, `tabular-nums` currency alignment, 44px+ touch targets, Lucide icons (removed emoji icons), and natural Thai retail copy.
