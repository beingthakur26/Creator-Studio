import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicEnv } from './config';

export function createSupabaseBrowserClient() {
  const { url, anonKey, configured } = getSupabasePublicEnv();
  if (!configured) {
    throw new Error(
      'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in next-app/.env.local.'
    );
  }
  return createBrowserClient(url, anonKey);
}
