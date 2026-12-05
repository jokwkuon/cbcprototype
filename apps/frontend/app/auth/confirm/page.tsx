import Link from 'next/link';
import { completeAccountSetup } from '../actions';
import { accountEmailOrigin } from '../../../lib/deployment';

export const metadata = { title: 'Set your password · Calgary Black Chambers', referrer: 'no-referrer' as const };

export default async function ConfirmPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash: token, type } = await searchParams;
  const valid = accountEmailOrigin() && typeof token === 'string'
    && /^[A-Za-z0-9_-]{32,256}$/.test(token) && (type === 'invite' || type === 'recovery');
  return <main className="login-layout"><section className="login-form-panel">
    {valid ? <form action={completeAccountSetup}>
      <h1>{type === 'invite' ? 'Set up your account' : 'Choose a new password'}</h1>
      <input type="hidden" name="token" value={token}/>
      <input type="hidden" name="type" value={type}/>
      <label>New password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
      <label>Confirm password<input name="confirmation" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
      <button className="button button-primary">Save password</button>
    </form> : <div><h1>Account link unavailable</h1><p>Request a new password reset link or ask your CBC administrator for help.</p><Link href="/auth/recover">Reset your password</Link></div>}
  </section></main>;
}
