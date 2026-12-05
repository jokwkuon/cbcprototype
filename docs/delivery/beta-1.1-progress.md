# CBC Workspace Beta 1.1 progress

## Baseline and checkpoint

- Base is `5d72965ea44c1dba3aebdacc2d8a2938a4c9a5d0`. Fetched origin and created `release/beta-1.1` from that commit. The existing visual-system stylesheet edit was left unstaged. Next normalized its generated type reference during the build.
- REQ-002/004/008/012. Verification #25 failed the browser PDF import journey. Local reproduction passed the organization import and failed the Staff/Finance journey at the approval heading. The contact was approved and the Finance draft remained in review. A direct approval of that synthetic Finance draft succeeded with its extracted values.
- The PDF review client already updates the visible import and history from each API response. Removed the redundant router refreshes that could remount the review form when the URL gained a draft ID, interrupting an immediate approval click.

| Requirements | Current evidence | Beta 1.1 work open |
| --- | --- | --- |
| REQ-008 | Existing role/active-profile RLS, private owner-scoped binary Storage | Workspace capabilities, legacy classification review, permissions audit, administration and security acceptance |
| REQ-001/002 | Existing CRM identities, relationship directory and PDF import | Unified directory, classifications and dated affiliations |
| REQ-005/010/011/015 | Existing activities, enrollment, mentorship and event registration/check-in | Workspace views, event editing, capacity, transition enforcement and Calgary entry |
| REQ-009 | Linked renewals preserve original term | Membership plans, type management and reminders |
| REQ-012 | Existing private uploads, downloads, trash and review | Shared folders, inherited access and production quarantine |
| REQ-004/006/013/014 | Existing giving calculations, reports, private immutable snapshots and sponsor interests | Approved cross-workspace metrics, leadership sharing and consolidated report |

## Security boundary for resuming work

Existing permissive role policies still allow broad program, mentorship and Giving reads. Audit related records and aggregates together with base-table policies. The private PDF approval and analytics snapshot routines are security-definer paths that require explicit review alongside ordinary invoker views and RPCs. A route or menu change alone cannot enforce the boundary. Unknown historical classifications need review before granting access. CBC approval of the sensitive-data matrix remains open.

No hosted migrations, settings changes, users, invitations or files were created.

## Authorization audit handoff

| Surface | Existing exposure or enforcement to reconcile |
| --- | --- |
| Giving | All four active profiles can SELECT pledges and receipts. Invoker views and summary RPCs carry those broad reads into reports, search/related records and dashboard totals. Finance writers and exact-cent logic are distinct from read scope. |
| Programs and mentorship | Current program/enrollment and pair/check-in policies broadly allow active-role reads. Scope child rows and projected results together to keep direct PostgREST, history and counts consistent. |
| Legacy document metadata and PDF drafts | Internal metadata is broadly readable. Binary preview checks an owner-scoped draft and the metadata row. Approval is a privileged transaction that independently checks legacy writer roles, so it needs the same future workspace authorization as direct writes. |
| Files and snapshots | Existing owner-private checks provide no workspace sharing. Snapshot creation is privileged and must validate source access at generation as well as authorization when reopening or exporting saved results. |
| Account and role data | Profile reads and role-based policies use the active-profile row. The current Settings screen has no authorized account management workflow. Changes to workspace assignments must be checked from current database state on each request. |

Resume with the workspace and capability schema, explicit administrative authorization, and a migration/test slice that covers one complete sensitive domain from base tables through exports before expanding coverage. Keep ambiguous rows out of general access and preserve the existing data while review is pending.

## Sprint 2 · workspace administration and Mentorship

REQ-008/011/013. The additive workspace migration creates nine operational workspaces, explicit many-to-many assignments, capability lists, restricted Mentorship grants and an append-only administrative history. Settings can configure accounts, workspace assignments, workspace records and individual pairing access. Administrator eligibility requires an active Admin profile and an operator-controlled allowlist entry. Admins cannot modify their own permissions through Settings. Authorized administrators can initiate an Auth invitation for a fictional example.test address on the loopback stack without sending mail. Invitation acceptance, status tracking and invitation audit entries remain open.

Pairs created through Mentorship are restricted by default. Check-ins inherit their pairing's access. Historical pairs with unresolved scope stay out of ordinary reads and appear as IDs in the administrator review queue. The queue supports recording an independently verified classification. Authorization comes from current assignment rows and active profiles. Mentorship exports require an export capability in the relevant scope. The workspace selector shows assigned workspaces and Home can list authorized pairing follow-ups. Assignment seeding grants the existing regression personas explicit fixture access. Scholarship, Leadership and unassigned personas have separate identities.

CBC must approve the production administration roster and delegation, specialist access, confidentiality labels and historical classification rules. The Manage members capability is stored but delegated member-management behavior remains pending.

Next implementation task: apply restrictive RLS to funding commitments, receipts and linked metadata, then guard the PDF approval and cash snapshot definer routines with the same Finance authorization. Use a restricted review queue for historical funding and preserve the exact-cent regression tests. Follow with program recipient/enrollment scopes and the rest of confidential document metadata. These domains still use their baseline policies. Expand workspace Home to include authorized tasks and events after those records are scoped.

### Sprint 2 · Funding and Finance

REQ-004/008/012/013. Commitments, receipts, Giving document links and commitment-linked document metadata now use active Finance assignments and restricted access. Existing unclassified commitments are withheld and can be approved by ID in Settings. Cash snapshots created before this boundary stay withheld. Current snapshots use classified receipts, and access or export is checked again when reopening them. PDF approval checks Finance creation permission inside the database transaction. Financial calculations retain the existing exact-cent formulas. Existing regression personas have explicit synthetic assignments, while Scholarship, Leadership and unassigned staff have no Finance access.

The next implementation task is Scholarship recipient and enrollment authorization. Develop explicit program and identity scope grants, default legacy records to review, and test direct tables, invoker views, reports and exports with the synthetic Scholarship persona. Standalone confidential documents still need the same treatment. The invitation state is visible in local Settings but sending/redemption and invitation audit entries remain open. Complete scoped tasks and events before relying on the workspace Home for operational assignments.
