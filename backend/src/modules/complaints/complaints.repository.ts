import { and, desc, eq, sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { adminTypeOf, type AuthState } from "../../middleware/authenticate.js";
import { complaint } from "../../db/index.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toIso } from "../../shared/utils/dto.js";
import { callProcedure } from "../../shared/utils/procedures.js";

export const COMPLAINT_STATUSES = ["Open", "Resolved"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

/** ComplaintDto (COMM-003). */
function toComplaintDto(row: typeof complaint.$inferSelect) {
  return {
    id: row.COM_ID,
    subject: row.COMsubject,
    body: row.COMbody,
    sentDate: toIso(row.COMsent_date),
    status: row.COMstatus,
    compUserId: row.Comp_User_ID,
  };
}

/** Complaints newest first: all of them for the Super Admin (they are sent to them), otherwise only the viewer's own. */
export async function listComplaints(db: Database, filter: PageFilter & { status?: string }, viewer: AuthState) {
  const where = and(
    adminTypeOf(viewer) === "super" ? undefined : eq(complaint.Comp_User_ID, viewer.userId),
    filter.status ? eq(complaint.COMstatus, filter.status) : undefined,
  );
  const [total, rows] = await Promise.all([
    countRows(db, complaint, where),
    db
      .select()
      .from(complaint)
      .where(where)
      .orderBy(desc(complaint.COMsent_date), desc(complaint.COM_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toComplaintDto), total, filter);
}

const loadComplaint = async (db: Database, complaintId: number) => {
  const [row] = await db.select().from(complaint).where(eq(complaint.COM_ID, complaintId));
  return toComplaintDto(row!);
};

/** ADM-016: sets a complaint's status (Open or Resolved) and returns the updated ComplaintDto. */
export async function updateComplaintStatus(db: Database, complaintId: number, status: ComplaintStatus) {
  await callProcedure(db, sql`CALL dbo.sp_set_complaint_status(${complaintId}, ${status})`);
  return loadComplaint(db, complaintId);
}

export interface NewComplaint {
  compUserId: number;
  subject: string;
  body: string;
}

/** COMM-004: anyone but the Super Admin files a complaint to the Super Admin. It is sent now and starts as the first status (Open). */
export async function createComplaint(db: Database, input: NewComplaint) {
  const { p_com_id } = await callProcedure<{ p_com_id: number }>(db, sql`CALL dbo.sp_file_complaint(${input.compUserId}, ${input.subject}, ${input.body}, NULL)`);
  return loadComplaint(db, p_com_id);
}
