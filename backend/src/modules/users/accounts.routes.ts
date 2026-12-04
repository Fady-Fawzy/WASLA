import { Router } from "express";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "../../config/database.js";
import { engineer, userAccount, worker } from "../../db/index.js";
import { requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { accountListQuery, createStaffBody, updateStatusBody, userIdParams } from "./accounts.schemas.js";
import { hashPassword } from "../auth/password.js";
import { deleteUserSessions } from "../auth/session-store.js";
import { createAccount, deleteApplicantAccount, findAccountById, listAccounts, toAccountDto, type NewSubtype } from "./account-repository.js";

/**
 * Administrator account management: ADM-001 (directory), ADM-002 (status, and the salary when
 * activating a job applicant), ADM-018 (staff provisioning), and rejecting a job applicant.
 * Every route requires an authenticated Active Administrator.
 * Not yet enforced: department-level limits for admins (BD-10 permission matrix is still undecided),
 * and the restricted Engineer/Supplier lookups described for ADM-001.
 */
export function createAccountsRouter({ getDb }: { getDb: () => Database }): Router {
  const router = Router();
  router.use(requireAuth(getDb), requireRole("Administrator"));

  // ADM-001
  router.get("/", validateRequest({ query: accountListQuery }), async (_req, res, next) => {
    try {
      const query = res.locals.validated!.query as z.output<typeof accountListQuery>;
      res.status(200).json(await listAccounts(getDb(), query));
    } catch (error) {
      next(error);
    }
  });

  // ADM-002
  router.patch(
    "/:userId/status",
    validateRequest({ params: userIdParams, body: updateStatusBody }),
    async (req, res, next) => {
      try {
        const { userId } = res.locals.validated!.params as z.output<typeof userIdParams>;
        const { status, salary } = req.body as z.output<typeof updateStatusBody>;
        if (userId === res.locals.auth!.userId) {
          throw new ConflictError("You cannot change the status of your own account.", "SELF_STATUS_CHANGE");
        }

        const db = getDb();
        const updated = await db.transaction(async (tx) => {
          const current = await findAccountById(tx, userId);
          if (!current) throw new NotFoundError("No account exists with that ID.", "ACCOUNT_NOT_FOUND");
          if (salary !== undefined) {
            if (current.worker) await tx.update(worker).set({ Wsalary: salary.toFixed(2) }).where(eq(worker.User_ID, userId));
            else if (current.engineer) await tx.update(engineer).set({ ENGsalary: salary.toFixed(2) }).where(eq(engineer.User_ID, userId));
            else throw new ValidationError({ salary: ["Only Worker and Engineer accounts have a salary set here."] });
          }

          await tx.update(userAccount).set({ Uacc_status: status }).where(eq(userAccount.User_ID, userId));
          if (status !== "Active") {
            // Immediate effect: the user is signed out everywhere.
            await deleteUserSessions(tx, userId);
          }
          if (status === "Inactive" && current.worker) {
            // Worker termination: clear the current assignment, keep every row and ID (AUTH doc §5).
            await tx
              .update(worker)
              .set({ Task_ID: null, Assignment_date: null, Wavailability: false })
              .where(eq(worker.User_ID, userId));
          }
          return findAccountById(tx, userId);
        });

        res.status(200).json(toAccountDto(updated!));
      } catch (error) {
        next(error);
      }
    },
  );

  // Rejecting a job applicant (a Pending Worker or Engineer who signed up) deletes the account.
  router.delete("/:userId", validateRequest({ params: userIdParams }), async (_req, res) => {
    const { userId } = res.locals.validated!.params as z.output<typeof userIdParams>;
    await deleteApplicantAccount(getDb(), userId, deleteUserSessions);
    res.status(204).end();
  });

  // ADM-018 — staff accounts default to Active because an administrator is creating them deliberately.
  router.post("/staff", validateRequest({ body: createStaffBody }), async (req, res, next) => {
    try {
      const body = req.body as z.output<typeof createStaffBody>;
      let subtype: NewSubtype;
      switch (body.role) {
        case "Administrator":
          subtype = { role: "Administrator", ...body.administrator };
          break;
        case "Engineer":
          subtype = { role: "Engineer", ...body.engineer };
          break;
        case "Worker":
          subtype = { role: "Worker", ...body.worker };
          break;
      }
      const db = getDb();
      const userId = await createAccount(
        db,
        { name: body.name, email: body.email, phone: body.phone, passwordHash: await hashPassword(body.password), status: body.accStatus },
        subtype,
      );
      res.status(201).json(toAccountDto((await findAccountById(db, userId))!));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
