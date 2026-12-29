-- Run after 004/005. Counts requests before each model call, including
-- unsuccessful calls. Fixed windows use Bangkok time. No photos are stored.
BEGIN;

CREATE TABLE IF NOT EXISTS public.beta_ai_counters (
  scope TEXT PRIMARY KEY,
  day_start DATE NOT NULL,
  day_count INTEGER NOT NULL DEFAULT 0,
  minute_start TIMESTAMPTZ NOT NULL,
  minute_count INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE public.beta_ai_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.beta_ai_counters FROM PUBLIC, anon, authenticated;

-- PostgREST validates the signed user's token. Never accept a caller-supplied
-- user id, limit or timestamp. Lock the global counter before each user counter
-- so two server instances cannot both reserve the last request.
CREATE OR REPLACE FUNCTION public.beta_claim_ai_scan(p_store_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_now TIMESTAMPTZ;
  v_day DATE;
  v_minute TIMESTAMPTZ;
  v_global public.beta_ai_counters%ROWTYPE;
  v_person public.beta_ai_counters%ROWTYPE;
BEGIN
  IF v_user IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.store_members m
    WHERE m.user_id = v_user AND m.store_id = p_store_id AND m.active
  ) OR NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = v_user AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN 'forbidden';
  END IF;

  INSERT INTO public.beta_ai_counters (scope, day_start, minute_start)
  VALUES ('global', (now() AT TIME ZONE 'Asia/Bangkok')::date, date_trunc('minute', now()))
  ON CONFLICT DO NOTHING;

  SELECT * INTO STRICT v_global FROM public.beta_ai_counters WHERE scope = 'global' FOR UPDATE;
  -- Use the clock after acquiring the lock, including across a minute/day boundary.
  v_now := clock_timestamp();
  v_day := (v_now AT TIME ZONE 'Asia/Bangkok')::date;
  v_minute := date_trunc('minute', v_now);
  IF v_global.day_start = v_day AND v_global.day_count >= 300 THEN
    RETURN 'global';
  END IF;

  INSERT INTO public.beta_ai_counters (scope, day_start, minute_start)
  VALUES (v_user::text, v_day, v_minute) ON CONFLICT DO NOTHING;

  SELECT * INTO STRICT v_person FROM public.beta_ai_counters WHERE scope = v_user::text FOR UPDATE;
  IF v_person.day_start = v_day AND v_person.day_count >= 30 THEN
    RETURN 'day';
  END IF;
  IF v_person.minute_start = v_minute AND v_person.minute_count >= 5 THEN
    RETURN 'minute';
  END IF;

  UPDATE public.beta_ai_counters
  SET day_count = CASE WHEN day_start = v_day THEN day_count + 1 ELSE 1 END,
      day_start = v_day,
      minute_count = CASE WHEN minute_start = v_minute THEN minute_count + 1 ELSE 1 END,
      minute_start = v_minute
  WHERE scope IN ('global', v_user::text);

  RETURN 'allowed';
END;
$$;
REVOKE ALL ON FUNCTION public.beta_claim_ai_scan(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.beta_claim_ai_scan(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.beta_ai_usage_today()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_used INTEGER;
BEGIN
  IF public.is_platform_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT day_count INTO v_used FROM public.beta_ai_counters
  WHERE scope = 'global' AND day_start = (now() AT TIME ZONE 'Asia/Bangkok')::date;
  RETURN jsonb_build_object('used_today', COALESCE(v_used, 0), 'limit_today', 300);
END;
$$;
REVOKE ALL ON FUNCTION public.beta_ai_usage_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.beta_ai_usage_today() TO authenticated;
COMMIT;
