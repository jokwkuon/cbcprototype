# PDF import presentation guide

REQ-001, REQ-002, REQ-004, REQ-008 and REQ-012

## Run the local presentation

Use Node.js 22.13 or later and the existing isolated fictional demo stack. From the repository root:

```sh
npm --prefix apps/frontend ci
CBC_DEMO_INSTANCE=presentation node scripts/demo/stack.mjs start
CBC_DEMO_INSTANCE=presentation node scripts/demo/stack.mjs migrate
CBC_DEMO_INSTANCE=presentation node scripts/demo/seed.mjs
CBC_DEMO_INSTANCE=presentation node scripts/demo/create-import-pdf.mjs
CBC_DEMO_INSTANCE=presentation CBC_DEMO_APP_PORT=3141 node scripts/demo/run.mjs
```

Sign in at `http://127.0.0.1:3141/login` with the fictional Staff account from the instance’s private `accounts.json`. The demo runner supplies the local Storage credentials to the server. If the service key is unavailable, the upload explains that Storage needs to be configured.

1. Open **Documents → Import from PDF**. Select the generated **Maple Fen Design Cooperative - Organization Profile.pdf** from the path printed by the generator.
2. The workspace classifies the PDF as an organization profile and fills the organization name, type, industry, website and location. Expand or open the original PDF to compare each suggestion with page 1.
3. Edit the industry, select **Save for later**, return to Documents, then reopen the draft from **Recent imports**. The edit is still there.
4. Select **Approve import**, then open the resulting organization and document. The original PDF is available from the document for the uploader.
5. Point out the same entry point on Contacts and, for Admin or Finance, on **Sponsorship & Giving**.

## Supported workflow

PDF.js reads the text layer in the application server. Field labels guide classification and suggestions, with page references shown in review. Image-only scans and unfamiliar layouts require manual entry. PDFs are limited to 4 MB, 30 pages and 160,000 extracted characters. The guard for financial amounts accepts explicit CAD source values at cent precision. Finance reviewers must verify the amount, date, type and stage before approval.

Approval is create-only and transactional. Staff and Admin can create organizations, contacts and document-only records. Finance and Admin can create commitments. Reviewers select related organizations explicitly. A matching organization name prompts review. Identical bytes uploaded by the same operator reopen the existing import. The private bucket retains originals for paused and failed drafts so a reviewer can retry. Files and staging rows on the isolated instance use fictional data.

## Rollout

The prototype requires the PDF import migration, an active Supabase Storage service and a server-only `SUPABASE_SERVICE_ROLE_KEY`. Verify storage, access and text extraction in the target environment before presenting. Business approval, real-document retention and deletion rules, malware scanning and production deployment are separate open decisions under ADR-006 and the existing import/storage proposals.
