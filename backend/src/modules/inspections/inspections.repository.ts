import { and, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { clientQuotation, engineer, project, siteInspection, userAccount, workRequest, workRequestSiteInspection } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../../shared/errors/app-error.js";
import { UNFINISHED_INSPECTION_STATUSES } from "../../shared/constants/domain.js";
import { assertProjectInProgress, clientProjectIds, ledProjectIds, lockProjectShared } from "../projects/projects.repository.js";
import { WORK_REQUEST_APPROVED } from "../work-requests/work-requests.repository.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { groupBy, toIso, toNumber } from "../../shared/utils/dto.js";

export interface InspectionListFilter extends PageFilter {
  projectId?: number;
  workRequestId?: number;
  condEngineerId?: number;
  status?: string;
}

/**
 * An inspection's life: a Client books it (Requested), an Administrator assigns an engineer and
 * cost (Scheduled), the engineer starts it (In progress) and does it (Completed). Cancelled follows
 * a cancelled work request.
 */
export const INSPECTION_STATUSES = {
  requested: "Requested",
  scheduled: "Scheduled",
  inProgress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
} as const;

/** The statuses in which a booking can still be moved: it has not been done or cancelled. */
const OPEN_INSPECTION_STATUSES = [INSPECTION_STATUSES.requested, INSPECTION_STATUSES.scheduled];

/** The statuses an update may set, and the statuses each may be reached from. */
export const INSPECTION_UPDATE_STATUSES = [INSPECTION_STATUSES.inProgress, INSPECTION_STATUSES.completed] as const;
const UPDATE_FROM: Record<(typeof INSPECTION_UPDATE_STATUSES)[number], string[]> = {
  "In progress": [INSPECTION_STATUSES.scheduled],
  Completed: [INSPECTION_STATUSES.scheduled, INSPECTION_STATUSES.inProgress],
};

/**
 * SiteInspectionDto (ENG-006). `workRequestIds` comes from WorkRequestSiteInspection. A booking a
 * Client made and no administrator has confirmed yet has no engineer, assignment date, project or
 * cost, so those fields (and `condEngineerName`) can be null. `siteAddress` is the first linked work
 * request's site address: a visit booked before any project exists has no project location, so this
 * is where the engineer goes (null when the inspection has no work request).
 */
type WorkRequestLink = { id: number; siteAddress: string };

function toInspectionDto(row: typeof siteInspection.$inferSelect, links: WorkRequestLink[], condEngineerName: string | null) {
  return {
    id: row.SI_ID,
    date: toIso(row.SIdate),
    description: row.SIdescription,
    notes: row.SInotes,
    estimatedCost: toNumber(row.SIestimated_cost),
    status: row.SIstatus,
    condEngineerId: row.Cond_Engineer_ID,
    condEngineerName,
    assignmentDate: row.Assignment_date,
    projectId: row.P_ID,
    workRequestIds: links.map((l) => l.id),
    siteAddress: links[0]?.siteAddress ?? null,
  };
}

/**
 * Which inspections the viewer may see (ENG-006): Administrators all; Engineers those they conduct
 * or that are on a project they lead; Clients those on their projects or linked to one of their
 * work requests. Any other role sees none (fail closed).
 */
function inspectionScope(db: Database, viewer: AuthState): SQL | undefined {
  const me = viewer.userId;
  switch (viewer.role) {
    case "Administrator":
      return undefined;
    case "Engineer":
      return or(eq(siteInspection.Cond_Engineer_ID, me), inArray(siteInspection.P_ID, ledProjectIds(db, me)));
    case "Client": {
      const linkedToOwnRequest = exists(
        db
          .select({ one: sql`1` })
          .from(workRequestSiteInspection)
          .innerJoin(workRequest, eq(workRequest.WR_ID, workRequestSiteInspection.WR_ID))
          .where(and(eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID), eq(workRequest.Client_id, me))),
      );
      return or(inArray(siteInspection.P_ID, clientProjectIds(db, me)), linkedToOwnRequest);
    }
    default:
      return sql`false`;
  }
}

export async function listInspections(db: Database, filter: InspectionListFilter, viewer: AuthState) {
  const linkedTo = (workRequestId: number) =>
    exists(
      db
        .select({ one: sql`1` })
        .from(workRequestSiteInspection)
        .where(and(eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID), eq(workRequestSiteInspection.WR_ID, workRequestId))),
    );
  const where = and(
    inspectionScope(db, viewer),
    filter.projectId ? eq(siteInspection.P_ID, filter.projectId) : undefined,
    filter.condEngineerId ? eq(siteInspection.Cond_Engineer_ID, filter.condEngineerId) : undefined,
    filter.status ? eq(siteInspection.SIstatus, filter.status) : undefined,
    filter.workRequestId ? linkedTo(filter.workRequestId) : undefined,
  );

  const [total, rows] = await Promise.all([
    countRows(db, siteInspection, where),
    db
      .select({ inspection: siteInspection, condEngineerName: userAccount.Uname })
      .from(siteInspection)
      .leftJoin(userAccount, eq(userAccount.User_ID, siteInspection.Cond_Engineer_ID))
      .where(where)
      .orderBy(siteInspection.SIdate, siteInspection.SI_ID)
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);

  // One query for every work-request link on this page (no N+1).
  const links = rows.length
    ? await linksOf(db, inArray(workRequestSiteInspection.SI_ID, rows.map((r) => r.inspection.SI_ID)))
    : [];
  const linksBySi = groupBy(links, (link) => link.siId);

  const items = rows.map((row) => toInspectionDto(row.inspection, linksBySi.get(row.inspection.SI_ID) ?? [], row.condEngineerName));
  return toPage(items, total, filter);
}

/** What an inspection is for: an existing project, or one work request that has no project yet (never both). */
export type InspectionSubject = { projectId: number; workRequestId?: undefined } | { workRequestId: number; projectId?: undefined };

export type NewInspection = InspectionSubject & {
  condEngineerId: number;
  assignmentDate: string;
  date: Date;
  description: string;
  notes: string | null;
  estimatedCost: number;
  status: string;
};

/**
 * ADM-006: schedules an inspection conducted by an Active Engineer, for exactly one of:
 * - an existing project (no work-request link), or
 * - one work request that has no project yet: it must be Approved, no project may have been made
 *   from its quotation, and it may not already have an unfinished inspection (the same rules as a
 *   Client's booking). The request row is locked so two schedulings at once cannot both pass.
 * The inspection and its link are written in one transaction.
 */
export async function createInspection(db: Database, input: NewInspection) {
  return db.transaction(async (tx) => {
    // A transaction runs on one connection, so these checks run one after another.
    let foundRequests: { id: number; siteAddress: string }[] = [];
    if (input.projectId != null) {
      const [foundProject] = await tx.select({ id: project.P_ID }).from(project).where(eq(project.P_ID, input.projectId)).limit(1);
      if (!foundProject) throw new NotFoundError("No project exists with that ID.", "PROJECT_NOT_FOUND");
    } else {
      foundRequests = [await assertSchedulableRequest(tx, input.workRequestId)];
    }

    const conductorName = await assertActiveConductor(tx, input.condEngineerId);

    const [created] = await tx
      .insert(siteInspection)
      .values({
        SIdate: input.date,
        SIdescription: input.description,
        SInotes: input.notes,
        SIestimated_cost: input.estimatedCost.toFixed(2),
        SIstatus: input.status,
        Cond_Engineer_ID: input.condEngineerId,
        Assignment_date: input.assignmentDate,
        P_ID: input.projectId ?? null,
      })
      .returning();
    if (input.workRequestId != null) {
      await tx.insert(workRequestSiteInspection).values({ SI_ID: created!.SI_ID, WR_ID: input.workRequestId });
    }
    return toInspectionDto(created!, foundRequests, conductorName);
  });
}

/** Checks a work request can get a pre-project inspection (see createInspection); returns its link row. */
async function assertSchedulableRequest(tx: DbTx, workRequestId: number) {
  const [request] = await tx
    .select({ id: workRequest.WR_ID, siteAddress: workRequest.WRsite_address, status: workRequest.WRstatus })
    .from(workRequest)
    .where(eq(workRequest.WR_ID, workRequestId))
    .for("update");
  if (!request) throw new NotFoundError(`No work request exists with ID ${workRequestId}.`, "WORK_REQUEST_NOT_FOUND");
  if (request.status !== WORK_REQUEST_APPROVED) {
    throw new ConflictError(`Only an Approved work request can get a site inspection; this one is ${request.status}.`, "WORK_REQUEST_NOT_APPROVED");
  }
  const [hasProject] = await tx
    .select({ id: project.P_ID })
    .from(project)
    .innerJoin(clientQuotation, eq(clientQuotation.CQ_ID, project.Client_quotation_id))
    .where(eq(clientQuotation.Work_request_id, workRequestId))
    .limit(1);
  if (hasProject) {
    throw new ConflictError("This work request already has a project. Schedule the inspection on the project instead.", "WORK_REQUEST_HAS_PROJECT");
  }
  const [open] = await tx
    .select({ id: siteInspection.SI_ID })
    .from(siteInspection)
    .innerJoin(workRequestSiteInspection, eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID))
    .where(and(eq(workRequestSiteInspection.WR_ID, workRequestId), inArray(siteInspection.SIstatus, UNFINISHED_INSPECTION_STATUSES)))
    .limit(1);
  if (open) throw new ConflictError("This work request already has an inspection booked.", "INSPECTION_ALREADY_BOOKED");
  return { id: request.id, siteAddress: request.siteAddress };
}

/** Refuses a conducting engineer who is missing or not Active; returns their name. */
async function assertActiveConductor(tx: DbTx, engineerId: number): Promise<string> {
  const [conductor] = await tx
    .select({ status: userAccount.Uacc_status, name: userAccount.Uname })
    .from(engineer)
    .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
    .where(eq(engineer.User_ID, engineerId))
    .limit(1);
  if (!conductor) throw new NotFoundError("No engineer exists with that ID.", "ENGINEER_NOT_FOUND");
  if (conductor.status !== "Active") {
    throw new ConflictError("The conducting engineer's account must be Active.", "ENGINEER_NOT_ACTIVE");
  }
  return conductor.name;
}

/** Work-request links with each request's site address, in WR_ID order. */
function linksOf(db: Database | DbTx, where: SQL) {
  return db
    .select({ siId: workRequestSiteInspection.SI_ID, id: workRequestSiteInspection.WR_ID, siteAddress: workRequest.WRsite_address })
    .from(workRequestSiteInspection)
    .innerJoin(workRequest, eq(workRequest.WR_ID, workRequestSiteInspection.WR_ID))
    .where(where)
    .orderBy(workRequestSiteInspection.WR_ID);
}

/** One inspection as a DTO: its work-request links and the conducting engineer's name (null when unassigned). */
async function loadInspection(tx: DbTx, siId: number) {
  const [row] = await tx
    .select({ inspection: siteInspection, condEngineerName: userAccount.Uname })
    .from(siteInspection)
    .leftJoin(userAccount, eq(userAccount.User_ID, siteInspection.Cond_Engineer_ID))
    .where(eq(siteInspection.SI_ID, siId));
  const links = await linksOf(tx, eq(workRequestSiteInspection.SI_ID, siId));
  return toInspectionDto(row!.inspection, links, row!.condEngineerName);
}

/** An inspection linked to one of this Client's work requests (a subquery for scoping a write). */
const linkedToClient = (tx: DbTx, clientId: number) =>
  exists(
    tx
      .select({ one: sql`1` })
      .from(workRequestSiteInspection)
      .innerJoin(workRequest, eq(workRequest.WR_ID, workRequestSiteInspection.WR_ID))
      .where(and(eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID), eq(workRequest.Client_id, clientId))),
  );

export interface NewBooking {
  clientId: number;
  workRequestId: number;
  date: Date;
  description: string;
}

/**
 * D1: a Client books a site inspection for one of their work requests once an Administrator has
 * Approved it (any other status answers 409 WORK_REQUEST_NOT_APPROVED), before any project
 * exists. It starts Requested, with no engineer, project, assignment date or cost. The work
 * request row is locked, so two bookings at once cannot both pass the "one open booking" check.
 * Someone else's request answers 404, like a missing one.
 */
export async function bookInspection(db: Database, input: NewBooking) {
  return db.transaction(async (tx) => {
    const [request] = await tx
      .select({ status: workRequest.WRstatus })
      .from(workRequest)
      .where(and(eq(workRequest.WR_ID, input.workRequestId), eq(workRequest.Client_id, input.clientId)))
      .for("update");
    if (!request) throw new NotFoundError("You have no work request with that ID.", "WORK_REQUEST_NOT_FOUND");
    if (request.status !== WORK_REQUEST_APPROVED) {
      throw new ConflictError("Site inspections can be booked only after WASLA approves the work request.", "WORK_REQUEST_NOT_APPROVED");
    }
    const [open] = await tx
      .select({ id: siteInspection.SI_ID })
      .from(siteInspection)
      .innerJoin(workRequestSiteInspection, eq(workRequestSiteInspection.SI_ID, siteInspection.SI_ID))
      .where(and(eq(workRequestSiteInspection.WR_ID, input.workRequestId), inArray(siteInspection.SIstatus, UNFINISHED_INSPECTION_STATUSES)))
      .limit(1);
    if (open) throw new ConflictError("This work request already has an inspection booked.", "INSPECTION_ALREADY_BOOKED");

    const [created] = await tx
      .insert(siteInspection)
      .values({
        SIdate: input.date,
        SIdescription: input.description,
        SInotes: null,
        SIestimated_cost: null,
        SIstatus: INSPECTION_STATUSES.requested,
        Cond_Engineer_ID: null,
        Assignment_date: null,
        P_ID: null,
      })
      .returning({ id: siteInspection.SI_ID });
    await tx.insert(workRequestSiteInspection).values({ SI_ID: created!.id, WR_ID: input.workRequestId });
    return loadInspection(tx, created!.id);
  });
}

/**
 * A Client moves the date of an inspection linked to one of their work requests, while it is
 * Requested or Scheduled. The status stays as it is. The row is locked while the state is checked.
 */
export async function rescheduleInspection(db: Database, siId: number, clientId: number, date: Date) {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ status: siteInspection.SIstatus })
      .from(siteInspection)
      .where(and(eq(siteInspection.SI_ID, siId), linkedToClient(tx, clientId)))
      .for("update");
    if (!current) throw new NotFoundError("You have no inspection with that ID.", "INSPECTION_NOT_FOUND");
    if (!OPEN_INSPECTION_STATUSES.some((status) => status === current.status)) {
      throw new ConflictError(`Only a Requested or Scheduled inspection can be rescheduled; this one is ${current.status}.`, "INSPECTION_NOT_RESCHEDULABLE");
    }
    await tx.update(siteInspection).set({ SIdate: date }).where(eq(siteInspection.SI_ID, siId));
    return loadInspection(tx, siId);
  });
}

export interface InspectionConfirmation {
  condEngineerId: number;
  assignmentDate: string;
  estimatedCost: number;
}

/**
 * An Administrator confirms a Client's booking: they assign an Active engineer, the assignment
 * date and the estimated cost, and it becomes Scheduled. A booking is for a work request, so it
 * never gets a project too. Only a Requested inspection can be confirmed; the row is locked while
 * that is checked.
 */
export async function confirmInspection(db: Database, siId: number, input: InspectionConfirmation) {
  return db.transaction(async (tx) => {
    const [current] = await tx.select({ status: siteInspection.SIstatus }).from(siteInspection).where(eq(siteInspection.SI_ID, siId)).for("update");
    if (!current) throw new NotFoundError("No inspection exists with that ID.", "INSPECTION_NOT_FOUND");
    if (current.status !== INSPECTION_STATUSES.requested) {
      throw new ConflictError(`Only a Requested inspection can be confirmed; this one is ${current.status}.`, "INSPECTION_NOT_REQUESTED");
    }
    await assertActiveConductor(tx, input.condEngineerId);
    await tx
      .update(siteInspection)
      .set({
        Cond_Engineer_ID: input.condEngineerId,
        Assignment_date: input.assignmentDate,
        SIestimated_cost: input.estimatedCost.toFixed(2),
        SIstatus: INSPECTION_STATUSES.scheduled,
      })
      .where(eq(siteInspection.SI_ID, siId));
    return loadInspection(tx, siId);
  });
}

export interface InspectionPatch {
  status?: (typeof INSPECTION_UPDATE_STATUSES)[number];
  notes?: string | null;
  description?: string;
  /** Administrators only. */
  estimatedCost?: number;
}

/**
 * ENG-007: the engineer who conducts an inspection (or an Administrator) records it: notes,
 * description, and the status — Scheduled → In progress → Completed. The estimated cost is the
 * Administrator's to set. Notes and description can still be kept up to date once it is
 * Completed, but a Completed inspection cannot change status again, and a Requested or Cancelled
 * one is not the engineer's to edit. When the inspection belongs to a project that project must be
 * In progress; an inspection with no project is not blocked. The row is locked while it is checked
 * and saved.
 */
export async function updateInspection(db: Database, actor: AuthState, siId: number, patch: InspectionPatch) {
  const isAdmin = actor.role === "Administrator";
  if (!isAdmin && actor.role !== "Engineer") throw new ForbiddenError("Only administrators and the conducting engineer can update an inspection.", "ROLE_FORBIDDEN");
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(siteInspection).where(eq(siteInspection.SI_ID, siId)).for("update");
    if (!current) throw new NotFoundError("No inspection exists with that ID.", "INSPECTION_NOT_FOUND");
    if (!isAdmin) {
      if (current.Cond_Engineer_ID !== actor.userId) {
        throw new ForbiddenError("Only the engineer assigned to this inspection can update it.", "NOT_INSPECTION_ENGINEER");
      }
      if (patch.estimatedCost !== undefined) {
        throw new ForbiddenError("The estimated cost is set by an administrator.", "ESTIMATE_ADMIN_ONLY");
      }
    }
    if (current.P_ID !== null) assertProjectInProgress((await lockProjectShared(tx, current.P_ID)).Pstatus);

    const editable = [INSPECTION_STATUSES.scheduled, INSPECTION_STATUSES.inProgress, INSPECTION_STATUSES.completed] as string[];
    if (!editable.includes(current.SIstatus)) {
      throw new ConflictError(`A ${current.SIstatus} inspection cannot be updated.`, "INSPECTION_NOT_EDITABLE");
    }
    const changes: Partial<typeof siteInspection.$inferInsert> = {};
    if (patch.status !== undefined && patch.status !== current.SIstatus) {
      if (!UPDATE_FROM[patch.status].includes(current.SIstatus)) {
        throw new ConflictError(`A ${current.SIstatus} inspection cannot become ${patch.status}.`, "INSPECTION_STATUS_CONFLICT");
      }
      changes.SIstatus = patch.status;
    }
    if (patch.notes !== undefined) changes.SInotes = patch.notes;
    if (patch.description !== undefined) changes.SIdescription = patch.description;
    if (patch.estimatedCost !== undefined) changes.SIestimated_cost = patch.estimatedCost.toFixed(2);
    if (Object.keys(changes).length) await tx.update(siteInspection).set(changes).where(eq(siteInspection.SI_ID, siId));
    return loadInspection(tx, siId);
  });
}
