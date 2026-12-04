# Beta 1.0 implementation checklist

Baseline `71eecc7` descends from the audited `daad319`. Use fictional records and the isolated local Supabase instances. The observed Next.js and Supabase stack is retained for local development. Instructor stack approval and production approval remain open.

| Contract | Requirement links | Existing foundation | Beta acceptance remaining |
| --- | --- | --- | --- |
| A. Baseline | REQ-008 | Existing app, SQL/API/browser suites and uncommitted PDF review workflow | Audit, PDF checkpoint, exact verification evidence |
| B. Workspace shell and Home | REQ-001/002/005/006 | Authenticated shell, dashboard and follow-ups | Brand, compact role-aware Home, consolidated navigation and scoped workspaces |
| C. Directory, membership, event foundation | REQ-001/002/009/010 | CRM identities, membership terms, programs, cohorts and recipient records | Classifications and legacy review queue, plans, historical renewals, event series and instances |
| D. Administration | REQ-008/011/012 | Active profiles, fixed roles and existing RLS | Invitations, revocation, assignments, audit and mandatory confidentiality controls |
| E. Files | REQ-012 | Document metadata and private PDF import staging | Searchable folder and file workspace, sharing, versions, recovery and export verified against Storage |
| F. Analytics and board reports | REQ-004/006/013 | Existing reports and protected CSV | Metric registry, reproducible snapshots and branded board formats |
| G. Operational workflows | REQ-003/004/005/009/010/011/014 | Funding, sponsor interests, follow-ups and mentorship | Attendance, event finance, communications and membership lifecycle |
| H. Release verification | REQ-008 | Existing synthetic fixture tools and recovery notes | Full workflow, security, restore and responsive browser evidence, onboarding and CBC sign-off |

## Baseline evidence

- Node `v24.22.1` and npm `11.19.1`. Both original logo paths are tracked and present.
- `npm run typecheck && npm run lint && npm test` passed from `apps/frontend`.
- `node scripts/demo/verify-api.mjs` passed 20 real local checks.
- `node scripts/demo/verify-database.mjs` initially failed because the fresh SQL harness had no `storage.buckets` catalog. After adding the fixture catalog and role to the test bootstrap, all 285 assertions passed. The PDF migration also applied on real local Supabase.
- Docker showed eleven Media Engine containers, including its Supabase services published on 54321–54324 and 54327, and n8n on 5678. CBC uses its own loopback ports. No Media Engine services were changed.
- Public CBC pages establish Scholarship, Mentorship and Fellowship as pillars and provide terminology for donor-funded awards, speaker sessions, CBAA, Impact and stories. Public pages supply context only. Private identities, metrics, account mappings and eligibility decisions require independent CBC evidence. Inline styles include black, white and multiple golds, including `#FFC966` and `#F5B84C`. [CBC home](https://calgaryblackchambers.ca/) · [Events](https://calgaryblackchambers.ca/eventpage/) · [Fellowship](https://calgaryblackchambers.ca/fellowship/) · [Donor-funded awards](https://calgaryblackchambers.ca/donor-funded-awards/)
- Focused PDF Playwright verification passed both tests against the isolated test instance. A prior run aborted before tests when its web server exited. The rerun with `DEBUG=pw:webserver` built, started and passed. It exercised reviewed creation, private preview, cross-user preview denial and approval replay. Checkpoint `df3f3b4` is pushed.
- `npm audit --json` first reported 9 affected nodes across 3 dependency families. Next.js had seven moderate advisories and is now pinned to 16.4.5. The TypeScript ESLint dependency chain used vulnerable minimatch 11.0.1, now scoped to 11.0.8. The dev tree resolved cross-spawn below 7.1.0, now pinned to 7.1.0. The same audit returned zero vulnerabilities after these changes.
- ESLint 9.39.5 is deprecated. The current Next.js lint configuration includes import and accessibility plugins whose declared peer ranges stop at ESLint 9. The compatible lint stack remains pinned pending upstream compatibility or a verified replacement.
- `unrs-resolver` is a transitive dev dependency via `eslint-import-resolver-typescript`. Its postinstall invokes `napi-postinstall` to prepare the native resolver. The platform binary is available as an optional lockfile dependency. Verification uses `npm ci --ignore-scripts --no-audit` to avoid granting a broad lifecycle-script exemption.

## Hosted baseline recheck

Read-only Supabase catalog queries found PostgreSQL 17.11 in US East, 24 public tables with RLS, 10 public views, 70 policies, 14 migration records, and zero Storage buckets. The reader migration `20261105024046` is absent. Counts remain one auth user, one profile, one organization, one contact and zero documents. Hosted Auth configuration was outside the catalog query. No hosted settings or data were changed.

## Beta implementation evidence

- The branded shell uses the committed CBC artwork and eight primary destinations. The default signed-in destination is the compact Home. The legacy executive dashboard and established deep links remain accessible. Finance and Admin receive funding quick actions, and the default work queue is assigned to the signed-in user.
- The event slice creates categories, series, seasons and event instances. Staff and Admin can register an existing contact, record check-in and cancel a registration. The database prevents duplicate event/contact pairs. Capacity is descriptive at this stage. Viewer and Finance roles have no access to attendee lists. Event workspace assignments, historical bulk import, ticketing, awards, surveys and finance workflows remain incomplete.
- Files supports bounded owner-private PDF, JPEG and PNG uploads, filename search, authenticated downloads, trash and restore. The bucket is private, and downloads recheck metadata access through RLS. Storage uses opaque owner/file paths. Linked legacy document metadata and reviewed PDF import remain available through Files.
- Analytics Studio adds live monthly cash-receipt aggregation and immutable, account-scoped snapshots with versioned provenance and CSV and branded PDF exports. Finance and Admin can use the Studio, and the current role must match the generating role for archive access. The metric uses the prior synthetic demo receipt convention and requires production approval.
- The initial full browser run after rebranding passed 55 of 57 tests. Both failing cases checked horizontal overflow on the legacy executive dashboard at mobile width. A focused rerun passed both cases after the responsive chart spacing fix. The delivery suite also includes new event, file and report workflows.

## Local topology

```mermaid
flowchart LR
  Browser --> Next[Next.js on loopback]
  Next --> Auth[Local Supabase Auth]
  Next --> API[Local PostgREST with authenticated RLS]
  API --> CRM[(Existing CRM and financial records)]
  API --> Events[(Event editions and registrations)]
  API --> Files[(Private file metadata)]
  API --> Reports[(Metric versions and snapshots)]
  Next -->|Object upload and authorized download| Storage[Private Supabase Storage]
```

## Outstanding release decisions

CBC still needs to approve the access model for assignments, leadership, board, student and financial records, plus account and mailbox mappings, applied metric formulas, confidential file handling and data residency. Production file processing requires an ingress quarantine and malware scan before promotion, including document container validation for Office uploads. The local library performs signature and size checks and forces downloads as attachments. Storage orphan reconciliation, quota enforcement and backup recovery tests remain pending. This release branch is for local synthetic use.

## Verification commands for the workspace increment

- `CBC_DEMO_INSTANCE=test node scripts/demo/verify-database.mjs` passed 299 assertions in a fresh database, including 14 new permission and snapshot tests.
- `node scripts/demo/verify-giving.mjs` passed 39 Auth/PostgREST checks. `node scripts/demo/verify-reports.mjs` passed 70.
- Browser evidence is generated with `CBC_DEMO_INSTANCE=test npm --prefix apps/frontend run test:integration` after setting the local Chromium and native library paths documented in the existing reliability guide.
- Desktop and mobile Home captures are under `.local/cbc-test/version-2/`. Screenshots were visually inspected against the compact Home and mobile spacing requirements.
- The focused real-Supabase rerun passed all three new browser workflows. It validated direct Storage read and signing denials, cross-user download denial, recovery from Trash, exact byte downloads, archived totals after a source receipt changed, PDF parsing, event registration duplicate rejection, check-in and Viewer denial through PostgREST. The previous full run reported 58/60, with both failures superseded by this focused rerun.
- Membership renewal now creates a linked successor term. The prior term retains its dates, fee and payment status. The database rejects duplicate successors and changes to linked member identities or start dates. The focused browser test and all 299 SQL replay assertions passed. Membership plans, benefits and fuller lifecycle reporting remain open.
