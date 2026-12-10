import { createClient, SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const anon = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

/** Only the PUBLIC anon/publishable key ever reaches the browser. No secrets in VITE_* variables. */
export const supabaseConfigured = Boolean(url && anon && !/your-|COLE_|CHANGE_/i.test(url + anon));

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })
  : null;

/** Read the enabled providers from Supabase, so the UI does not offer a disabled login. */
export async function googleSignInEnabled(signal: AbortSignal): Promise<boolean> {
  if (!supabaseConfigured) return false;
  const response = await fetch(`${url.replace(/\/+$/, '')}/auth/v1/settings`, {
    headers: { apikey: anon }, signal,
  });
  if (!response.ok) throw { status: response.status };
  const settings = await response.json();
  return settings?.external?.google === true;
}
