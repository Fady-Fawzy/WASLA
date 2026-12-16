import type { RequestHandler } from "express";
import { z } from "zod";
import type { Database } from "../../config/database.js";
import { requireAdminType, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { ForbiddenError } from "../../shared/errors/app-error.js";
import { actorId, assertActorIsSession, nonNegativeMoney, positiveId, requiredText } from "../../shared/http/fields.js";
import { createListRouter } from "../../shared/http/list-route.js";
import { idFilter, pageQueryFields, statusFilter } from "../../shared/http/pagination.js";
import { localIsoDate } from "../../shared/utils/dates.js";
import { PAYMENT_DECISIONS, PAYMENT_KINDS, createClientPayment, createSupplierPayment, decidePayment, listPayments } from "./payments.repository.js";

const paymentParams = z.object({ payRef: requiredText("Payment reference", 100) });
const decisionBody = z.strictObject({ status: z.enum(PAYMENT_DECISIONS) });

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date (YYYY-MM-DD) or an instant; a payment cannot be dated in the future. A plain day is judged
 * against the server's local calendar day, like every other day the API compares (PMRdate, closing
 * and validity dates): read as midnight UTC it would look "in the future" for the first hours of the
 * local day east of Greenwich. An instant is judged against the clock.
 */
const paymentDate = z
  .union([z.string().trim(), z.number(), z.date()], { error: "Use a valid payment date." })
  .transform((raw, ctx) => {
    const date = raw instanceof Date ? raw : new Date(raw);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: "custom", message: "Use a valid payment date." });
      return z.NEVER;
    }
    const future = typeof raw === "string" && ISO_DAY.test(raw) ? raw > localIsoDate() : date.getTime() > Date.now() + 60_000;
    if (future) {
      ctx.addIssue({ code: "custom", message: "The payment date cannot be in the future." });
      return z.NEVER;
    }
    return date;
  });

const paymentFields = {
  payRef: requiredText("Payment reference", 100),
  amount: nonNegativeMoney,
  date: paymentDate,
  validationLink: z
    .string()
    .trim()
    .max(2048)
    .pipe(z.union([z.literal(""), z.url({ protocol: /^https?$/, message: "Use an http(s) link." })]))
    .nullish()
    .transform((v) => v || null),
};

/**
 * An Administrator records a supplier payment for an awarded offer. It is never linked to a project:
 * PaymentProject holds only client payments, so a `projectId` here is refused (strict body, 422).
 */
const supplierPaymentBody = z.strictObject({
  ...paymentFields,
  adminId: actorId,
  kind: z.literal("supplier").optional(),
  supplierOfferId: positiveId,
});

/** A Client records a client payment for one of their projects; there is no supplier offer. */
const clientPaymentBody = z.strictObject({
  ...paymentFields,
  kind: z.literal("client").optional(),
  projectId: positiveId,
});

/** Each role records only its own kind of payment, so the body is checked against that role's shape. */
const validatePaymentBody: RequestHandler = (req, res, next) => {
  const role = res.locals.auth!.role;
  const kind = (req.body as { kind?: unknown } | undefined)?.kind;
  if (role === "Administrator" && kind === "client") {
    next(new ForbiddenError("Client payments are recorded by the client who paid.", "CLIENT_RECORDS"));
    return;
  }
  if (role === "Client" && kind === "supplier") {
    next(new ForbiddenError("Supplier payments are recorded by WASLA administrators.", "ADMIN_RECORDS"));
    return;
  }
  validateRequest({ body: role === "Client" ? clientPaymentBody : supplierPaymentBody })(req, res, next);
};

/**
 * SUP-004 (list): Administrators see every payment, Suppliers those for their own offers, Clients
 * the client payments for their own projects; `kind` narrows to supplier or client payments.
 * Recording: an Administrator records supplier payments (ADM-014), a Client their own client
 * payments. Deciding: the offer's Supplier verifies or rejects a supplier payment; an
 * Administrator verifies or rejects a client payment (ADM-015).
 */
export function createPaymentsRouter({ getDb }: { getDb: () => Database }) {
  const router = createListRouter({
    getDb,
    roles: ["Administrator", "Supplier", "Client"],
    query: z.object({
      kind: z.enum(PAYMENT_KINDS).optional(),
      supplierOfferId: idFilter,
      projectId: idFilter,
      status: statusFilter,
      ...pageQueryFields(),
    }),
    load: listPayments,
  });

  // Admins: the Material Admin records supplier payments (clients pass through to their own rules).
  router.post("/", requireRole("Administrator", "Client"), requireAdminType("material"), validatePaymentBody, async (req, res) => {
    const auth = res.locals.auth!;
    if (auth.role === "Client") {
      const { kind: _kind, ...input } = req.body as z.output<typeof clientPaymentBody>;
      res.status(201).json(await createClientPayment(getDb(), { ...input, clientId: auth.userId }));
      return;
    }
    const { adminId, kind: _kind, ...input } = req.body as z.output<typeof supplierPaymentBody>;
    assertActorIsSession(adminId, auth, "adminId");
    res.status(201).json(await createSupplierPayment(getDb(), { ...input, adminId: auth.userId }));
  });

  router.patch(
    "/:payRef/verify",
    requireRole("Administrator", "Supplier"),
    // Admins: the General Admin verifies client payments (suppliers pass through to their own rules).
    requireAdminType("general"),
    validateRequest({ params: paymentParams, body: decisionBody }),
    async (req, res) => {
      const { payRef } = res.locals.validated!.params as z.output<typeof paymentParams>;
      const { status } = req.body as z.output<typeof decisionBody>;
      res.status(200).json(await decidePayment(getDb(), payRef, res.locals.auth!, status));
    },
  );

  return router;
}
