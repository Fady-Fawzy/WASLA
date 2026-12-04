import { z } from "zod";
import type { Database } from "../../config/database.js";
import { validateRequest } from "../../middleware/validate.js";
import { NotImplementedError, ValidationError } from "../../shared/errors/app-error.js";
import { actorId, assertActorIsSession, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields } from "../../shared/http/pagination.js";
import { listMessagesForUser, sendMessage } from "./messages.repository.js";

const sendBody = z.strictObject({
  senderId: actorId,
  recipientId: positiveId,
  subject: requiredText("Subject", 255),
  body: requiredText("Message", 10_000),
});

/**
 * COMM-001 (inbox) is open to every Active user, each seeing only their own messages.
 * COMM-002 (send) is open to Administrators only: who the other roles may message is BD-17.
 */
export function createMessagesRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    // The inbox loads without paging, so it defaults to the 100 most recent messages.
    query: z.object({ counterpartyUserId: idFilter, ...pageQueryFields(100) }),
    load: (db, query, auth) => listMessagesForUser(db, auth.userId, query),
  });

  router.post("/", validateRequest({ body: sendBody }), async (req, res) => {
    const auth = res.locals.auth!;
    if (auth.role !== "Administrator") {
      throw new NotImplementedError("Sending messages is only available to Administrators until the recipient rules (BD-17) are decided.");
    }
    const { senderId, recipientId, subject, body } = req.body as z.output<typeof sendBody>;
    assertActorIsSession(senderId, auth, "senderId");
    if (recipientId === auth.userId) {
      throw new ValidationError({ recipientId: ["You cannot send a message to yourself."] });
    }
    res.status(201).json(await sendMessage(getDb(), { senderId: auth.userId, recipientId, subject, body }));
  });

  return router;
}
