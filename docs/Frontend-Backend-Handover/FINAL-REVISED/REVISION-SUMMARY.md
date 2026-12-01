# WASLA Backend Handover — Revision Summary

The revised Markdown files use the three supplied documents as their baseline and were checked against WASLA commit `daca453af9b22f4860cb29c02ea7d3d7c30c824f`. Source paths are relative to the repository root. The original Downloads files and repository copies are retained.

## Endpoint ID changes

- **63 API IDs preserved, 0 removed, 3 added**. The added IDs document existing Frontend HTTP calls omitted from the inputs.
- **66 API IDs in total**. One Backend route is source-confirmed, 39 absent Backend routes have a Frontend UI caller, 13 have a Frontend service only, seven are required contracts pending both implementations and six are existing proposals.
- **Six local workflow IDs preserved**, `LOCAL-001` through `LOCAL-006`. They are outside the API count.

| Preserved family | Existing IDs | Added IDs |
|---|---:|---|
| Authentication and system | `AUTH-001`–`AUTH-009` (9) | `AUTH-010` for `PATCH /api/v1/auth/me/profile` |
| Client | `CLIENT-001`–`CLIENT-008` (8) | — |
| Engineer | `ENG-001`–`ENG-013` (13) | — |
| Worker | `WRK-001`–`WRK-002` (2) | — |
| Supplier | `SUP-001`–`SUP-005` (5) | — |
| Administrator | `ADM-001`–`ADM-021` (21) | — |
| Shared communication | `COMM-001`–`COMM-005` (5) | — |
| Recruitment | — | `REC-001` for `POST /api/v1/job-applications` and `REC-002` for `GET /api/v1/admin/job-applications` |

## Confirmed corrections

| Area | Original Documentation | Revision | Evidence | Remaining Issue |
|---|---|---|---|---|
| Backend status and readiness | Used “Complete” for health and mixed service, UI and implementation readiness | Recorded process health as source-confirmed, with the Frontend utility mock-tested. Recorded zero Backend `/api/v1` routes. Updated the tracker, roadmap and OpenAPI criteria | `backend/src/WASLA.API/Program.cs:8`, empty controller scaffolding, `apiFoundation.test.js` | Live HTTP and SQL integration were outside this audit |
| Payment verifier | Applied a general create-actor mapping to `Payment.Admin_id` and assumed a successful Pending insert | Mapped `Admin_id INT NOT NULL` exclusively to the verifying Administrator and `Verification_date DATETIME2(0) NULL` to time of verification. Documented the observed creation body, the successful verification update and the optional `PaymentProject` link | `schema.txt`, `waslaSchema.js:validatePaymentInput`, `paymentService.js`, both preview verification paths | **Requires Owner Clarification** on pre-verification representation, rejection attribution and accepted-offer validation |
| Internal material transfers | Described a permissive source/destination rule and left preview stock timing mixed | Wrote the three exact field combinations and validation. Excluded supplier deliveries, procurement and warehouse-to-warehouse movement. Documented both preview posting models | `MaterialTransfer`, `TransferringDetails`, `TransferredMaterials` DDL. `validateMaterialTransferInput`, `schemaSeed.js`, `waslaSchema.test.js`, `operations.js`, `schemaDemoStore.js` | **Requires Owner Clarification** on authorized `MTtype` strings and stock posting timing |
| Project material requests | Listed status updates without explicit independence and fulfillment boundaries | Kept the PMR header and its requested lines and quantities. Confirmed that `Fulfilled` needs no transfer ID. The SQL mapping has no PMR-to-transfer FK | `ProjectMaterialRequest` and `ProjectMaterialRequestsMaterial` DDL, `inventoryService.js`, Admin read-only PMR preview, owner decision | **Requires Owner Clarification** on transitions, partial fulfillment, multi-stage fulfillment and delivered quantities |
| Worker termination | Had partial lifecycle language and omitted preservation details in the catalog | Specified one transaction for `Inactive`, `Task_ID = NULL`, `Assignment_date = NULL` and `Wavailability = 0`. Preserved both rows, Worker `User_ID` and every reference. Kept release of an Active Worker as a distinct operation | `schema.txt`, `schemaDemoStore.setAccountStatus`, `operations.applyAction`, lifecycle tests | Backend enforcement and session invalidation |
| Account lifecycle and role policy | Mixed UI review outcomes with general transition wording and omitted the absence of a SQL status CHECK | Fixed the vocabulary to `Active`, `Inactive`, `Pending`. Identified the Pending SQL default, service validation and role-scoped lookups. Distinguished review-card outcomes from stored account status | `UserAccount` DDL, `ACCOUNT_STATUSES`, `accountService.js`, `ProtectedRoute.jsx`, Admin preview | Confirm the complete transition matrix, initial staff status and Admin department policy |
| Wire contracts and UI behavior | Some examples implied support for inline task and message metadata. Several source line references had drifted | Retained examples and clarified mapper behavior, account response wrapping, cumulative consumption, actor identity, list scope, task/project/recipient projections and status-only updates. Replaced stale Frontend line references with source or function identifiers | `apiClient.js`, `serviceRuntime.js`, `mappers.js`, domain services and the five API shells | Agree task/assignment response shape, pagination, recipient scope and Frontend wiring |
| SQL mapping and types | Audited tables and primary keys without a per-column type/nullability reference | Added a dictionary covering 29 tables, 151 columns, their PKs, 46 FKs and 25 SQL checks. Identified derived DTO fields and where service rules extend SQL constraints | `schema.txt`, including the separate `ALTER TABLE dbo.Worker` statement | Confirm timestamp convention and precision handling in integration tests |
| Profile and recruitment | Omitted profile calls and treated all recruitment as unsupported registration | Documented `AUTH-010`, `REC-001` and `REC-002`, role-specific profile writes, required application receipts and the Admin review shape. Recruitment intake creates no account | `profileService.js`, `useAccountProfile.js`, `AuthContext.jsx`, `jobApplicationService.js`, `SignUpPage.jsx`, `JobApplications.jsx`, `AdminPage.jsx` | **Requires Owner Clarification** on avatar and durable recruitment storage, recruitment retention and access |

## Remaining Owner and Team Decisions

1. **Payment.** Resolve how to represent a payment prior to verification with a non-null verified-by FK. Decide what to record when verification is rejected and whether payment creation requires an accepted SupplierOffer.
2. **Transfers.** Approve the persisted `MTtype` strings. Choose when source debit and destination credit post and agree how stage enforcement and retries prevent duplicate stock movement.
3. **PMRs.** Confirm allowed transitions and whether partial or multi-stage fulfillment and delivered quantities are required. Independent `Fulfilled` is confirmed.
4. **Accounts and access.** Confirm Admin department and recipient policies, transitions back to Pending, initial staff status and complaint reopening. Agree cookie, CSRF, privacy, password recovery and resource concealment policies.
5. **Profile and recruitment.** Approve avatar storage and access. Decide durable application storage, retention, access, receipt IDs and retry semantics.
6. **Contract agreement.** Decide compatibility for `WRK-001` versus proposed `WRK-002`, page loading and derived projections, cumulative stock-write concurrency and the seven required routes’ exact schemas. Keep the six proposed routes pending approval. Confirm quotation issuance prerequisites and SupplierOffer revision or CMR closure policy.

## Validation scope

The [catalog](./API-ENDPOINTS.md), [data contracts](./API-DATA-CONTRACTS.md) and [tracker](./API-INTEGRATION-STATUS.md) were reviewed by endpoint ID. Backend findings come from repository source. Frontend tests exercise code and mocked HTTP. Live Backend and SQL integration are outside this documentation revision. Only the four handoff Markdown deliverables and their ZIP are added by this task.


Validation matched all 66 catalog, contract and tracker IDs and confirmed that every current Frontend method/path pair is covered. All 67 JSON examples parsed. The SQL dictionary was compared against the DDL, and all 76 existing Frontend Node tests passed.
