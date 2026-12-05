import { and, desc, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../../config/database.js";
import { administrator, engineer, message, project, userAccount } from "../../db/index.js";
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

/** Someone the viewer may start a conversation with. Only these three fields are shown. */
export interface MessageContact {
  userId: number;
  name: string;
  role: UserRole;
}

/**
 * BD-17, decision D1 for Clients: a Client may message any Active Administrator (company support)
 * and the Active lead engineers of their own projects. Other roles have no contact list yet, so
 * they get none (their recipient rules stay undecided).
 */
export async function listContacts(db: Database, viewer: AuthState): Promise<MessageContact[]> {
  if (viewer.role !== "Client") return [];
  const [admins, leaders] = await Promise.all([
    db
      .select({ userId: userAccount.User_ID, name: userAccount.Uname })
      .from(administrator)
      .innerJoin(userAccount, eq(userAccount.User_ID, administrator.User_ID))
      .where(eq(userAccount.Uacc_status, "Active"))
      .orderBy(userAccount.Uname, userAccount.User_ID),
    db
      .selectDistinct({ userId: userAccount.User_ID, name: userAccount.Uname })
      .from(project)
      .innerJoin(engineer, eq(engineer.User_ID, project.Leader_eng_id))
      .innerJoin(userAccount, eq(userAccount.User_ID, engineer.User_ID))
      .where(and(inArray(project.P_ID, clientProjectIds(db, viewer.userId)), eq(userAccount.Uacc_status, "Active")))
      .orderBy(userAccount.Uname, userAccount.User_ID),
  ]);
  return [
    ...admins.map((row) => ({ ...row, role: "Administrator" as const })),
    ...leaders.map((row) => ({ ...row, role: "Engineer" as const })),
  ];
}
