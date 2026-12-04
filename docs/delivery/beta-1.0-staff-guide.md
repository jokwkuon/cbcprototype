# CBC Workspace Beta staff walkthrough

The local workspace uses fictional records. Start and seed it from the repository root with Node 24 and the pinned dependencies.

```sh
npm --prefix apps/frontend ci --ignore-scripts --no-audit
node scripts/demo/stack.mjs start
node scripts/demo/stack.mjs migrate
node scripts/demo/seed.mjs
node scripts/demo/run.mjs
```

Open [the local sign-in page](http://127.0.0.1:3140/login). The isolated instance stores fictional accounts in the mode-600 `.local/cbc-demo/accounts.json` file. Obtain an account through your local demo operator.

- Open **Home** to review assigned actions, upcoming events and recent activity. Use **Directory** to find people, organizations or membership history. **Funding** also links to sponsor interests.
- Open **Events → Manage event records** as Staff or Admin. Create a series, a season and an event. Event entry uses UTC and the schedule displays Calgary time. Open an event and find a contact by last name, then register the person. Use **Check in** when recording attendance.
- Open **Files** as Staff, Finance or Admin and upload a fictional PDF, PNG or JPEG up to 4 MB. Search by filename or download it. Verify recovery through **Move to Trash → Trash → Restore**. **Linked document records** opens the legacy metadata workspace. **Review a PDF import** opens the existing review and approval flow for eligible roles.
- Open **Analytics** as Finance or Admin. Choose a date range and run the cash-received report. **Generate and save snapshot** records a new calculation from the database at save time. Reopen it from **My saved snapshots** and download the CSV or branded PDF.

## Release and recovery

The test environment runs as `CBC_DEMO_INSTANCE=test` on its own loopback ports. Use it for migration replay, browser acceptance and destructive recovery rehearsals with fictional data only. The local runner and the Playwright configuration assign separate loopback frontend ports. Run their builds sequentially.

Before a proposed release, record current hosted migration versions and backups, check the staging schema with the canonical migrations, rehearse restoring database and private Storage objects together, and verify the recovered application's Auth, file downloads and reports. Supabase SQL migrations and object backups are distinct recovery assets. Use [the release and recovery architecture](../architecture/release-and-recovery.md) for the current approval and rollback steps.
