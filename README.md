# Hall 7 ERP

Nuxt 4 and Nitro application for a single real estate company. Supabase provides PostgreSQL, Auth, private file storage, and notifications. Amounts use Nigerian Naira and operational dates use Africa/Lagos.

## Run locally

1. Install Node.js 24 and run `npm ci`.
2. Copy `.env.example` to `.env`. Set the project URL and publishable or anon key under the public variables. Set the service-role key under `NUXT_SUPABASE_SERVICE_KEY` on the server only.
3. Apply the migrations in `supabase/migrations` to a development Supabase project with `supabase db push`. Apply the same migration history to staging and production through the deployment pipeline.
4. Enable email confirmation in Supabase Auth. Set the Site URL to the application origin and allow `<origin>/auth/confirm` in the redirect allowlist. The default confirmation and recovery links support PKCE for the device that requested the link. For cross-device links, configure email templates using `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` for sign-up and `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` for recovery.
5. Start the server with `npm run dev` and open `http://localhost:3000`.

### Retry the onboarding migration in Supabase

If the SQL Editor appended `ALTER TABLE sale ENABLE ROW LEVEL SECURITY` and reported an unterminated dollar quote, open a new SQL Editor query and paste the entire raw contents of [the corrected onboarding migration](supabase/migrations/20261206001300_client_onboarding.sql). Run the full query with no text selected. The file can be retried if the earlier attempt ran only the setup statements. It already enables RLS and defines the policies for its new records.

If you already manage this database through tracked Supabase CLI migrations, use `supabase db push --dry-run` to review what will run on the linked project, then apply the migration through your usual CLI workflow.

### Run the lead-field removal in Supabase

Copy the complete raw SQL for [removing Quantity and Alternative phone](supabase/migrations/20261206001700_remove_prospect_quantity_and_alternative_phone.sql). In the Supabase SQL Editor, paste it into a new query and run it with no text selected. The last line must be `$remove_lead_fields$;`. The single statement updates both workflow functions and drops both columns together.

From the project folder in PowerShell, this copies the entire file to your clipboard.

```powershell
Get-Content -Raw -LiteralPath 'supabase/migrations/20261206001700_remove_prospect_quantity_and_alternative_phone.sql' | Set-Clipboard
```

## Bootstrap Super Admin

Register and verify the intended employee through the public registration page. In the Supabase Table Editor, a database operator can open `public.profiles`, find the employee by their verified email address, and use the `system_role` foreign-key picker to select the `super_admin` entry from `public.roles`. Saving the profile also updates its role membership and records the change in the audit log.

Sign in again and open **Users & settings**. Assign departmental roles and connect each advisor to a supervising HOD. Configure the company payment account before any advisor generates an offer. Add real projects in **Property projects** and publish them once they are ready. The sales agreement payment policy defaults to a verified initial payment.

## Marketing and Sales

An Investment Advisor saves a lead from the Marketing and Sales dashboard. The lead and its transaction stay with the registering advisor. Other advisors cannot see or manage the lead. The supervising HOD, Administration, and Director can review it. Administration receives a notification when the advisor saves the lead and when the advisor submits a concession. The HOD's escalation also notifies the COO.

Registration alerts go to active, verified users with the Director or Administrative Officer role and to the IA's assigned HOD. A Super Admin can set the assignment under **Users & settings → Advisor supervision**. The workspace recovers missing registration alerts for open prospects when an eligible recipient opens or refreshes their dashboard after setup.

Start a concession when the prospect requests further price negotiation. The supervising HOD forwards it to the Director of Sales. Only the Director can give final price approval or send a counteroffer to the client's portal. The assigned IA and supervising HOD can see the counteroffer and the client's reply. An accepted counteroffer goes to the Director for final approval. Once the price is agreed and approved, the advisor sends the application. A prospect who accepts the standard price can skip concession review.

The application requires separate passport and KYC attachments. Administration reviews it, then the assigned advisor generates the offer using the configured company payment account. The client can accept it in the portal or return a signed paper copy. A payment report notifies Administration and Finance. Finance verification creates the company receipt and moves the transaction to Client account. Administration issues a unique Hall 7 number per client and opens the sales folder. Additional purchases use the same client number and a separate folder.

The advisor prepares the sales agreement after the client account is ready and the payment policy is met. Administration and Finance must sign the same agreement version before Legal prepares investment documents. Administration records handover and ownership transfer. Management can view the sales pipeline and inspection statuses across departments.

Open concessions awaiting Administration escalation or a COO decision return to the Director's queue. Previous decisions remain in the transaction history.

Directors can approve and publish an upcoming project from **Project approvals**.

## Internal memos

Staff can use **Internal memos** to contact a specific colleague. Use the role filter when choosing a recipient. Replies stay with the original subject and notify the other participant in the ERP. Each conversation is visible to its two staff participants. Apply the internal memos migration before using the tab.

If the memo tables exist but `to_regprocedure('public.erp_send_memo(uuid,uuid,text,text)')` returns `NULL`, run the complete [internal memos migration](supabase/migrations/20261206001400_internal_memos.sql) again. It preserves existing conversations and messages, restores the database functions and policies, and asks Supabase to reload its API schema.

### Client portal setup emails

Apply the prospect portal access migration and allow `/auth/confirm?portal=setup` on each approved Hall 7 origin in Supabase Auth Redirect URLs. Keep email signups enabled and configure Auth email delivery for client addresses. The IA enters the client’s email when registering a prospect. Supabase sends a one-time link for the client to set their password. If sending fails, the assigned IA can retry from the saved transaction.

## Verify

- `npm run typecheck` for strict TypeScript checking.
- `npm test` for embedded PostgreSQL integration tests that apply the migration chain. The test harness supplies minimal Auth and Storage schemas.
- `npm run build` for a production build.
- `npm run test:e2e` for public-page and route-guard browser tests using Microsoft Edge.
- `npm run db:types` to regenerate TypeScript database types after a migration.

Private files use transaction-scoped paths and downloads expire after 60 seconds. The upload limit through Nitro is 3 MB per file. Persistent notifications use a user-filtered Realtime subscription on the workspace. The database serializes transaction changes on the sale row and records the action in the same transaction as the resulting stage update.

## Staging and production

Deploy Nuxt to Vercel and connect separate Supabase projects per environment. Supply approved document templates and actual project information before first use. The repository includes basic PDF layouts and configurable offer text. Verify Auth email delivery, Storage behavior, RLS, concurrent decisions, Realtime delivery and the departmental handoffs against the staging project. Configure backup retention and restore drills, monitoring, and the organization's privacy and retention settings for customer data.

