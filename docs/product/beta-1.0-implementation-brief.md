# CBC Beta 1.0 — brand assets and implementation brief

Date: 2026-12-03. Base: daad319fb4af35b06dcfbcdecec4b941b1430b33 (workflow optimization; contains David demo). Existing branches and main are not merged or rewritten.

## Branding
Owner supplied two unique PNG logos (three of four uploads were identical). Expected paths:
- apps/frontend/public/brand/cbc-logo-dark-original.png (black background, gold emblem, white lettering)
- apps/frontend/public/brand/cbc-logo-light-original.png (white background, black circular emblem and wordmark, gold emblem)
Use original artwork, preserve proportions; crop whitespace non-destructively for derived application assets; never redraw the logo. Original PNGs must be copied into these paths from the owner-provided archive before implementing. They are not embedded in this text commit.
Sampled dominant colors from provided originals: gold #FECC66 (dark variant), #FDCC66 (light variant), black #000000, white #FFFFFF. Use as starting tokens, verify actual website CSS/computed styles at https://calgaryblackchambers.ca/ before freezing brand values. No generic purple/navy theme. Keep semantic status colors accessible; black text on gold. Source logo has three formal pillars; Impact is a separate configurable operational workspace, not a fourth formal pillar unless CBC approves.

## Product acceptance brief
Build a working internal workspace, not a visual-only demo. Preserve existing data, CRUD, receipt/pledge semantics, search, reports, access boundaries and tests. Use additive, reversible/rehearsed migrations and synthetic fixtures. No hosted writes, real data, production deployment, account creation or main merges without explicit separate approval. Public repo: no private records, passwords, tokens, confidential docs or screenshots.

1. Home: compact role-specific overview, maximum four primary KPIs, prioritized tasks, upcoming events, quick actions. Detailed analytics move to Analytics; no repeated lengthy panels.
2. Navigation: Home, Directory (People/Organizations/Memberships), Programs, Events, Funding, Files, Analytics, Settings. Workspaces Scholarship, Mentorship, Fellowship, Impact; configurable. Preserve old routes via compatible redirects/links; activities accessible from records/home; interests inside Funding.
3. Directory: one contact, multiple time-bounded affiliations, categories and pillar assignments; scholarship alumni/award/year/donor, sponsor contact, team, board, volunteer, mentor/mentee, member, partners. Filter/search across permitted linked records, don't infer sponsorship from Active relationship status. Membership plan/type/term/benefits/renewal/payment separate; unknown categories configurable not invented. Backfill only from verified relationships; review ambiguous mappings.
4. Events: event series, instances, seasons and occurrences for Black History Month Dinner, CBAA, Monthly Speaker Series, scholarship ceremonies, workshops, Impact, partner events, internal meetings. Registration vs attendance, cancellations/no-show, tickets/check-ins, capacity, budgets/expenses, sponsors, awards/nominees, linked promotional posts/media, survey results, calendar. No live ticket payments or mass messaging without approval.
5. Settings: working invitations, activation/deactivation, roles, scoped membership, categories, workspace branding, notifications preferences, audit, import/export. David as business admin can change approved visibility without access to secrets or arbitrary RLS edits. Deny by default; explicit sharing with individuals/teams, leadership/board summaries, restricted student/financial information. Individual CBC identities; proposed pillar mailbox mappings not verified. Google Workspace sign-in configurable; do not share passwords or auto-authorize domain users. Invitations require verified authorized account. Log permission changes.
6. Files: actual private Supabase Storage objects linked to relational metadata; folder hierarchy, versioning, list/grid, breadcrumbs, search, upload/download, PDF/Office/images/video/CSV previews where supported, drag/drop, safe MIME/size checks, malware quarantine strategy, private sharing with inherited permission policy, trash/restore, audit, linked files without binary duplication, authorized bulk ZIP. Never public bucket. Signed URL short-lived with access check; protect direct Storage APIs, metadata/search, downloads, version history, exports. PDF extraction with review and no silent overwrites; treat embedded instructions as data.
7. Analytics: permission-aware metric catalog with defined formulas, date and pillar/event filters, grouped/segmented charts/tables, year comparisons, saved reports, historical snapshots with metric version, source provenance, generation date and exact results. Missing/undefined distinct from zero. Deduplicate participants; preserve currency exact cents and pledges vs actual receipts. Board packages configurable, approved read-only access, PDF/XLSX/CSV/PPTX/ZIP exports generated from real results; recheck export access and neutralize spreadsheet formulas. Metrics cover scholarships, mentorship, fellowship, events, funding, membership, impact and communications; do not fake metrics unavailable from source. LinkedIn and public site links are context only, not private engagement data.
8. UX: real CBC logos and website-inspired black/gold/white, light/dark, accessible contrast, responsive keyboard-friendly UI. Progressive disclosure; common workflows within 2–3 navigation steps; review screenshots on desktop and mobile for clipping, excess scrolling, dense tables, clear labels and errors.
9. Production readiness: staging separate from hosted project, migration drift read-only review, backup/restore, account recovery, auth policy, privacy and data residency, CI, approval, ownership and support. Hosted baseline observed: 24 RLS tables, 10 views, 70 policies, 14 applied migrations vs 15 in Git, zero storage buckets, one Auth user/profile, one organization/contact, zero documents; US East. Missing 20261105024046_relationship_reader_initplan.sql; leaked-password protection warning. Do not run hosted migration or seed scripts. Recheck before any approved deployment.
10. Test actual end-to-end workflows with realistic synthetic data, multiple role personas, direct API denials, permission revocation, export and Storage tests, upload and restore, historical analytics reproducibility, financial reconciliation and legacy migration integrity. No false completion claims. Commit coherent stages, preserve changes, record screenshots, exact test results and unresolved blockers; open draft PR only if requested, do not merge.

Reference:
- https://calgaryblackchambers.ca/
- https://calgaryblackchambers.ca/about/
- https://calgaryblackchambers.ca/past-scholarship-recipients/
- https://calgaryblackchambers.ca/fellowship/
- https://calgaryblackchambers.ca/impact/
- https://ca.linkedin.com/company/calgaryblackchambers
- docs/product/cbc-operations-platform-requirements-2026-11-05.md
- docs/architecture/access-matrix-proposal.md
- docs/architecture/audit-and-import-proposals.md
- docs/architecture/release-and-recovery.md
