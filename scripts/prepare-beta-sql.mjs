// Build one transaction for an existing 001–004 installation. No network calls.
// The recovery snapshot stays in this database and cannot be queried by the web app.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const name = 'paruay_before_beta_007';
const parts = readdirSync('migrations').filter(f=>/^00[567]_.*\.sql$/.test(f)).sort();
if (parts.length !== 3) throw Error('Expected migrations 005, 006, 007');
const source = parts.map(file => {
  const sql = readFileSync('migrations/'+file,'utf8').replace(/^\s*--[^\n]*/gm,'').trim();
  if (!sql.startsWith('BEGIN;') || !sql.endsWith('COMMIT;')) throw Error(file);
  return sql.slice(6,-7).trim();
}).join('\n\n');
const tx = `BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='25s';
SET LOCAL search_path = pg_catalog, public;
CREATE SCHEMA ${name};
REVOKE ALL ON SCHEMA ${name} FROM PUBLIC, anon, authenticated, service_role;
LOCK TABLE public.stores, public.profiles, public.store_products, public.sales, public.sale_items, public.inventory_movements, public.support_tickets IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE ${name}.table_meta AS SELECT relname,relacl,relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r';
CREATE TABLE ${name}.policy_meta AS SELECT * FROM pg_policies WHERE schemaname='public';
CREATE TABLE ${name}.routine_meta AS SELECT proname,proacl,pg_get_functiondef(oid) AS definition FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind='f' AND proname IN ('record_sale_atomic','is_platform_admin','admin_get_overview','admin_update_ticket','admin_list_tickets');
CREATE TABLE ${name}.column_meta AS SELECT table_name,column_name,numeric_precision,numeric_scale,data_type FROM information_schema.columns WHERE table_schema='public';
DO $backup$
DECLARE t text;
BEGIN
  IF to_regprocedure('public.admin_update_ticket(uuid,text,text)') IS NULL OR to_regprocedure('public.get_my_stores()') IS NULL THEN
    RAISE EXCEPTION 'Check migrations 003 and 004 first';
  END IF;
  IF EXISTS (SELECT FROM ${name}.column_meta WHERE (table_name,column_name) IN (('store_products','stock_quantity'),('inventory_movements','qty_base_delta'),('sale_items','qty_sold'),('sale_items','qty_base_deducted')) AND (data_type<>'numeric' OR numeric_scale>4 OR numeric_precision-numeric_scale>11)) THEN
    RAISE EXCEPTION 'Review source quantity precision';
  END IF;
  FOREACH t IN ARRAY ARRAY['store_products','inventory_movements','sales','sale_items','profiles','stores','support_tickets'] LOOP
    EXECUTE format('CREATE TABLE ${name}.%I AS TABLE public.%I',t,t);
  END LOOP;
END $backup$;
REVOKE ALL ON ALL TABLES IN SCHEMA ${name} FROM PUBLIC, anon, authenticated, service_role;
${source}
DO $verify$
DECLARE t text; ok boolean;
BEGIN
  FOREACH t IN ARRAY ARRAY['store_products','inventory_movements','sales','sale_items','profiles','stores','support_tickets'] LOOP
    EXECUTE format('SELECT count(*)=(SELECT count(*) FROM ${name}.%I) FROM public.%I',t,t) INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'Count mismatch %',t; END IF;
  END LOOP;
  IF EXISTS(SELECT id,stock_quantity FROM ${name}.store_products EXCEPT SELECT id,stock_quantity FROM public.store_products)
    OR EXISTS(SELECT id,qty_base_delta FROM ${name}.inventory_movements EXCEPT SELECT id,qty_base_delta FROM public.inventory_movements)
    OR EXISTS(SELECT id,qty_sold,qty_base_deducted FROM ${name}.sale_items EXCEPT SELECT id,qty_sold,qty_base_deducted FROM public.sale_items)
    OR has_schema_privilege('anon','${name}','USAGE') OR has_schema_privilege('authenticated','${name}','USAGE')
    OR has_column_privilege('authenticated','public.profiles','is_platform_admin','UPDATE')
    OR has_table_privilege('anon','public.support_tickets','SELECT')
    OR NOT has_column_privilege('anon','public.support_tickets','subject','INSERT')
    OR has_function_privilege('anon','public.admin_beta_overview()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.admin_beta_overview()','EXECUTE')
    OR to_regprocedure('public.beta_claim_ai_scan(uuid)') IS NULL
    OR to_regprocedure('public.reverse_sale_beta(uuid,text,text,text,boolean)') IS NULL
    THEN RAISE EXCEPTION 'Verify quantities, permissions or functions'; END IF;
END $verify$;
NOTIFY pgrst, 'reload schema';
COMMIT;
SELECT 'PARUAY_BETA_007_READY' as result, (SELECT count(*) FROM ${name}.store_products) as original_products, (SELECT count(*) FROM public.store_products) as live_products;
`;
writeFileSync('node_modules/paruay-beta-upgrade.txt',tx);
console.log('Prepared guarded transaction for '+parts.join(', ')+' ('+tx.length+' characters)');
