import { Router } from "express";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Database } from "../../config/database.js";
import { engineer, userAccount, worker } from "../../db/index.js";
import { ADMIN_TITLES, adminTypeOf, requireAdminType, requireAuth, requireRole } from "../../middleware/authenticate.js";
import { validateRequest } from "../../middleware/validate.js";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { accountListQuery, createStaffBody, updateStatusBody, userIdParams } from "./accounts.schemas.js";
import { hashPassword } from "../auth/password.js";
import { deleteUserSessions } from "../auth/session-store.js";
import { createAccount, deleteApplicantAccount, findAccountById, listAccounts, toAccountDto, toDirectoryDto } from "./account-repository.js";

/**
 * ADM-001 for an Engineer: only Active Workers and Engineers, with every salary removed, so the
 * portal can pick a task supervisor or a worker to assign. Anything else is refused.
 */
function assertEngineerDirectoryQuery(query: z.output<typeof accountListQuery>) {
  if (query.role !== "Worker" && query.role !== "Engineer") {
    throw new ForbiddenError("Engineers can list only Worker and Engineer accounts.", "ROLE_FORBIDDEN");
  }
  if (query.status !== undefined && query.status !== "Active") {
    throw new ForbiddenError("Engineers can list only Active accounts.", "ROLE_FORBIDDEN");
  }
}

/**
 * Administrator account management: ADM-001 (directory), ADM-002 (status, and the salary when
 * activating a job applicant), ADM-018 (creating Administrator accounts), and rejecting a job applicant.
 * Every route requires an authenticated Active Administrator, except that an Engineer may read the
 * directory of Active Workers and Engineers (salaries removed). Every admin type may read the
 * directory (pages need the names); the General Admin manages accounts; only the Super Admin
 * creates admins or changes another admin's status, and nobody changes the Super Admin's.
 */
export function createAccountsRouter({ getDb }: { getDb: () => Database }): Router {
  const router = Router();
  router.use(requireAuth(getDb));
  const adminOnly = requireRole("Administrator");

  // ADM-001
  router.get("/", requireRole("Administrator", "Engineer"), validateRequest({ query: accountListQuery }), async (_req, res, next) => {
    try {
      const query = res.locals.validated!.query as z.output<typeof accountListQuery>;
      if (res.locals.auth!.role === "Engineer") {
        assertEngineerDirectoryQuery(query);
        const page = await listAccounts(getDb(), { ...query, status: "Active" });
        res.status(200).json({ ...page, items: page.items.map(toDirectoryDto) });
        return;
      }
      res.status(200).json(await listAccounts(getDb(), query));
    } catch (error) {
      next(error);
    }
  });

  // ADM-002
  router.patch(
    "/:userId/status",
    adminOnly,
    requireAdminType("general"),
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
          if (current.administrator) {
            if (current.administrator.Atitle === ADMIN_TITLES.super) {
              throw new ForbiddenError("The Super Admin's account status cannot be changed.", "SUPER_ADMIN_PROTECTED");
            }
            if (adminTypeOf(res.locals.auth!) !== "super") {
              throw new ForbiddenError("Only the Super Admin changes another administrator's status.", "SUPER_ADMIN_ONLY");
            }
          }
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
  router.delete("/:userId", adminOnly, requireAdminType("general"), validateRequest({ params: userIdParams }), async (_req, res) => {
    const { userId } = res.locals.validated!.params as z.output<typeof userIdParams>;
    await deleteApplicantAccount(getDb(), userId, deleteUserSessions);
    res.status(204).end();
  });

  // ADM-018 — administrators create Administrator accounts only (engineers and workers apply through
  // sign-up). They default to Active because an administrator is creating them deliberately.
  router.post("/staff", adminOnly, requireAdminType(), validateRequest({ body: createStaffBody }), async (req, res, next) => {
    try {
      const body = req.body as z.output<typeof createStaffBody>;
      const db = getDb();
      const userId = await createAccount(
        db,
        { name: body.name, email: body.email, phone: body.phone, passwordHash: await hashPassword(body.password), status: body.accStatus },
        { role: "Administrator", ...body.administrator },
      );
      res.status(201).json(toAccountDto((await findAccountById(db, userId))!));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
