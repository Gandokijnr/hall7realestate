# Hall 7 ERP developer handoff

This guide describes the workflows in the current repository through the client offer-letter migration. Check the applied Supabase migrations and configuration separately when comparing the guide with a live deployment.

## 1. End-to-end sale

```mermaid
flowchart TD
    A["Visitor browses projects or submits an enquiry"] --> B["HOD assigns an enquiry when applicable"]
    B --> C["Assigned IA registers prospect"]
    C --> D["Choose company, active project and property type"]
    D --> E["Save prospect and transaction"]
    E --> F["Send client a portal setup link by email"]
    E --> G{"Client agrees to listed price?"}
    F --> H["Client verifies email, sets password and opens the same transaction"]
    G -->|Yes| I["Client or IA records standard price acceptance"]
    G -->|Negotiation requested| J["Run concession review"]
    J -->|Director and client agree to the same price| K["Application"]
    I --> K
    K --> L["IA opens application or starts a prefilled draft"]
    L --> M["Client or assigned IA submits KYC with passport photo and declaration"]
    M --> N["Offer letter stage"]
    N --> O["IA generates and issues project-specific offer"]
    O --> P{"Client accepts current offer?"}
    P -->|Declines| Q["IA reviews and may issue revised offer"]
    Q --> O
    P -->|Signs in portal or IA records signed copy| R["Payment stage"]
    R --> S["Client transfers funds and client or IA reports payment"]
    S --> T["Finance verifies evidence and ERP issues receipt"]
    T --> U["Administration opens client folder and obtains client account number"]
    U --> V{"Agreement payment policy met?"}
    V -->|No| S
    V -->|Yes| W["IA submits versioned sales agreement"]
    W --> X{"Administration and Finance sign same version?"}
    X -->|Returned for corrections| W
    X -->|Both sign| Y["Legal prepares, marks ready and issues investment documents"]
    Y --> Z["Administration records handover"]
    Z --> AA["Administration records ownership transfer"]
    AA --> AB["Completed"]
```

The portal login, customer identity, transaction, and official Hall 7 client account are separate records. A client can sign in while still a prospect. The official client account number is created after the first verified payment when Administration opens the file. A client can have multiple transactions and folders under one official account number.

## 2. Concession decision loop

```mermaid
flowchart TD
    A["IA enters proposed price and reason"] --> B["HOD reviews"]
    B -->|Return with remarks| C["IA revises or clarifies"]
    C --> B
    B -->|Forward| D["Director reviews price"]
    D -->|Return or reject current price| C
    D -->|Send counteroffer| E["Client sees current version in portal"]
    E -->|Client declines or gives IA a new proposal| C
    E -->|Client accepts counteroffer| D
    D -->|Director approves agreed price| F["Move to Application"]
    A -->|Director can approve an agreed price during open review| F
    C -->|Director can approve an agreed price during open review| F
    E -->|Director can approve the current counteroffer once client agreement is confirmed| F
```

- Only the Director can approve a negotiated price. The Director can use **Approve price and move to application** when the client has already agreed to the displayed amount.
- A pending counteroffer has a version token. Replacing it prevents the client from accepting the old version.
- If the Director records approval before the client agrees, the transaction can await client acceptance. The client can confirm in the portal or the assigned IA can record in-person acceptance of the approved price.
- A refusal or returned proposal reopens negotiation on the same record. An IA may send a revised proposal while a counteroffer is pending. Administration, HOD, Director, Finance and COO receive updates according to the event and role.

## 3. Department and role map

| Role or department | Responsibilities and handoffs |
| --- | --- |
| **Investment Advisor** | Works on assigned enquiries and own prospects. Selects company and project, registers leads, helps clients set up portal access, enters concession proposals and revisions, and records in-person price acceptance. Opens or prefills the application, attaches the passport photo, submits a signed client copy when applicable, issues or revises offers, records signed paper offers, submits payment evidence, and prepares agreements. |
| **Marketing and Sales HOD** | Sees prospects and transactions belonging to supervised IAs. Assigns enquiries and coordinates inspections. Reviews a concession and forwards it to the Director or returns it to the IA. |
| **Director** | Gives final concession approval, sends counteroffers, or returns a price for revision. Approves and publishes projects. Monitors sales, negotiations, prices, payments, documents and later stages. |
| **COO** | Monitors the sales pipeline and receives relevant escalation and handover updates. Final concession approval is assigned to the Director. |
| **Administration** | Monitors prospects and workflow alerts, can manage projects with the appropriate permission, reviews submitted KYC and may request corrections before an offer is issued, opens the official client account and file once a receipt exists, signs the agreement, and records handover and ownership transfer. |
| **Finance** | Can see registered prospects and transactions, with customer-level listed price, agreed expected amount and approved discount in the Finance table. Reviews payment evidence, verifies payments, triggers company receipts, tracks partial and full payments and outstanding amounts, and signs or returns the agreement. Payment verification is a Finance action. |
| **Legal** | Works on transactions at documentation and later stages. Uses the internally completed agreement to prepare investment documents, uploads them, marks them ready, then issues them. Can record a legal correction request while the transaction is in documentation. |
| **Super Admin** | Assigns roles, sets IA supervision, configures the offer bank account and agreement payment policy, and manages projects where permitted. Departmental approval and signing actions use their own role and permission checks. |
| **Customer** | Uses a verified email and password to access linked transactions. Can request inspections, see concessions, respond to a price, fill and submit KYC, preview the saved application, read and sign the current offer, report payment, and view receipts and issued documents. |

## 4. Supporting workflows

### Projects, enquiries and inspections

```mermaid
flowchart LR
    P["Authorized staff creates or updates project"] --> D["Director reviews and publishes when ready"]
    D --> C["Active project appears in catalogue"]
    C --> E["Public enquiry"]
    C --> I["Public or client inspection request"]
    E --> H["HOD assigns to IA"]
    H --> A["IA converts enquiry to prospect"]
    I --> J["Staff coordinate booking"]
    J --> K["Confirmed or rescheduled"]
    K --> L["Completed or cancelled"]
```

- IA prospect registration starts with a company selection. **Hall 7 Real Estate Company** shows active Hall 7 projects. **Step 1 Projects Development Limited** includes **District 57 Estate at Karsana East** with **Shops**, **Lands**, and **Church**. An upcoming project without a configured price must be activated before it can be used to save a prospect.
- The Hall 7 catalogue also has parent and child project relationships, including Bridge Apartment and Town Houses and its developments.
- An inspection is managed separately from the transaction stage. Successful inspection updates can notify the requester. Inspectors use Lagos time when scheduling.
- An email invite is sent or an existing verified client login is reused. The client uses the same verified email to link to the existing transaction. The current migration chain implements manual enquiry assignment through the HOD.

### Application, offer and payment rules

- The client or IA can fill KYC. The IA can start and save a draft with a passport photograph. Final submission requires the passport photograph and a declaration. The saved application can be previewed before or after submission. A draft stays at Application. Submission enables offer issuance.
- Submitted application PDFs use the project-specific form, an **ORIGINAL** label and a faded Hall 7 mark. The application preview remains available. The separate KYC, passport photograph and application PDF download buttons have been removed from the transaction interface.
- Every new offer uses a unique reference in the format `H7/ADMS/ADM/OFFER/MM/YYYY/NNNN`. The issued offer stores its version, issuer, client and property details, agreed price, payment plan and configured bank account. The purchaser can preview or download the letter and sign by entering their name. The IA can record a signed paper offer.
- The client pays using the configured account and reports payment with evidence, amount and bank reference. Finance verification records the receipt and recalculates the balance. The payment plans are Outright payment, 3 months, 6 months, 12 months and 18 months. The current implementation stores the plan as a term and supports installment reporting.
- The agreement payment policy controls whether an initial verified payment is sufficient or full payment is required. Both Administration and Finance sign the same version. A return for correction creates a new version on resubmission and the required signatures are collected again.

### Notifications, memos and reporting

```mermaid
flowchart LR
    A["Workflow action or staff sends memo"] --> B["Create notification for eligible recipients"]
    B --> C["Unread banner on recipient dashboard"]
    C --> D["Open the related memo or record"]
    C --> E["Mark as read"]
    E --> F["Item leaves the unread banner"]
    M["Staff selects one colleague"] --> N["Private memo thread"]
    N --> O["Participants reply in the same thread"]
    N --> B
    O --> B
```

- Each dashboard offers role-specific quick actions, a transaction table or pipeline, reference and stage filtering, metrics and notifications. Finance figures distinguish listed price from the final expected amount. The row-level approved discount is the listed price less the approved price. Aggregate discount metrics combine transactions.
- Staff can search the memo directory, filter by role and message one eligible staff member. Each thread is private to its participants. Replies reuse the same thread. Customers cannot access staff memos.
- Operational events create stage history and audit records. Dashboards receive notification updates through a user-filtered Realtime subscription.

## 5. Implementation map

| Area | Entry point and source of truth |
| --- | --- |
| Public pages and authentication | [Public pages](../app/pages) and [Supabase Auth setup](../README.md). Nitro APIs validate the bearer token, verified email and active profile through [auth helpers](../server/utils/auth.ts). |
| Department dashboards | [Workspace overview](../app/components/SalesOverview.vue), [role shortcuts](../app/utils/workspace-overview.ts) and the [workspace API](../server/api/workspace.get.ts). |
| Prospect, assignment and catalogue | [Prospect form](../app/pages/dashboard/marketing-sales/register.vue), [intake API](../server/api/intake) and [project APIs](../server/api/projects). Ownership and scope are enforced in the database. |
| Sale commands and records | [Transaction interface](../app/pages/transactions/%5Bid%5D.vue), [action visibility](../app/utils/transaction-actions.ts), [transaction API](../server/api/transactions) and [current sale workflow migration](../supabase/migrations/20261207001200_client_offer_letters.sql). The database checks the actor, locks the transaction and records the state change. |
| Pricing decisions | [Concession API](../server/api/concessions) and [current Director decision migration](../supabase/migrations/20261207000500_director_agreed_price_handoff.sql). |
| Documents and storage | [PDF layout](../server/utils/application-letter.ts), [transaction document API](../server/api/transactions), private Supabase buckets, transaction-scoped paths and short-lived download links. The current upload route caps files at 3 MB. |
| Communication | [Memo interface](../app/pages/dashboard/memos.vue), [memo API](../server/api/memos) and [memo database migration](../supabase/migrations/20261206001400_internal_memos.sql). |

The primary data relationship is **customer → transactions → workflow records**. A sale references one prospect, one advisor and one project. Concessions, application forms, versioned offers, payments, receipts, client files, agreements, investment documents, stage history and audit events link back to that sale. Staff and client permissions are enforced with database row-level security and server checks, in addition to filtering visible UI actions.

## 6. Scope for the next developer

- A random IA assignment for new self-registered customers does not appear in the current migration chain. The existing portal linkage matches a verified email to a known customer. HOD assignment applies to the enquiry queue.
- The application records bank transfers and proof of payment. An integrated payment gateway or automatic installment billing is outside the current workflow.
- IRM, Projects and Innovation Studio, architectural allocation maps, and physical client signature verification for investment-document collection do not have dedicated workflows or roles in the current repository. The digital path currently goes from Legal document issuance to Administration recording handover and ownership transfer.
- The current settings expose one offer payment account. Confirm the intended payment account for each company before live use. Check that the live database has the current migration chain before testing the handoffs.

## 7. Demonstration sequence

1. In **Users & settings**, confirm test staff roles, IA supervision and the offer bank account.
2. Register a sample prospect using the IA role and link a test customer portal account.
3. Run one listed-price sale and one negotiated sale. For the negotiated sale, send a counteroffer, return it for revision, and approve the agreed price.
4. Save an IA-assisted KYC draft, preview it, and submit it. Issue the offer and sign it as the customer.
5. Report a payment. Verify it as Finance, confirm receipt creation, and open the client file as Administration.
6. Submit the agreement as IA and sign the same version as Administration and Finance. Issue an investment document as Legal, then record handover and transfer as Administration.
7. Send an internal memo between departments and confirm that it appears in the recipient’s unread banner.
