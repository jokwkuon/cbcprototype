import Link from 'next/link';
import { requestRecovery } from '../actions';
import { accountEmailOrigin } from '../../../lib/deployment';

export default async function RecoveryPage({ searchParams }: { searchParams: Promise<{ requested?: string }> }) {
  const { requested } = await searchParams;
  return <main className="login-layout"><section className="login-form-panel">
    <form action={requestRecovery}>
      <h1>Reset your password</h1>
      {requested ? <p role="status">If your account is registered, check your email for a reset link.</p>
        : accountEmailOrigin() ? <>
          <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>
          <button className="button button-primary">Send reset link</button>
        </> : <p>Contact your CBC administrator to recover account access.</p>}
      <Link href="/login">Back to sign in</Link>
    </form>
  </section></main>;
}
