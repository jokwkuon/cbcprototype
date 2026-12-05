import 'server-only';
import { accountEmailOrigin, isolatedLocalBackend } from './deployment';
import { createClient } from '@supabase/supabase-js';

// The synthetic operator is available exclusively on known CBC loopback stacks.
// Callers must verify the administrator in the current user session first.
export function syntheticAuthOperator() {
  const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !key || !/^http:\/\/127\.0\.0\.1:(54421|55421|56421)$/.test(endpoint)) return null;
  return createClient(endpoint, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function hostedAuthOperator() {
  if (!accountEmailOrigin() || isolatedLocalBackend()) return null;
  const endpoint = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint?.startsWith('https://') || !key) return null;
  return createClient(endpoint, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
