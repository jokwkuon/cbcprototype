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
