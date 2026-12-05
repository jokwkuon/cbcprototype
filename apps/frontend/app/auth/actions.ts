'use server';

import { redirect } from 'next/navigation';
import { accountEmailOrigin } from '../../lib/deployment';
import { createClient } from '../../lib/supabase/server';

export async function requestRecovery(form: FormData) {
  const origin = accountEmailOrigin();
  const email = String(form.get('email') ?? '').trim();
  if (origin && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const client = await createClient();
    // This response is identical for registered and unknown email addresses.
    await client.auth.resetPasswordForEmail(email, { redirectTo: origin + '/auth/confirm' }).catch(() => null);
  }
  redirect('/auth/recover?requested=1');
}

export async function completeAccountSetup(form: FormData) {
  const token = String(form.get('token') ?? '');
  const type = form.get('type');
  const password = String(form.get('password') ?? '');
  const confirmation = String(form.get('confirmation') ?? '');
  if (!accountEmailOrigin() || !['invite', 'recovery'].includes(String(type))
      || !/^[A-Za-z0-9_-]{32,256}$/.test(token) || password.length < 12 || password.length > 128
      || password !== confirmation) redirect('/auth/confirm?status=invalid');
  const client = await createClient();
  const verified = await client.auth.verifyOtp({ token_hash: token, type: type as 'invite' | 'recovery' });
  if (verified.error || !verified.data.user) redirect('/auth/confirm?status=invalid');
  const updated = await client.auth.updateUser({ password });
  if (updated.error) {
    await client.auth.signOut({ scope: 'local' });
    redirect('/auth/confirm?status=invalid');
  }
  // Re-enter with the new password after setup or recovery.
  await client.auth.signOut({ scope: 'global' });
  redirect('/login');
}
