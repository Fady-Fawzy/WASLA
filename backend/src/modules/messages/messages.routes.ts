import { z } from "zod";
import type { Database } from "../../config/database.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError, NotImplementedError, ValidationError } from "../../shared/errors/app-error.js";
import { actorId, assertActorIsSession, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { listContacts, listMessagesForUser, sendMessage } from "./messages.repository.js";

const sendBody = z.strictObject({
  senderId: actorId,
  recipientId: positiveId,
  subject: requiredText("Subject", 255),
  body: requiredText("Message", 10_000),
});

/**
 * COMM-001 (inbox) is open to every Active user, each seeing only their own messages.
 * COMM-002 (send): an Administrator may message any Active account; a Client only their contacts
 * (`GET /contacts`: Active Administrators and the lead engineers of their own projects). Who the
 * other roles may message is BD-17 and still undecided, so they get 501.
 */
export function createMessagesRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    // The inbox loads without paging, so it defaults to the 100 most recent messages.
    query: z.object({ counterpartyUserId: idFilter, ...pageQueryFields(100) }),
    load: (db, query, auth) => listMessagesForUser(db, auth.userId, query),
  });

  router.get("/contacts", async (_req, res) => {
    const items = await listContacts(getDb(), res.locals.auth!);
    res.status(200).json({ items, total: items.length, page: 1, pageSize: Math.max(items.length, 1) });
  });

  router.post("/", validateRequest({ body: sendBody }), async (req, res) => {
    const auth = res.locals.auth!;
    if (auth.role !== "Administrator" && auth.role !== "Client") {
      throw new NotImplementedError("Sending messages is only available to Administrators and Clients until the recipient rules (BD-17) are decided.");
    }
    const { senderId, recipientId, subject, body } = req.body as z.output<typeof sendBody>;
    assertActorIsSession(senderId, auth, "senderId");
    if (recipientId === auth.userId) {
      throw new ValidationError({ recipientId: ["You cannot send a message to yourself."] });
    }
    // A Client's recipient must be one of their contacts; a missing account is refused the same way.
    if (auth.role === "Client" && !(await listContacts(getDb(), auth)).some((contact) => contact.userId === recipientId)) {
      throw new ForbiddenError("You can message WASLA administrators and the lead engineers of your projects.", "RECIPIENT_NOT_ALLOWED");
    }
    res.status(201).json(await sendMessage(getDb(), { senderId: auth.userId, recipientId, subject, body }));
  });

  return router;
}
