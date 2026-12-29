// Public browser identifiers only. Keep private credentials in Vercel.
// Never default previews, local builds or forks to a real merchant database.
export function browserProject(env) {
  const url = env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  const official = env.VERCEL_ENV === 'production' && (
    env.VERCEL_PROJECT_PRODUCTION_URL === 'paruay-rosy.vercel.app' ||
    (env.VERCEL_GIT_REPO_OWNER === 'dandannn2510-pixel' && env.VERCEL_GIT_REPO_SLUG === 'paruay')
  );
  if (official && ((!url && !key) || url === 'https://zyyizjwlpzplqpfnaqtn.supabase.co')) {
    return {
      url: 'https://qdctwezjpuzbdshaltuw.supabase.co',
      key: 'sb_publishable_GuIGmek03RhbHDGocI3m-A_CC_UeRjE',
    };
  }
  return { url, key };
}
