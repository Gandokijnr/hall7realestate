# EMS workflow audit before implementation

Scope covers the repository through migration `20261207001200`. The existing database and currency suites passed 22 tests against a local PostgreSQL-compatible fixture. Production migration state, email delivery and storage were not verified.

| Requirement | Initial status | Gap and root cause |
|---|---|---|
| Prospect registration | Partially Implemented | The IA form and registration RPC capture customer, company through project, property, advisor, source and pricing. Quantity was removed in migration 20261206001700. Standard and concession paths have database tests. |
| Application and KYC | Partially Implemented | Drafts and submission use the existing customer data and preserve passport and supporting file links. Supporting KYC is optional, with one supporting attachment slot. Required documents need an approved checklist. |
| Offer letter generation | Partially Implemented | The issue RPC snapshots agreed pricing and catalogue details and the PDF endpoint renders the snapshot. Quantity is absent from new snapshots and one payment account serves both companies. |
| Payment verification | Partially Implemented | Finance verifies pending evidence and issues receipts atomically. Rejected is a valid database status with no workflow action. |
| Client account conversion | Partially Implemented | Administration opens a transaction file after a verified receipt, retaining the transaction and its documents. Returning identity depends on the matched customer record. |
| Sales agreement | Misaligned | Both departments sign a versioned snapshot before Legal can act. The command accepts Finance approval before Administration. |
| Unified Client ID | Partially Implemented | A unique account per customer can link many files across companies. There is no Administration lookup by Client ID, and identity resolution across changed contact details is unverified. |
| Client folder | Partially Implemented | The transaction screen groups receipts and documents, but has no cross-transaction Administration view. |
| Receipt management | Partially Implemented | Verified payments have distinct official receipts and an authenticated PDF endpoint. Multi-instalment portal downloads and live storage access remain unverified. |
| Offer letter versioning | Partially Implemented | Versions are persisted per transaction. The detail endpoint lists only the latest, and no approved allocation amendment or explicit invalidation action exists. |
| Project map | Not Implemented | Catalogue metadata has no transactional allocation map or private document linkage. |
| Roles and permissions | Partially Implemented | Nitro authentication, sale scope, command checks, RLS and private storage exist. Tests cover out-of-scope reads and stage writes; full field-level role and storage checks are unverified. |
| Departmental notifications | Partially Implemented | Prospect and workflow alerts persist in the database. Payment rejection and the Administration-to-Finance agreement handoff lack dedicated alerts. Real delivery is unverified. |
| Client authenticity verification | Partially Implemented | Administration can review or return the application and the command writes an audit event. There is no separate status per supporting document, offer or signature. |
| Workflow integration and history | Misaligned | Transaction links, stage history and audit records carry data across stages. The agreement approval sequence is out of order. |

Scoring equally weights these 15 requirements. Fully Implemented earns 1 only with verified persistence, business logic, access control and end-to-end evidence. Partially Implemented earns 0.5. Misaligned, Not Implemented and Not Verified earn 0. Initial compliance is **40.0% (6/15)**.

Evidence includes the current sale command migration, intake and client account migrations, transaction and workspace endpoints, private storage policies, the transaction and prospect screens, and the database and browser test suites. Management must confirm mandatory KYC documents, approved company bank accounts, identity matching when contact information changes, and who can approve allocation revisions.
