# Client Page Plan

Branch: `client-page` (from `main` at `3f0b202`). Date: 2026-12-05.

Goal: every Client feature works end to end in **API mode** (real PostgreSQL backend), and still works in
**preview/demo mode** (`clientState.js`). Today the Client page reads most data from the API, but most
Client *writes* return 501 or throw `PendingBackendError`.

## Owner decisions (made 2026-12-05)

- **D1 – Inspection booking (relax schema).** A Client books a site inspection for one of their work
  requests before any project exists. `SiteInspection.P_ID`, `Cond_Engineer_ID`, `Assignment_date` and
  `SIestimated_cost` become NULLable. A booking starts as `Requested`; an Administrator then assigns an
  engineer and cost, and the inspection becomes `Scheduled`.
- **D2 – Messaging (BD-17, option A for Clients).** A Client may message any **Active Administrator**
  (company support) and the **lead engineers of their own projects**. Contacts expose only
  `userId`, `name` and `role`.

## What already works (do not rebuild)

| Feature | Endpoint | State |
|---|---|---|
| List own work requests / quotations / projects / inspections / tasks / complaints / payments / inbox | `GET` on each router | Built, role-scoped |
| Record a client payment | `POST /payments` (Client) | Built (`phase8-client-payments.test.ts`) |

## Gaps to build

### Phase A — Schema (D1)

1. New migration `backend/drizzle/0005_client_inspection_booking.sql`: `ALTER COLUMN ... DROP NOT NULL`
   on `SiteInspection.P_ID`, `Cond_Engineer_ID`, `Assignment_date` and `SIestimated_cost`. Generate the
   snapshot and journal entry with `npm run db:generate` (or write them the same way 0002–0004 were).
2. Mirror the change in `backend/src/db/schema.ts` (drop `.notNull()` on those four columns, add a comment
   pointing to migration 0005) and in `schema.txt` (`NULL` plus a short comment, as was done for
   `Payment` in 0002/0003).
3. `npm run verify:schema` must still pass. Table, column and constraint counts do not change.
4. Inspection statuses used from now on: `Requested` → `Scheduled` → `Completed`, plus `Cancelled`.
   Put them in one exported constant (`INSPECTION_STATUSES`).

### Phase B — Backend endpoints (Client)

Rules for every write: the actor is **always** `res.locals.auth.userId`, never an ID from the body
(follow `assertActorIsSession`). Ownership is checked in SQL. State changes use a conditional `UPDATE ...
WHERE <expected state>` or a row lock inside a transaction, so two requests at once cannot both pass.
A wrong state gives `ConflictError` (409) with a code; another client's record gives 404, never 403, so
record IDs don't leak. Validate with `z.strictObject` and the helpers in `shared/http/fields.ts`.

**B1. Account – `PATCH /auth/me/profile`** (any signed-in role; the Client part is what we need)
- Body: `name?`, `phone?` (nullable), and for Clients `address?`. Match exactly what
  `frontend/src/services/domains/profileService.js` `profileChanges` sends for the Client role. At least
  one field is required. Email and password are not editable here.
- Updates `UserAccount` (and `Client.Caddress`) in one transaction and returns the same DTO as `GET /auth/me`.

**B2. Work requests**
- `POST /work-requests` (Client): `title`, `description`, `siteAddress`. Server sets `Client_id` from the
  session, `WRsubmission_date = now`, `WRstatus = 'Pending'`. Returns 201 with the DTO.
- `PATCH /work-requests/:wrId` (Client, owner): any of title/description/siteAddress. Only while
  `Pending` **and** no quotation exists for it; otherwise 409 `WORK_REQUEST_LOCKED`.
- `POST /work-requests/:wrId/cancel` (Client, owner): same guard; sets `Cancelled`. In the same
  transaction, set that request's linked inspections that are still `Requested` or `Scheduled` to
  `Cancelled`, so no engineer visits a cancelled request.

**B3. Site inspections (D1)**
- `POST /inspections/bookings` (Client): `workRequestId`, `date` (ISO date-time, must be in the future),
  `description`. The work request must be the Client's own and not `Cancelled`/`Rejected`. At most one
  `Requested` or `Scheduled` inspection per work request (409 `INSPECTION_ALREADY_BOOKED`). Inserts the
  `SiteInspection` (status `Requested`, nulls for engineer/project/cost/assignment date) and the
  `WorkRequestSiteInspection` link in one transaction.
- `PATCH /inspections/:siId/reschedule` (Client): `date` in the future. Only for an inspection linked to
  the Client's own work request, with status `Requested` or `Scheduled`. Status stays the same.
- `PATCH /inspections/:siId/confirm` (Administrator, general type): `condEngineerId` (an Active
  engineer), `assignmentDate`, `estimatedCost`, `projectId?`. Only while `Requested`; sets `Scheduled`.
  Backend only: an admin UI button for it is a **follow-up**, not part of this branch.
- The inspection DTO keeps its shape, but `condEngineerId`, `assignmentDate`, `projectId` and
  `estimatedCost` can be `null`. Add `condEngineerName` (join `UserAccount`, null when unassigned).
  The existing admin `POST /inspections` stays as it is.

**B4. Quotations – `POST /quotations/:cqId/decision`** (Client, owner)
- Body: `{ decision: "Accepted" | "Rejected" }`; this is what `projectService.decideQuotation` already sends.
- Allowed only while `Pending` and `CQvalid_until_date >= today` (409 `QUOTATION_EXPIRED`), and when no
  other quotation for the same work request is already `Accepted` (409).
- In one transaction, lock the work request row (`FOR UPDATE`) so two acceptances cannot race. When one
  is accepted, set the other still-`Pending` quotations of that work request to `Rejected`.

**B5. Project monitoring (read additions only)**
- Project DTO: add `leaderEngName`.
- Task DTO: add `supervisorName`. Clients already get their own projects' tasks from `GET /tasks`.

**B6. Messages (D2)**
- `GET /messages/contacts`: for a Client, Active Administrators plus the lead engineers of their own
  projects, deduplicated, as `{ userId, name, role }`. Other roles: keep current behaviour (an empty list
  is fine).
- `POST /messages`: also allow a Client when `recipientId` is in their contacts; otherwise 403
  `RECIPIENT_NOT_ALLOWED`. Keep the Administrator path unchanged.
- Inbox: if the message DTO has no counterparty names, add `senderName` and `recipientName` (only for
  messages the user sent or received) so old conversations still show names.

**B7. Complaints – `POST /complaints`** (Client): `subject`, `body`. The server sets `Comp_User_ID` from
the session, `COMsent_date = now` and `COMstatus = 'Open'` (or whatever the first value of
`COMPLAINT_STATUSES` is).

### Phase C — Frontend

Files: `frontend/src/pages/client/*`, `frontend/src/services/domains/*`, `frontend/src/services/api/mappers.js`.

1. **`ClientPage.jsx` → `ClientApiShell`**
   - Load tasks (`taskService`) and contacts (new `messageService.listContacts`) along with the others.
     Attach tasks to each project, build `team` from the leader and the task supervisors, and set
     `recipients` from contacts.
   - Wire every command to the new endpoints: `saveRequest` (create and update), `cancelRequest`,
     `quote`, `bookInspection`, `rescheduleInspection`, `message`, `payment`, `complaint`. Remove the
     `PendingBackendError` throws for these.
2. **Requests:** the Edit and Cancel buttons show only when `editable` (Pending, no quotation). Each row
   shows status, submission date and site address.
3. **Inspections:** a "Book inspection" button with a form (own work request picker limited to requests
   that are not Cancelled/Rejected, preferred date-time, description) and a "Reschedule" action on
   `Requested`/`Scheduled` rows. Show date, status, engineer ("Unassigned" when null), estimated cost
   ("—" when null) and notes (the summary / results).
4. **Quotations:** keep Accept/Reject. Make sure the comparison view lists every quotation of one work
   request side by side (price, summary, issue date, valid-until, status) and marks expired ones.
5. **Projects:** a "Current / Previous" filter (Previous = `Completed`). In each project's detail show the
   lead engineer, team, task list (name, status, start date, deadline, supervisor), start/target/actual
   end dates, approved budget, status and a completion-percentage bar.
6. **Payments:** the history shows reference, project, amount, date, status and verification date; a
   filter by project.
7. **Messages:** a "Contact support" action that opens compose with an administrator preselected; the
   compose recipient select is fed from `recipients`. The inbox shows sent and received messages.
8. **Complaints:** the form is wired to `POST /complaints`; the list shows status and date.
9. **Profile:** the Client's edit-profile form (name, phone, address) saves through
   `profileService.updateMyProfile` in API mode.
10. **Null-safety:** `mapSiteInspectionDto` and every screen that renders inspections (admin and engineer
    pages too) must handle the new null fields without crashing.
11. **Demo mode:** `clientState.js` `updateDemo` gets `bookInspection` and `rescheduleInspection` with the
    same rules as the server (replacing the current "scheduled by Administration only" error), so preview
    mode behaves the same as API mode.

### Phase D — Docs

- `BUSINESS-DECISIONS-REGISTER.md`: record D1 and D2 as decided on 2026-12-05 (Client scope only for BD-17).
- Update each changed route file's header comment, which currently says "not built yet".

## Tests (required)

- **Backend:** new `backend/tests/integration/client-portal.test.ts`, written in the style of
  `phase8-client-payments.test.ts` with `admin-fixtures.ts` (add a second Client fixture if one doesn't
  exist). Cover, per endpoint: the happy path; another client's record → 404; wrong state → 409; and,
  where it applies, an expired quotation, accepting one quotation auto-rejecting its Pending siblings, a
  duplicate booking, a past date, a message to a non-contact → 403, cancel cascading to `Requested`/`Scheduled`
  inspections, and the admin confirm turning `Requested` into `Scheduled`.
- **Frontend:** extend `frontend/src/pages/client/clientState.test.js` (`node:test`) for
  `bookInspection` and `rescheduleInspection`, and update any test the new behaviour changes.
- **Must pass before handing back:** in `backend/`: `npm run typecheck`, `npm test`,
  `npm run verify:schema`, and `npm run test:integration` when `TEST_DATABASE_URL` is set (say so if it
  isn't). In `frontend/`: `npm run build` and `node --test src` (or the specific test files).

## Out of scope

Admin UI for confirming booked inspections; email/password change; read/unread state for messages;
Supplier complaint creation; any commit or push (the reviewer commits after review).
