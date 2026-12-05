import { and, desc, eq, or } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { message, userAccount } from "../../db/index.js";
import { ConflictError, NotFoundError } from "../../shared/errors/app-error.js";
import { countRows, offsetOf, toPage, type PageFilter } from "../../shared/http/pagination.js";
import { toIso } from "../../shared/utils/dto.js";

/** MessageDto (COMM-001). There is no read flag or thread column in the schema. */
function toMessageDto(row: typeof message.$inferSelect) {
  return {
    id: row.M_ID,
    subject: row.Msubject,
    body: row.Mbody,
    sentTime: toIso(row.Msent_time),
    senderId: row.Sender_ID,
    recipientId: row.Recipient_ID,
  };
}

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
    db
      .select()
      .from(message)
      .where(where)
      .orderBy(desc(message.Msent_time), desc(message.M_ID))
      .limit(filter.pageSize)
      .offset(offsetOf(filter)),
  ]);
  return toPage(rows.map(toMessageDto), total, filter);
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
    .returning();
  return toMessageDto(created!);
}
