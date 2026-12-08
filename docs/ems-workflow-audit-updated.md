# EMS workflow audit after implementation

The changes use the existing Nuxt transaction screen, Supabase transaction commands, client account relationships and private document service. The initial assessment is available in the [baseline audit](ems-workflow-audit-initial.md).

| Requirement | Initial status | Identified gap | Action taken | Final status |
|---|---|---|---|---|
| Prospect registration | Partially Implemented | Prospect quantity was removed in a previous migration. | Preserved the catalogue price and concession workflows. Quantity and its pricing basis need confirmation. | Partially Implemented |
| Application and KYC | Partially Implemented | Supporting KYC has one optional slot and Administration had no direct download controls. | Added Administration downloads for the saved passport and supporting document. The approved checklist and per-document workflow remain open. | Partially Implemented |
| Offer letter generation | Partially Implemented | New offers omit unit count and read one payment account across both companies. | Added validity to downloadable offer PDFs. Approved company payment-account mapping and quantity rules remain open. | Partially Implemented |
| Payment verification | Partially Implemented | Finance could only verify pending evidence. | Added Finance rejection with a reason, audit event and alerts. Rejected evidence retains its transaction linkage and cannot generate a receipt or advance the sale. Live storage testing remains open. | Partially Implemented |
| Client account conversion | Partially Implemented | Cross-company identity relies on the existing customer match. | Preserved the first-verified-receipt milestone and transaction history. Added visibility across the existing customer's transactions. Identity recovery with changed contact information remains open. | Partially Implemented |
| Sales agreement | Misaligned | Finance could review a version before Administration approved it. | Added a database gate for Finance sign and return, updated action visibility, and added an alert after Administration signs. Final Legal documents still use the existing private document workflow. | Partially Implemented |
| Unified Client ID | Partially Implemented | Administration lacked lookup by ID. | Added an Administration-only lookup in Nitro and Supabase, returning the existing client's independently scoped transactions across companies. A changed-contact identity match remains open. | Partially Implemented |
| Client folder | Partially Implemented | Records were visible only in individual transaction screens. | Added a client-level transaction index with links to each sale's receipts, KYC, offers, map and documents. A consolidated document listing and per-document verification history remain open. | Partially Implemented |
| Receipt management | Partially Implemented | Instalments and official PDFs existed but portal downloads were unverified. | Added regression coverage for multiple verified instalments and rejection without a receipt. Live receipt access and downloads remain unverified. | Partially Implemented |
| Offer letter versioning | Partially Implemented | Superseded PDFs were addressable but hidden in the UI. The offer lifecycle has no square-metre amendment command. | Added transaction-specific version listing and PDF validity. Revision tests prove a superseded offer cannot be accepted. Allocation amendments and their repricing rules remain open. | Partially Implemented |
| Project map | Not Implemented | No transaction-scoped allocation map or storage control. | Administration can record a plot or slot, street and PDF in an opened client file. Versions persist and an authorised sale reader can request the current private map. Live storage and correctness of uploaded allocations remain unverified. | Partially Implemented |
| Roles and permissions | Partially Implemented | Only selected role and storage behaviours had evidence. | Added role and sale checks for folder lookup, payment decisions and maps. Removed direct access to the internal sale command and map records. A full live role matrix remains open. | Partially Implemented |
| Departmental notifications | Partially Implemented | No rejection or Administration-to-Finance alert. | Added both alerts as part of the database action. Live notification delivery remains unverified. | Partially Implemented |
| Client authenticity verification | Partially Implemented | Existing review tracks the application as a whole. | Made stored KYC documents directly available to Administration. Separate reviewer, remarks and history per document or signature remain open. | Partially Implemented |
| Workflow integration and history | Misaligned | Approval could be performed out of sequence. | Enforced the agreement handoff at the database command and kept audit and transaction links for new actions. The full acceptance matrix still requires live verification. | Partially Implemented |

## Compliance

The 15 equal-weight requirements use the same scoring in both assessments. Fully Implemented earns 1 when persistence, business logic, access control and end-to-end operation are verified. Partially Implemented earns 0.5. Misaligned, Not Implemented and Not Verified earn 0. The repository assessment moved from **40.0% (6/15)** to **50.0% (7.5/15)**. The score is a workflow coverage measure and does not certify a live environment.

## Changed files and migrations

- `20261208000100_payment_decisions_and_agreement_order.sql` adds Finance rejection, ordered agreement reviews and alerts. The existing command implementation runs in a private schema.
- `20261208000200_client_folder_lookup.sql` adds the Administration lookup by Client ID. Its entry points are `server/api/client-folder.get.ts`, `app/pages/dashboard/client-folder.vue`, the Administration dashboard and the transaction view.
- `20261208000300_property_allocation_maps.sql` adds versioned allocation records and private PDF storage.
- The transaction detail, action, upload, document and PDF endpoints support the updated UI in `app/pages/transactions/[id].vue` and `app/utils/transaction-actions.ts`. The generated Supabase types include the new table and RPCs.
- The database suite, Playwright navigation suite and browser fixture cover the changed flows.

The migrations were exercised with the repository's local database fixture. No live Supabase migrations were applied.

## Acceptance evidence and remaining decisions

The production build, Nuxt type check, and all 22 database and currency tests passed. All 16 Playwright assertions passed against the local fixture in Chrome, including the new Client ID lookup and the Finance access denial. The configured Edge channel exited at launch on this host, so verification used Chrome. The Chrome test runner stalled during server teardown after reporting each test as passed. The browser fixture exercises navigation and API behaviour with synthetic records. Joined database and live storage scenarios were not demonstrated in a deployed environment.

| Scenario | Evidence and limits |
|---|---|
| Hall7 sale and negotiated price | Database suites cover standard price bypass, concession approval, KYC, offer acceptance, payment verification and Administration opening the client file. |
| Existing client purchases across companies or projects | The database fixture registers and converts a StepOne purchase for an existing Hall7 client using a test bank account. Both transaction files link to the same account, and Administration can retrieve both via Client ID. Live payment configuration and separate project allocations remain unverified. |
| Incomplete KYC | Database tests reject missing passport and incomplete declaration and preserve drafts. The approved supporting-document list remains outstanding. |
| Rejected evidence and instalments | Database tests reject unauthorised rejection, require a reason, prevent receipt generation for rejected evidence and persist two verified instalment receipts. |
| Revised offer | Database tests cover offer reissue and rejection of an acceptance against the old version. Square-metre amendment and approval remain open. |
| Administration, Finance and Legal handoff | Database tests reject Finance before Administration and Legal before completion, then exercise ordered sign-off and Legal document issuance. |
| Restricted client information | Database tests cover unrelated sale access, the internal command, Client ID lookup and direct map records. Live signed-URL and storage integration remain unverified. |

Management needs to confirm the approved account for each company, mandatory KYC documents, how to verify returning clients whose contact information changes, and whether catalogue prices apply per unit or per transaction. For square-metre amendments, confirm who approves them, when the prior offer loses validity, and how agreed prices, verified payments and existing agreements are treated.
