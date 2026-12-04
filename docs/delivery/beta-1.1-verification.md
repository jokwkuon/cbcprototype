# Beta 1.1 verification

## Baseline

[Verification #25](https://github.com/jokwkuon/cbcprototype/actions/runs/47258424397) ran on `5d72965`. Frontend and database passed, including the disposable logical restore job step. Integration passed 335 real API checks across eight scripts. Browser failed the Staff contact and Finance PDF import test. The focused local reproduction ran 2 browser tests with 1 pass and 1 failure. A separate membership renewal run passed 1 of 1.

## Hosted catalog, read-only

Reconfirmed PostgreSQL 17.11.0.003 in US East, 24 public tables with RLS, 10 security-invoker views, 14 migration records, zero Storage buckets, one Auth user/profile/organization/contact and zero documents. The security advisor reports leaked-password protection disabled. [Supabase password security](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

The canonical inventory is the 20 SQL files in `database/migrations/` in filename order. Hosted contains the first 14 through `20261105003326`. These six are absent, in dependency order for isolated staging rehearsal.

1. `20261105024046_relationship_reader_initplan.sql`
2. `20261130211058_pdf_document_import.sql`
3. `20261204003159_beta_event_operations.sql`
4. `20261204005113_beta_private_files.sql`
5. `20261204005231_beta_analytics_snapshots.sql`
6. `20261204020453_beta_membership_renewal.sql`

Catalog counts and migration versions establish inventory drift. A full structural comparison and local Storage recovery rehearsal remain open.

## First Beta 1.1 checkpoint

- The real Chromium rerun passed both PDF tests, including the Staff contact and Finance commitment journey. The complete run is tracked separately.
- TypeScript and ESLint passed. Frontend unit tests passed 36 of 36. Dependency audit reported zero vulnerabilities. Fresh PostgreSQL 17 replay passed 299 assertions.
- CBC test API/database use loopback 56421/56422 and presentation uses 55421/55422. Media Engine runs in separate Docker services on 54321–54324 and 54327, with n8n on 5678. The presentation stack started and applied pending local migrations successfully.

## Verified application checkpoint

[Verification run 47395096880](https://github.com/jokwkuon/cbcprototype/actions/runs/47395096880) passed frontend, database and integration on `5d8062461db7c21044fbc6592c6fc422b1ebdfc9`. Verification #25 had 60 browser passes and one failure. After the fix the full local Chromium run reported 61 passes, zero failures. A separate local production build for the presentation stack passed, and the login page returned HTTP 200. The local runs included the existing unstaged stylesheet changes. GitHub Actions verified the committed source independently.

The database CI job includes the disposable PostgreSQL logical restore rehearsal. Real Auth/account recovery and private Storage restore remain outstanding. Existing real-browser checks include anonymous redirects, owner-private downloads, permission denials and immutable analytics snapshots. They do not establish workspace-specific access controls.

The desktop and mobile dashboard screenshots were opened and inspected. Neither overflowed horizontally. The desktop sponsor pipeline card wraps its currency amount mid-number. The mobile view remains substantially longer than Home. The screenshots contain fictional records and remain in the private local verification directory.
