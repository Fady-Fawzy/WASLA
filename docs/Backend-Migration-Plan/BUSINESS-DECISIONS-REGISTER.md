# WASLA owner decision register

Status: open recommendations, not approved business rules. Date: 2026-12-01 (Africa/Cairo). Current planning creates no source or database changes. BD-01 through BD-18 remain awaiting a recorded owner/team response as specified; an example payload or demo is not approval. The schema-only scope decision recorded below is already confirmed.

## Confirmed schema-only migration scope — closed

Owner-confirmed on 2026-12-01: convert the entire approved 29-business-table schema, preserving all columns, primary/composite/foreign keys, constraints, defaults, identities and relationships. Generate PostgreSQL implementation and Prisma migrations from an empty database. Do not perform ETL, record export/import or transfer existing SQL Server records; no data-transfer workstream or acceptance gate is required. Preserve schema.txt unchanged. No further owner clarification is required for this scope. Remaining date, equality and precision decisions concern schema/API semantics and newly created data, not conversion of old records.

## Confirmed rules that must not be reopened by interpretation

Account statuses are exactly Active/Inactive/Pending. Worker termination atomically sets Inactive, clears Task_ID and Assignment_date, and sets availability false, preserving both rows and references; no assignment history. Payment.Admin_id means Verified By Admin only. Exactly three internal transfer directions are supported with one warehouse when applicable. PMRs are independent of transfers. On hold/Completed projects are operationally read-only; only authorized Admin may reactivate On hold. Workers access their one current assigned task and never self-approve completion. These invariants do not authorize new persistent review tables, multiple assignments or stock reservations.

## Decision priority and independent progress

Resolve BD-07/10/11/12/13 and the technical contracts in BD-18 before declaring foundational production behavior stable. BD-01/02/03/04/05/06/08/14/15/16/17 block their affected workflows only after implementation itself is approved. Database structural mapping, independent reads, validation and nonblocked domain work can then proceed. An unresolved mandatory acceptance feature still prevents a full-migration/main-release completion claim.

| ID | Decision | Approval / blocking scope |
| --- | --- | --- |
| BD-01 | Payment creation, verification and rejection | Mandatory owner decision; blocks the complete ADM-014/015 flow. |
| BD-02 | Persisted internal transfer type literals | Mandatory owner confirmation of literals; blocks ADM-010 write contract freeze. |
| BD-03 | Transfer posting time and stage policy | Mandatory owner approval; blocks stock-mutating ADM-011 and transfer lifecycle tests. |
| BD-04 | Absolute stock consumption under concurrency | Owner/team contract approval required; no database-column change. Blocks ENG-009 production writes. |
| BD-05 | Persistent Worker completion review | Mandatory owner decision for persistent structured review; no schema change authorized here. |
| BD-06 | Applicant/recruitment storage and retention | Mandatory owner approval for durable intake and PII policy. |
| BD-07 | Revocable sessions, password recovery and delivery | Mandatory owner approval of infrastructure and recovery policy; blocks production auth/recovery acceptance. |
| BD-08 | Avatar persistence | Mandatory owner approval for storage/persistence; no source change in planning. |
| BD-09 | Pagination, list completeness and reports | Owner/team approval of limits/aggregate scope required; proposed reports need explicit approval. |
| BD-10 | Admin authority, account transitions and staff provisioning | Mandatory owner policy approval before privileged writes and ADM-018; no new visual staff form without separate product approval. |
| BD-11 | Timestamp and business-date convention | Owner agreement is required for the API/business-date convention only; schema-only migration scope is already confirmed and no record-conversion approval is needed. |
| BD-12 | String comparison/collation compatibility | Mandatory owner approval for a semantic difference; technical proof is required even without a model change. |
| BD-13 | Decimal JSON and UI precision | Owner/team contract approval required if wire scalar types change; no business-column change. |
| BD-14 | Independent PMR status transitions | Mandatory owner approval of transitions; ADM-017 remains pending. |
| BD-15 | Quotation issuance and project lifecycle details | Mandatory owner policy confirmation; blocks affected issuance/start transitions, not independent reads. |
| BD-16 | Supplier offer acceptance, CMR closure and external receipts | Mandatory owner approval for closure/receiving/revision scope. |
| BD-17 | Recipient policy and historical contact projections | Mandatory owner policy confirmation; COMM-005 schema needs team agreement. |
| BD-18 | Contract freeze, proposals and new UI scope | Owner approval of this blueprint is required; individual business/schema/persistence decisions remain separate. Team review freezes compatible technical projections. |

## BD-01 — Payment creation, verification and rejection

**Status:** Awaiting decision.

**Existing behavior:** paymentService.createPayment forwards adminId; schemaDemoStore creates Pending with a null verification date. Admin verify and schema preview disagree about rejection timestamps.

**Database limitation:** Payment.Admin_id is NOT NULL and exclusively Verified By Admin; no creator or pending-payment store.

**Frontend dependency:** Admin Finance review/create controls and Supplier payment history depend on truthful states.

**Backend implication:** POST/verify/reject cannot implement the present complete Pending lifecycle without inventing a verifier. Existing payment reads can be scoped independently.

**Available options:** A: create a row only when an authorized Admin actually verifies. B: separately approve nullable verifier/schema design. C: approve external durable pre-verification storage, without pretending it is in the 29 tables.

**Risks:** A omits persistent Pending/rejected drafts; B changes the approved model; C adds retention/consistency infrastructure. An arbitrary Admin is never an option.

**Recommendation (not approved):** Keep affected writes blocked now. Propose verified-only final insertion if the owner accepts its workflow limits; otherwise obtain a separate approved schema/storage design. Do not reinterpret Admin_id.

**Is owner approval mandatory?** Mandatory owner decision; blocks the complete ADM-014/015 flow.

**Evidence:** `schema.txt:413–435`; `frontend/src/services/domains/paymentService.js:30`; `frontend/src/services/demo/schemaDemoStore.js:629`; `frontend/src/pages/admin/operations.js:171`.

## BD-02 — Persisted internal transfer type literals

**Status:** Awaiting decision.

**Existing behavior:** Warehouse to Project is seeded; Project to Project occurs in an invalid same-project test, and no confirmed Project-to-Warehouse literal exists.

**Database limitation:** MTtype is varchar(50) with no enum/check; TransferringDetails has three nullable FKs.

**Frontend dependency:** Existing forms send type text, while detail drawers display it.

**Backend implication:** Validate exactly the three approved route shapes and check a confirmed type-to-route mapping.

**Available options:** A: approve exact strings matching business directions. B: introduce API codes with an explicit string mapping in Frontend services.

**Risks:** Treating an invalid test literal as approval or silently renaming values can break filters and persisted application records.

**Recommendation (not approved):** Approve a canonical string set before create/status APIs and freeze those stored literals before implementation (no SQL Server record conversion applies). Never add warehouse-to-warehouse routing.

**Is owner approval mandatory?** Mandatory owner confirmation of literals; blocks ADM-010 write contract freeze.

**Evidence:** `schema.txt:369–381,614–639`; `API-DATA-CONTRACTS.md:788–800`; `frontend/src/services/demo/schemaSeed.js:133`.

## BD-03 — Transfer posting time and stage policy

**Status:** Awaiting decision.

**Existing behavior:** Admin operations debit at Dispatch and credit at Confirm receipt; schemaDemoStore, also used by domain-service previews, posts both at Received. Neither preview is production authority.

**Database limitation:** No reservation or separate in-transit ledger. MTstatus plus fixed lines can represent committed stage, but after-dispatch reversal policy is absent.

**Frontend dependency:** Admin actions/stocks and Engineer stock/transfer read models currently disagree.

**Backend implication:** Status transitions and all associated stock changes must commit together, with source recheck and duplicate-stage guards.

**Available options:** A: debit at dispatch, credit at receipt. B: debit and credit atomically at receipt. Decide rejection, interruption, On hold/Completed endpoints and cancellation after dispatch explicitly.

**Risks:** A reduces available totals while in transit, requiring a derived in-transit report; B leaves dispatched stock available for other consumption before receipt. Neither implies reservations.

**Recommendation (not approved):** Recommend A to match the Admin operational UI, with Pending→Approved→Dispatched→Received and rejection only before dispatch, subject to owner approval. Derive in-transit quantities from immutable lines/status. Do not invent cancellation/reversal or an operational write exemption for read-only projects.

**Is owner approval mandatory?** Mandatory owner approval; blocks stock-mutating ADM-011 and transfer lifecycle tests.

**Evidence:** `frontend/src/pages/admin/operations.js:186–220`; `frontend/src/services/demo/schemaDemoStore.js:587–625`.

## BD-04 — Absolute stock consumption under concurrency

**Status:** Awaiting decision.

**Existing behavior:** inventoryService sends consumedQuantity only; the form delta is converted from the current stock in the browser.

**Database limitation:** ProjectStock has Allocated_Quantity and Consumed_Quantity, no version/timestamp or usage ledger.

**Frontend dependency:** Engineer consumption forms must preserve their current appearance while carrying a safe expected value.

**Backend implication:** A row lock validates balance but cannot detect a stale absolute total.

**Available options:** A: keep absolute consumedQuantity and add expectedConsumedQuantity plus expectedAllocatedQuantity to the request. B: use an agreed ETag. C: switch to delta with a separate retry/idempotency design.

**Risks:** Blind absolute writes lose updates; unkeyed delta retries double-consume. An ETag requires keeping response metadata through the client.

**Recommendation (not approved):** Recommend A with exact decimal strings and compare-and-set under transaction. Return 409 on stale base; reload and require deliberate resubmission. No automatic POST/PATCH replay after ambiguous network failure.

**Is owner approval mandatory?** Owner/team contract approval required; no database-column change. Blocks ENG-009 production writes.

**Evidence:** `frontend/src/services/domains/inventoryService.js:54–60`; `frontend/src/services/schema/waslaSchema.js consumption validator`; `schema.txt:672–691`.

## BD-05 — Persistent Worker completion review

**Status:** Awaiting decision.

**Existing behavior:** WorkerPage supports startTask and message. workerState rejects completeTask and submitCompletionRequest; WorkerSections shows an unavailable daily-update notice.

**Database limitation:** No request/review table, submitted-by/reviewed-by fields or review dates; task status alone cannot represent per-worker review history when a task has multiple workers.

**Frontend dependency:** Current start/messages/detail/profile controls can be integrated. A new structured completion control is not already an implemented UI workflow.

**Backend implication:** Do not grant Workers Completed permission or disguise messages as a structured approval ledger.

**Available options:** A: communicate readiness through existing Messages, with scoped Engineer status approval. B: approve a precisely limited task-state design. C: separately approve a request/review schema change.

**Risks:** A is human communication, not persistent review tracking; B loses attribution/history; C changes the model and likely UI scope.

**Recommendation (not approved):** Use existing Messages for supported communication, and keep the mandated structured submission/review feature explicitly blocked until the owner selects an approved representation. Do not declare it complete.

**Is owner approval mandatory?** Mandatory owner decision for persistent structured review; no schema change authorized here.

**Evidence:** `frontend/src/pages/worker/WorkerPage.jsx:146–158`; `frontend/src/pages/worker/workerState.js:186–192`; `frontend/src/pages/worker/WorkerSections.jsx:257`; `schema.txt:100–116,268–289`.

## BD-06 — Applicant/recruitment storage and retention

**Status:** Awaiting decision.

**Existing behavior:** Public submit requires a nonempty receipt id; Admin review reads items and excludes Finance. Preview storage is in memory.

**Database limitation:** No application table and no Applicant account subtype.

**Frontend dependency:** SignUpPage Applicant branch and Admin JobApplications are mounted, separate from the Admin workspace gate.

**Backend implication:** Cannot claim successful durable intake using memory or creating UserAccount/Worker/Engineer rows.

**Available options:** A: approve a separate durable recruitment system/store. B: approve a separate schema change. C: keep intake unavailable.

**Risks:** PII retention/access, duplicate submissions and lost receipts need policy; either durable choice is new infrastructure/model scope.

**Recommendation (not approved):** Keep REC-001/002 blocked until storage, retention, receipt IDs, retries and server access policy are approved. Never email/store real applicant submissions as an improvised replacement.

**Is owner approval mandatory?** Mandatory owner approval for durable intake and PII policy.

**Evidence:** `frontend/src/services/domains/jobApplicationService.js:4–43`; `frontend/src/pages/admin/AdminPage.jsx:125–132`; `API-DATA-CONTRACTS.md:2036–2065`.

## BD-07 — Revocable sessions, password recovery and delivery

**Status:** Partially decided (2026-12-04). Sessions: option B, PostgreSQL persistence in a separate `auth."Session"` table (outside the 29 dbo tables) with opaque HttpOnly cookies, token digests, absolute TTL and password-hash fingerprint binding. Password recovery and mail delivery remain undecided.

**Existing behavior:** HTTP uses credentialed cookies; signOut clears local state even after failure. Recovery routes exist in services but have no Backend.

**Database limitation:** No session, revocation or recovery-token business tables.

**Frontend dependency:** AuthContext bootstraps /auth/me, needs logout/recovery/status guarantees and currently treats every 401 as expiry.

**Backend implication:** Signed cookies alone do not establish immediate single-session revocation or one-time reset.

**Available options:** A: approve an infrastructure session/recovery store such as Redis plus a mail provider. B: approve separate schema persistence. C: explicitly limited development-only memory; not production.

**Risks:** A adds operational dependencies; B changes the model; C loses state on restart and cannot pass production availability/revocation gates.

**Recommendation (not approved):** Recommend A with opaque cookie sessions, token digests/TTL, atomic reset-token consumption and current-password-hash binding. On password update, every authenticated request checks a credential fingerprint so a failed bulk session cleanup cannot preserve old sessions. Do not claim a PostgreSQL+Redis distributed transaction: failed reset writes fail safely and require a new token. Approve lifetimes, delivery sender, quotas and outage behavior.

**Is owner approval mandatory?** Mandatory owner approval of infrastructure and recovery policy; blocks production auth/recovery acceptance.

**Evidence:** `frontend/src/services/api/apiClient.js:91–143`; `frontend/src/context/AuthContext.jsx:24–104`; `schema.txt:21–34`.

## BD-08 — Avatar persistence

**Status:** Awaiting decision.

**Existing behavior:** profileService allows a JPEG data URL up to 160000 characters or null; profile text fields map to SQL.

**Database limitation:** No avatar column or attachment table.

**Frontend dependency:** AccountPage and useAccountProfile expect the returned avatar to roundtrip.

**Backend implication:** Do not return an echoed image as if it was saved or add an unauthorized column.

**Available options:** A: approved object storage keyed by user with controlled read/write/deletion and backup policy. B: separately approve schema storage. C: keep durable photo updates unavailable.

**Risks:** A needs ownership/security and retention; B changes the model; C retains a visible unavailable capability until approved.

**Recommendation (not approved):** Recommend A only after storage approval; serve an authorized reference consistently from /auth/me and profile response. Implement independent text-profile updates first.

**Is owner approval mandatory?** Mandatory owner approval for storage/persistence; no source change in planning.

**Evidence:** `frontend/src/services/domains/profileService.js:15–46`; `frontend/src/hooks/useAccountProfile.js:15–38`; `API-DATA-CONTRACTS.md:278–295`.

## BD-09 — Pagination, list completeness and reports

**Status:** Awaiting decision.

**Existing behavior:** normalizePage supports metadata, but shells consume one page; message thread grouping uses only that page. Reports aggregate loaded arrays.

**Database limitation:** No new tables needed for paging/derived counts; there is no persisted thread/notification table.

**Frontend dependency:** Directories, selectors, overview KPIs and histories cannot silently treat 20 items as the whole authorized workspace.

**Backend implication:** Need deterministic ordering, bounded pages, complete lookup policy and server aggregates or deliberate page accumulation.

**Available options:** A: server paging plus tested service-side accumulation for bounded selectors and explicit aggregate/detail contracts. B: return all scoped data with a documented small-data limit. C: approve report endpoint ADM-021 for scalable aggregate reads.

**Risks:** B does not scale; careless A drops records or loops; current message grouping may split contacts across pages.

**Recommendation (not approved):** Recommend A with default 20/max 100 as proposed limits, key-tied stable ordering, abort-aware fetches and explicit failure when totals exceed a safe configured workspace bound. Approve ADM-021 before relying on it. Do not introduce hidden visual pagination or misleading totals.

**Is owner approval mandatory?** Owner/team approval of limits/aggregate scope required; proposed reports need explicit approval.

**Evidence:** `frontend/src/services/domains/serviceRuntime.js:51`; `frontend/src/services/domains/messageService.js:20–25`; `frontend/src/pages/admin/Reports.jsx`; `API-INTEGRATION-STATUS.md:122`.

## BD-10 — Admin authority, account transitions and staff provisioning

**Status:** Decided (2026-12-05). Three admin types, stored in `Administrator.Atitle` (no schema change; migration 0004 turns every existing admin into a General Admin):
- **Super Admin** — exactly one, created with `npm run admin:create`; sees and does everything; the only one who creates admins (General or Material, default `Active`) or changes another admin's status. Nobody changes the Super Admin's status.
- **General Admin** — everything except creating admins and material handling; verifies client payments.
- **Material Admin** — materials, warehouses, stock, project material requests, transfers, company material requests, supplier offers and recording supplier payments; plus messages and complaints.
- Every type may read the lookups pages need (accounts, projects, materials, warehouses). An admin whose title is not one of the three types is refused everywhere (`ADMIN_TYPE_UNKNOWN`).
- Engineers and Workers join only through the job application sign-up; public sign-up stays Client/Supplier (`Pending`).

**Existing behavior:** Admin preview defaults non-Finance to CEO and permits UI sections through profiles. Accounts accept three literals, but allowed transitions and staff initial status are unsettled.

**Database limitation:** Adepartment/title are free text; no permissions table or subtype-exclusivity constraint; default account status is Pending.

**Frontend dependency:** Live Admin must not inherit CEO by default. A new staff creation dialog is not authorized merely because its endpoint is required.

**Backend implication:** Require an approved department/action matrix, fail-closed unknown roles, and a controlled initial Administrator provisioning procedure.

**Available options:** A: approve a code/config permission matrix using existing departments. B: separately design new permission persistence. Decide self-deactivation, staff initial state and any transition back to Pending.

**Risks:** A needs versioned policy; B changes business model. Self-lockout and non-Active staff provision can block access; auto-CEO creates escalation.

**Recommendation (not approved):** Recommend A; derive identity only from session/subtypes. Preserve atomic Worker termination. Provision the initial Admin by an explicitly authorized procedure with a non-hardcoded secret; never public Admin registration or automatic seed credentials.

**Is owner approval mandatory?** Mandatory owner policy approval before privileged writes and ADM-018; no new visual staff form without separate product approval.

**Evidence:** `frontend/src/pages/admin/AdminPage.jsx:285–295`; `frontend/src/pages/admin/operations.js:1–24,102–134`; `schema.txt:21–116`.

## BD-11 — Timestamp and business-date convention

**Status:** Awaiting decision.

**Existing behavior:** SQL DATETIME2(0) has no offset, while API examples and JS Date usage include Z; source default is SYSDATETIME.

**Database limitation:** No zone is stored with timestamps. DATE is a calendar value.

**Frontend dependency:** Dates, quote expiry, assignment defaults and inspection scheduling use local business days.

**Backend implication:** Blindly appending Z changes meaning. The database session timezone controls a wall-clock timestamp default.

**Available options:** A: define newly created timestamp values using the Africa/Cairo business timezone and explicit API conversion. B: use an approved UTC convention for newly created event timestamps. Both preserve timestamp(0) column semantics and calendar-only DATE fields; neither includes conversion of existing SQL Server records.

**Risks:** DST ambiguous/nonexistent times and midnight conversions can change due dates or expiry.

**Recommendation (not approved):** Recommend B for newly created event times, preserving timestamp(0) columns and explicit UTC session configuration after approval; keep DATE as YYYY-MM-DD. Validate rounding, timezone and DST semantics with synthetic fixtures. Existing SQL Server values are not read or converted as migration inputs.

**Is owner approval mandatory?** Owner agreement is required for the API/business-date convention only; schema-only migration scope is already confirmed and no record-conversion approval is needed.

**Evidence:** `schema.txt:28,158,304,335,354,372,391,417,422`; `frontend/src/utils/dateFormat.js`; `API-DATA-CONTRACTS.md:19`.

## BD-12 — String comparison/collation compatibility

**Status:** Awaiting decision.

**Existing behavior:** Local WASLA_DB uses SQL_Latin1_General_CP1_CI_AS. Uemail UNIQUE and string Material/PAY_ref keys rely on source equality rules.

**Database limitation:** PostgreSQL varchar length/equality and ICU behavior are not automatically SQL Server equivalents.

**Frontend dependency:** Email identity, duplicate errors, material selection/search and payment reference lookup depend on stable keys.

**Backend implication:** Need case/accent/trailing-space and Unicode compatibility tests for every string key family.

**Available options:** A: prove an ICU-based/canonicalization strategy without hidden data changes. B: explicitly approve changed equality semantics with collision/data review.

**Risks:** Nondeterministic collation may affect pattern operators on the selected major; lowercasing or trimming stored keys may merge records.

**Recommendation (not approved):** Treat equality compatibility as a release gate. Prototype and compare fixtures in isolated databases after environment approval; do not claim a collation match from its name. Any semantic deviation or data normalization requires owner signoff.

**Is owner approval mandatory?** Mandatory owner approval for a semantic difference; technical proof is required even without a model change.

**Evidence:** `schema.txt:25,136–141,413–435`; `current read-only DATABASEPROPERTYEX collation result`; `POSTGRESQL-SCHEMA-MAPPING.md`.

## BD-13 — Decimal JSON and UI precision

**Status:** Awaiting decision.

**Existing behavior:** Prisma needs exact Decimal storage, but current mappers call Number for money/quantities and validators serialize JS numbers.

**Database limitation:** NUMERIC(18,2)/(18,3) can represent values beyond exact JS Number precision; no extra precision field exists.

**Frontend dependency:** Existing amounts, consumption and form roundtrips must preserve visual formatting while retaining exact values.

**Backend implication:** Never compute stock/financial truth with binary floats or silently round excess input scale.

**Available options:** A: decimal strings over HTTP and exact raw values in API state, formatted only for display. B: explicitly approve restricted numeric ranges; C: add a vetted frontend decimal helper after dependency review.

**Risks:** Keeping Number as the source of truth can change cents/quantities; B reduces valid SQL range; C adds a dependency.

**Recommendation (not approved):** Recommend A; mappers must preserve exact raw strings for edits/CAS, while using current visual components. Freeze string/number compatibility and max-scale rejection before implementation.

**Is owner approval mandatory?** Owner/team contract approval required if wire scalar types change; no business-column change.

**Evidence:** `frontend/src/services/api/mappers.js:32,122,235–253,296–362`; `schema.txt DECIMAL columns`; `API-DATA-CONTRACTS.md:19`.

## BD-14 — Independent PMR status transitions

**Status:** Awaiting decision.

**Existing behavior:** Creation uses Pending and a fixture Approved; the owner confirms independent Fulfilled. Admin currently lists PMRs read-only.

**Database limitation:** No transfer FK or delivered/partial quantity tracking.

**Frontend dependency:** Admin Inventory needs a reviewed status command and Engineer PMR views need truthful state.

**Backend implication:** Status updates must preserve all requested lines and have no implicit inventory effect.

**Available options:** A: approve a minimal full-request transition matrix. B: separately scope partial/multi-stage fulfillment with a model change.

**Risks:** Invented delivered quantities or implicit transfers break approved independence.

**Recommendation (not approved):** Recommend A only after allowed transitions/rejection policy are confirmed. Fulfilled never requires a transfer ID. Keep partial/multi-stage tracking out of scope.

**Is owner approval mandatory?** Mandatory owner approval of transitions; ADM-017 remains pending.

**Evidence:** `schema.txt:440–457,562–581`; `frontend/src/services/domains/inventoryService.js:66–88`; `API-DATA-CONTRACTS.md:1342–1355`.

## BD-15 — Quotation issuance and project lifecycle details

**Status:** Awaiting decision.

**Existing behavior:** Client acceptance requires unexpired Pending quote and no accepted sibling. Old handoff requires approved WR for quotation issuance, but the demo create path does not enforce it. Projects default Planning in validation.

**Database limitation:** No SQL unique accepted-quote or project-per-quote rule; lifecycle fields are unconstrained strings except numeric/date checks.

**Frontend dependency:** Existing Admin review/project actions and Engineer operational permissions need one consistent state matrix.

**Backend implication:** Lock the parent WR/quote for single-acceptance/single-service-use; do not invent new UNIQUE constraints.

**Available options:** A: require Approved WR before quoting and an explicit Planning→In progress Admin start. B: approve a different issuance/start matrix. Also confirm budget vs quote linkage and Completed terminal behavior.

**Risks:** Inferring state from a demo can allow quotes for rejected requests or operational writes before formal start.

**Recommendation (not approved):** Recommend A, while retaining confirmed On hold/Completed read-only behavior and authorized On hold reactivation. Exact transitions need approval.

**Is owner approval mandatory?** Mandatory owner policy confirmation; blocks affected issuance/start transitions, not independent reads.

**Evidence:** `API-DATA-CONTRACTS.md:1071–1115`; `schema.txt:169–190,226–258`; `frontend/src/services/schema/waslaSchema.js project validator`.

## BD-16 — Supplier offer acceptance, CMR closure and external receipts

**Status:** Awaiting decision.

**Existing behavior:** Admin selects an unexpired offer and leaves siblings unchanged. The CMR stores target unit prices only. No approved supplier receipt endpoint is present.

**Database limitation:** No receiving/delivery ledger or procurement-to-internal-transfer relationship. CMR lines have no requested quantity.

**Frontend dependency:** Supplier offer state/payment history and Admin procurement controls depend on winner/closure rules.

**Backend implication:** Accepting an offer/payment must not silently credit warehouse stock or create an internal MaterialTransfer.

**Available options:** A: approve one/multiple accepted offers and explicit CMR closure rules. B: separately scope supplier receiving with approved persistence. Keep supplier-offer revisions proposed until authorized.

**Risks:** Inventing inbound stock timing inflates inventory; assuming one winner creates an unapproved constraint.

**Recommendation (not approved):** Keep existing read/submit contracts independent; obtain selection/closure policy before related mutations. External receipt processing is outside the confirmed internal transfer feature.

**Is owner approval mandatory?** Mandatory owner approval for closure/receiving/revision scope.

**Evidence:** `schema.txt:198–217,388–404,515–532`; `API-DATA-CONTRACTS.md:1272–1286`; `frontend/src/services/domains/procurementService.js`.

## BD-17 — Recipient policy and historical contact projections

**Status:** Decided for Clients on 2026-12-05 (option A, Client scope only; the other roles remain awaiting decision). A Client may message any Active Administrator (company support) and the Active lead engineers of their own projects. `GET /api/v1/messages/contacts` lists them as `{ userId, name, role }` only, and `POST /api/v1/messages` refuses any other recipient for a Client with 403 `RECIPIENT_NOT_ALLOWED`. Message DTOs now carry `senderName` and `recipientName` for messages the user sent or received, so old conversations keep their names. Read/unread stays browser-local. Implemented in branch `client-page` (`backend/src/modules/messages`, tested in `backend/tests/integration/client-portal.test.ts`).

**Existing behavior:** Client/Engineer recipients are empty in API shells. Worker uses assigned Engineer contacts; Supplier uses Active Admin lookups. Message mapper drops inline names.

**Database limitation:** Message records only sender/recipient IDs; no persistent thread, unread state or contact-permission table.

**Frontend dependency:** Compose selectors and conversation names need a minimal authorized directory, including treatment of former contacts in history.

**Backend implication:** One server policy must govern listing and sending; historical display access must not automatically grant new-message permission.

**Available options:** A: approve role/relationship and active-account rules, with minimal historical contact projection for owned messages. B: keep narrow existing Worker/Supplier rules while broader scope remains blocked.

**Risks:** Global directory exposure leaks PII; using only current recipients makes old conversations anonymous; names are not stable IDs.

**Recommendation (not approved):** Recommend A; use numeric user IDs and explicit ContactDto, no salaries/passwords. Keep read/unread browser-local unless separately approved.

**Is owner approval mandatory?** Mandatory owner policy confirmation; COMM-005 schema needs team agreement.

**Evidence:** `frontend/src/services/domains/messageService.js:20–25`; `frontend/src/services/api/mappers.js:364–413`; `API-DATA-CONTRACTS.md:1521–1538`.

## CP-D1 — Client-booked site inspections (decided 2026-12-05)

**Status:** Decided by the owner on 2026-12-05 (Client portal, branch `client-page`).

**Decision:** A Client books a site inspection for one of their work requests before any project exists. `SiteInspection.P_ID`, `Cond_Engineer_ID`, `Assignment_date` and `SIestimated_cost` are NULLable (migration `0005_client_inspection_booking`; `schema.txt` updated). A booking starts as `Requested` with those four fields empty; an Administrator (General or Super) then assigns an Active engineer, the assignment date and the estimated cost (and optionally a project), and it becomes `Scheduled`. Statuses are `Requested` → `Scheduled` → `Completed`, plus `Cancelled`. At most one `Requested` or `Scheduled` inspection per work request. A Client may reschedule their own open inspection; cancelling a Pending work request cancels its open inspections. The existing administrator `POST /inspections` is unchanged. An admin screen for confirming bookings is a follow-up; the endpoint is `PATCH /api/v1/inspections/{siId}/confirm`.

## BD-18 — Contract freeze, proposals and new UI scope

**Status:** Awaiting decision.

**Existing behavior:** Seven Category C operations need exact schemas; six Category D operations are proposals. Future API-only wiring is now authorized, but visual redesign/new functionality is not.

**Database limitation:** Most projection routes need no new columns; reports are derived. Staff form, recovery/avatars/recruitment have independent scope or persistence gates.

**Frontend dependency:** Adopt dedicated Worker self-assignment; map existing details/buttons without adding visual controls or deleting demo functionality.

**Backend implication:** Freeze methods, envelopes, DTO fields, errors, actor rules and migration aliases before implementation; publish only implemented OpenAPI operations.

**Available options:** A: approve the matrix and dedicated Worker service adjustment, with other proposals pending. B: keep query-sensitive task overload temporarily. C: a single collection contract would require rebuilding Worker composite state.

**Risks:** B is ambiguous and easy to scope incorrectly; C requires extra joins/calls. Adding a new staff dialog or reports workflow exceeds mere wiring.

**Recommendation (not approved):** Recommend A. Record each proposal explicitly as approved/deferred; keep GET /tasks consistently paged. Add planned CSRF/readiness infrastructure routes separately from the 66 catalog IDs.

**Is owner approval mandatory?** Owner approval of this blueprint is required; individual business/schema/persistence decisions remain separate. Team review freezes compatible technical projections.

**Evidence:** `API-ENDPOINTS.md:21–28,120–121,163–166`; `frontend/src/services/domains/taskService.js:6,65`; `current owner planning request`.

## Record and enforce decisions

Record the selected option, exact allowed values/transitions/contracts, owner, date, scope and required tests in the relevant entry before implementation. Amend the architecture/matrix/roadmap consistently. No entry is silently closed by choosing an implementation convenience. Reject blocked operations honestly and never emit a successful receipt, saved avatar, verified payment, stock update or completion review without the approved persistence and executed verification. No decision in this document is authorization to modify the current SQL Server schema.
