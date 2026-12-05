# Beta 1.1 release checklist

**Verdict: NOT READY.** Local synthetic demonstration only.

- [x] Confirm base commit, fetch origin and preserve existing working-tree edits.
- [x] Recheck hosted migration inventory and security advisor without writes.
- [x] Identify the Verification #25 assertion and reproduce it on local Chromium.
- [x] Verify the PDF import correction in GitHub Actions.
- [ ] Enforce workspace permissions, review classifications, verify immediate revocation and complete account administration.
- [ ] Complete staff workflows and security acceptance tests with synthetic personas.
- [ ] Complete a staging schema comparison, data preservation check, database and object restore drill, and account recovery verification.
- [ ] Record approvals for the sensitive-data access matrix, metrics, data residency, file scanning, support and rollback ownership.

## Demonstration

Open [the local login](http://127.0.0.1:3141/login) and obtain synthetic credentials through the local operator from its mode-600 `.local/cbc-presentation/accounts.json`. Show Home and Directory, PDF review and approval, linked membership renewals, private file recovery and a Finance cash snapshot. Use fictional records throughout. See the [staff guide](beta-1.0-staff-guide.md) for existing workflows.

## Release and recovery

Before any separately authorized hosting change, use an isolated staging project with synthetic data. Record the exact App SHA, backend migration inventory, counts and policy results. Rehearse database and Storage restore together, verify restored Auth sessions and account recovery, then check permissions and financial amounts. Use private buckets, managed secrets, HTTPS, exact Auth redirect URLs, and an explicit production upload quarantine or disabled ingress. Confirm hosting region and residency with CBC. On rollback suspend affected writes if consistency is uncertain, use a previously tested compatible app artifact, and restore or forward-fix schema/data through an approved recovery plan. The [release and recovery guide](../architecture/release-and-recovery.md) covers operator responsibilities.

## Sprint 2 checkpoint

- [x] Implement workspace assignments, audited Settings controls and RLS for Mentorship pairings and check-ins.
- [ ] Scope finance, program recipients and confidential document data. Close privileged RPC and export paths for those domains.
- [ ] Verify invitation lifecycle and audit coverage, manager delegation, scoped events and tasks, and approval of the complete access matrix.

- [x] Scope Funding commitments, receipts, linked metadata and snapshot access. Verify privileged PDF and analytics routines and historical Finance review.
- [ ] Add Scholarship record-level authorization and standalone confidential document scope before advancing the release verdict.

Workspace administration recovery requires a trusted database operator. If workspace administrators cannot sign in, verify control of a designated recovery identity and restore its active Admin profile and administrator allowlist entry in one reviewed transaction. Confirm a protected Settings session and record the recovery outside the application. CBC still needs to name the operator and recovery identity.
