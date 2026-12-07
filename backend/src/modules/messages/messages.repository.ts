import { and, desc, eq, inArray, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database, DbTx } from "../../config/database.js";
import { administrator, clientQuotation, engineer, message, project, projectTask, userAccount, worker, workRequest } from "../../db/index.js";
import type { AuthState } from "../../middleware/authenticate.js";
import type { UserRole } from "../../shared/constants/domain.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toIso } from "../../shared/utils/dto.js";
import { clientProjectIds } from "../projects/projects.repository.js";

/**
 * MessageDto (COMM-001), with the names of both sides so old conversations still show who wrote.
 * There is no read flag or thread column in the schema.
 */
function toMessageDto(row: typeof message.$inferSelect, senderName: string | null, recipientName: string | null) {
  return {
    id: row.M_ID,
    subject: row.Msubject,
    body: row.Mbody,
    sentTime: toIso(row.Msent_time),
    senderId: row.Sender_ID,
    recipientId: row.Recipient_ID,
    senderName,
    recipientName,
  };
}

const senderAccount = alias(userAccount, "sender_account");
const recipientAccount = alias(userAccount, "recipient_account");

/** Message rows joined to the sender's and recipient's account names. */
const withNames = (db: Pick<Database, "select">) =>
  db
    .select({ message, senderName: senderAccount.Uname, recipientName: recipientAccount.Uname })
    .from(message)
    .leftJoin(senderAccount, eq(senderAccount.User_ID, message.Sender_ID))
    .leftJoin(recipientAccount, eq(recipientAccount.User_ID, message.Recipient_ID));

const involving = (userId: number) => or(eq(message.Sender_ID, userId), eq(message.Recipient_ID, userId));

/**
 * Messages the viewer sent or received, newest first — never anyone else's, whatever the role.
 * With `counterpartyUserId`, only the conversation with that user.
 */
export async function listMessagesForUser(
  db: Database,
  viewerId: number,
  filter: PageFilter & { counterpartyUserId?: number },
) {
  const where = and(involving(viewerId), filter.counterpartyUserId ? involving(filter.counterpartyUserId) : undefined);
  const [total, rows] = await Promise.all([
    countRows(db, message, where),
    withNames(db)
      .where(where)
      .orderBy(desc(message.Msent_time), desc(message.M_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map((row) => toMessageDto(row.message, row.senderName, row.recipientName)), total, filter);
}

export interface NewMessage {
  senderId: number;
  recipientId: number;
  subject: string;
  body: string;
}

/**
 * COMM-002: stores a message sent now. The recipient must exist and be Active; the caller has
 * already checked that the sender may message them and is not messaging themself.
 */
export async function sendMessage(db: Database, input: NewMessage) {
  const [recipient] = await db
    .select({ status: userAccount.Uacc_status })
    .from(userAccount)
    .where(eq(userAccount.User_ID, input.recipientId))
    .limit(1);
  if (!recipient) throw new NotFoundError("No account exists with that recipient ID.", "RECIPIENT_NOT_FOUND");
  if (recipient.status !== "Active") {
    throw new ConflictError("Messages can only be sent to Active accounts.", "RECIPIENT_NOT_ACTIVE");
  }

  const [created] = await db
    .insert(message)
    .values({
      Msubject: input.subject,
      Mbody: input.body,
      Msent_time: new Date(),
      Sender_ID: input.senderId,
      Recipient_ID: input.recipientId,
    })
    .returning({ id: message.M_ID });
  const [row] = await withNames(db).where(eq(message.M_ID, created!.id));
  return toMessageDto(row!.message, row!.senderName, row!.recipientName);
}

/** Inserts several messages sent now, in the caller's transaction when `db` is one, and returns them as DTOs. */
export async function createMessages(db: Database | DbTx, inputs: NewMessage[]) {
  if (!inputs.length) return [];
  const sentAt = new Date();
  const created = await db
    .insert(message)
    .values(inputs.map((input) => ({ Msubject: input.subject, Mbody: input.body, Msent_time: sentAt, Sender_ID: input.senderId, Recipient_ID: input.recipientId })))
    .returning({ id: message.M_ID });
  const rows = await withNames(db)
    .where(inArray(message.M_ID, created.map((row) => row.id)))
    .orderBy(message.M_ID);
  return rows.map((row) => toMessageDto(row.message, row.senderName, row.recipientName));
}

/** Someone the viewer may start a conversation with. Only these three fields are shown. */
export interface MessageContact {
  userId: number;
  name: string;
  role: UserRole;
}

type Person = { userId: number; name: string };

/** Restricts a query that joins UserAccount to Active accounts. */
const activeOnly = eq(userAccount.Uacc_status, "Active");

/** Every Active administrator: company support, whom every role may message. */
async function activeAdministrators(db: Database): Promise<Person[]> {
  return db
    .select({ userId: userAccount.User_ID, name: userAccount.Uname })
    .from(administrator)
    .innerJoin(userAccount, eq(userAccount.User_ID, administrator.User_ID))
    .where(activeOnly)
    .orderBy(userAccount.Uname, userAccount.User_ID);
}

/** Active accounts with the given IDs. */
async function activeAccounts(db: Database, ids: number[]): Promise<Person[]> {
  if (!ids.length) return [];
  return db
    .select({ userId: userAccount.User_ID, name: userAccount.Uname })
    .from(userAccount)
    .where(and(inArray(userAccount.User_ID, ids), activeOnly));
}

/** Workers (Active) holding a task that matches `taskCondition`. */
async function activeWorkersOnTasks(db: Database, taskCondition: SQL | undefined): Promise<Person[]> {
  return db
    .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
    .from(worker)
    .innerJoin(projectTask, eq(projectTask.PT_ID, worker.Task_ID))
    .innerJoin(userAccount, eq(userAccount.User_ID, worker.User_ID))
    .where(and(taskCondition, activeOnly));
}

/** Clients (Active) of the projects `engineerId` leads. */
async function clientsOfLedProjects(db: Database, engineerId: number): Promise<Person[]> {
  return db
    .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
    .from(project)
    .innerJoin(clientQuotation, eq(clientQuotation.CQ_ID, project.Client_quotation_id))
    .innerJoin(workRequest, eq(workRequest.WR_ID, clientQuotation.Work_request_id))
    .innerJoin(userAccount, eq(userAccount.User_ID, workRequest.Client_id))
    .where(and(eq(project.Leader_eng_id, engineerId), activeOnly));
}

/**
 * An Engineer's people: Active administrators; the clients of projects they lead; coworkers — the
 * leaders and task supervisors of every project they lead or supervise a task in, and the workers
 * on the tasks of projects they lead or on tasks they supervise.
 */
async function engineerContacts(db: Database, me: number): Promise<MessageContact[]> {
  const led = db.select({ id: project.P_ID }).from(project).where(eq(project.Leader_eng_id, me));
  const supervisedProjects = db.select({ id: projectTask.Project_ID }).from(projectTask).where(eq(projectTask.Supervisor_eng_id, me));
  const myProjects = or(inArray(project.P_ID, led), inArray(project.P_ID, supervisedProjects));
  const [admins, clients, leaders, supervisors, workers] = await Promise.all([
    activeAdministrators(db),
    clientsOfLedProjects(db, me),
    db
      .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
      .from(project)
      .innerJoin(engineer, eq(engineer.User_ID, project.Leader_eng_id))
      .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
      .where(and(myProjects, activeOnly)),
    db
      .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
      .from(projectTask)
      .innerJoin(engineer, eq(engineer.User_ID, projectTask.Supervisor_eng_id))
      .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
      .where(and(or(inArray(projectTask.Project_ID, led), inArray(projectTask.Project_ID, supervisedProjects)), activeOnly)),
    activeWorkersOnTasks(db, or(inArray(projectTask.Project_ID, led), eq(projectTask.Supervisor_eng_id, me))),
  ]);
  return arrange(me, [
    [admins, "Administrator"],
    [clients, "Client"],
    [leaders, "Engineer"],
    [supervisors, "Engineer"],
    [workers, "Worker"],
  ]);
}

/**
 * A Worker's people: Active administrators; their task's supervisor and project leader; and the
 * other workers on the same project. Never clients. A worker with no task has administrators only.
 */
async function workerContacts(db: Database, me: number): Promise<MessageContact[]> {
  const [mine] = await db
    .select({ supervisorId: projectTask.Supervisor_eng_id, leaderId: project.Leader_eng_id, projectId: projectTask.Project_ID })
    .from(worker)
    .innerJoin(projectTask, eq(projectTask.PT_ID, worker.Task_ID))
    .innerJoin(project, eq(project.P_ID, projectTask.Project_ID))
    .where(eq(worker.User_ID, me));
  const admins = await activeAdministrators(db);
  if (!mine) return arrange(me, [[admins, "Administrator"]]);
  const [engineers, coworkers] = await Promise.all([
    activeAccounts(db, [mine.supervisorId, mine.leaderId]),
    activeWorkersOnTasks(db, eq(projectTask.Project_ID, mine.projectId)),
  ]);
  return arrange(me, [
    [admins, "Administrator"],
    [engineers, "Engineer"],
    [coworkers, "Worker"],
  ]);
}

/** Merges the groups in order: no duplicates (the first role wins), never the viewer, sorted by name within a group. */
function arrange(me: number, groups: [Person[], UserRole][]): MessageContact[] {
  const seen = new Set<number>([me]);
  const out: MessageContact[] = [];
  for (const [people, role] of groups) {
    const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name) || a.userId - b.userId);
    for (const person of sorted) {
      if (seen.has(person.userId)) continue;
      seen.add(person.userId);
      out.push({ userId: person.userId, name: person.name, role });
    }
  }
  return out;
}

/**
 * BD-17. Who the viewer may start a conversation with (and, for these roles, the only people they
 * may message):
 * - Client: every Active Administrator and the lead engineers of their own projects (D1).
 * - Engineer: Active Administrators, the clients of projects they lead, and coworkers: engineers
 *   and workers on the projects they lead or tasks they supervise.
 * - Worker: Active Administrators, their supervisor, their project's leader and the workers on the
 *   same project — never clients.
 * - Supplier: every Active Administrator, nobody else.
 * Administrators may message any Active account.
 */
export async function listContacts(db: Database, viewer: AuthState): Promise<MessageContact[]> {
  switch (viewer.role) {
    case "Client": {
      const [admins, leaders] = await Promise.all([
        activeAdministrators(db),
        db
          .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
          .from(project)
          .innerJoin(engineer, eq(engineer.User_ID, project.Leader_eng_id))
          .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
          .where(and(inArray(project.P_ID, clientProjectIds(db, viewer.userId)), activeOnly))
          .orderBy(userAccount.Uname, userAccount.User_ID),
      ]);
      return [
        ...admins.map((row) => ({ ...row, role: "Administrator" as const })),
        ...leaders.map((row) => ({ ...row, role: "Engineer" as const })),
      ];
    }
    case "Engineer":
      return engineerContacts(db, viewer.userId);
    case "Worker":
      return workerContacts(db, viewer.userId);
    case "Supplier": {
      // WASLA management only: never clients, engineers, workers or other suppliers.
      const admins = await activeAdministrators(db);
      return admins.map((row) => ({ ...row, role: "Administrator" as const }));
    }
    default:
      return [];
  }
}
