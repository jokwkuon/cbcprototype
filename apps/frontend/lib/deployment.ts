import 'server-only';

export function isolatedLocalBackend() {
  return /^http:\/\/127\.0\.0\.1:(54421|55421|56421)$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
}

export function documentUploadsEnabled() {
  return isolatedLocalBackend() || process.env.CBC_ENABLE_DOCUMENT_UPLOADS === 'true';
}

export function accountEmailOrigin() {
  if (process.env.CBC_ENABLE_ACCOUNT_EMAIL !== 'true') return null;
  try {
    const url = new URL(process.env.CBC_APP_ORIGIN ?? '');
    if (url.protocol === 'https:' && url.href === url.origin + '/') return url.origin;
  } catch {
    return null;
  }
  return null;
}
