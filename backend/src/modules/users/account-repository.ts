import { and, count, eq, exists, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Database, DbTx } from "../../config/database.js";
import { administrator, client, engineer, supplier, userAccount, worker } from "../../db/index.js";
import type { AccountStatus, UserRole } from "../../shared/constants/domain.js";
import { ConflictError, NotFoundError, ValidationError } from "../../shared/errors/app-error.js";

const withSubtypes = {
  administrator: true,
  engineer: true,
  client: true,
  supplier: true,
  worker: true,
} as const;

export type AccountRow = NonNullable<Awaited<ReturnType<typeof findAccountById>>>;

/** Loads one account with all five subtype rows (each null unless the user has that subtype). */
export async function findAccountById(db: Database | DbTx, userId: number) {
  return db.query.userAccount.findFirst({
    where: eq(userAccount.User_ID, userId),
    with: withSubtypes,
  });
}

/** Emails are stored lowercased; lookups compare case-insensitively (SQL Server CI parity, BD-12). */
export async function findAccountByEmail(db: Database | DbTx, email: string) {
  return db.query.userAccount.findFirst({
    where: sql`lower(${userAccount.Uemail}) = ${email.trim().toLowerCase()}`,
    with: withSubtypes,
  });
}

/**
 * Resolves the single subtype role. The schema doesn't enforce exclusivity, so zero or several
 * subtype rows resolve to null and every caller must treat that as "no access" (fail closed).
 */
export function resolveRole(row: AccountRow): UserRole | null {
  const roles: UserRole[] = [];
  if (row.administrator) roles.push("Administrator");
  if (row.engineer) roles.push("Engineer");
  if (row.client) roles.push("Client");
  if (row.supplier) roles.push("Supplier");
  if (row.worker) roles.push("Worker");
  return roles.length === 1 ? roles[0]! : null;
}

const toNumber = (value: string | null): number | null => (value === null ? null : Number(value));

/** Canonical UserAccountDto (API-DATA-CONTRACTS §0.5). Never includes the password hash. */
export function toAccountDto(row: AccountRow) {
  return {
    userId: row.User_ID,
    name: row.Uname,
    phone: row.Uphone_number,
    email: row.Uemail,
    createdAt: row.Ucreation_date.toISOString(),
    accStatus: row.Uacc_status,
    role: resolveRole(row),
    administrator: row.administrator
      ? { title: row.administrator.Atitle, salary: Number(row.administrator.Asalary) }
      : null,
    engineer: row.engineer
      ? {
          specialization: row.engineer.ENGspecialization,
          yearsOfExp: row.engineer.ENGyear_of_exp,
          salary: Number(row.engineer.ENGsalary),
        }
      : null,
    client: row.client ? { address: row.client.Caddress } : null,
    supplier: row.supplier
      ? { taxRegNo: row.supplier.Stax_reg_no, rating: toNumber(row.supplier.Srating), address: row.supplier.Saddress }
      : null,
    worker: row.worker
      ? {
          salary: Number(row.worker.Wsalary),
          skills: row.worker.Wskills,
          availability: row.worker.Wavailability,
          taskId: row.worker.Task_ID,
          assignmentDate: row.worker.Assignment_date,
        }
      : null,
  };
}

export type AccountDto = ReturnType<typeof toAccountDto>;

/**
 * An account as other staff see it (the engineer's worker and engineer directory, a worker's
 * supervisor): the same shape with every salary set to null.
 */
export function toDirectoryDto(dto: AccountDto) {
  return {
    ...dto,
    administrator: dto.administrator ? { ...dto.administrator, salary: null } : null,
    engineer: dto.engineer ? { ...dto.engineer, salary: null } : null,
    worker: dto.worker ? { ...dto.worker, salary: null } : null,
  };
}

export interface NewAccountBase {
  name: string;
  email: string;
  passwordHash: string;
  phone: string | null;
  status: AccountStatus;
}

export type NewSubtype =
  | { role: "Client"; address: string }
  | { role: "Supplier"; taxRegNo: string; address: string }
  | { role: "Administrator"; title: string; salary: number }
  | { role: "Engineer"; specialization: string; yearsOfExp: number; salary: number }
  | { role: "Worker"; salary: number; skills: string | null; availability: boolean };

function isUniqueEmailViolation(error: unknown): boolean {
  // drizzle wraps driver errors; the pg error sits on .cause
  const pgErr = (error as { cause?: { code?: string; constraint?: string } })?.cause ?? (error as { code?: string; constraint?: string });
  return pgErr?.code === "23505" && pgErr?.constraint === "UQ_UserAccount_Email";
}

/**
 * Creates UserAccount + exactly one subtype row in one transaction (a savepoint when `db` is already
 * a transaction). Returns the new User_ID.
 * Throws 409 EMAIL_TAKEN when the email is already registered.
 */
export async function createAccount(db: Database | DbTx, base: NewAccountBase, subtype: NewSubtype): Promise<number> {
  const email = base.email.trim().toLowerCase();
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: userAccount.User_ID })
        .from(userAccount)
        .where(sql`lower(${userAccount.Uemail}) = ${email}`)
        .limit(1);
      if (existing.length > 0) throw new ConflictError("An account with this email already exists.", "EMAIL_TAKEN");

      const [created] = await tx
        .insert(userAccount)
        .values({ Uname: base.name, Uemail: email, Upassword: base.passwordHash, Uphone_number: base.phone, Uacc_status: base.status })
        .returning({ id: userAccount.User_ID });
      const userId = created!.id;

      switch (subtype.role) {
        case "Client":
          await tx.insert(client).values({ User_ID: userId, Caddress: subtype.address });
          break;
        case "Supplier":
          await tx.insert(supplier).values({ User_ID: userId, Stax_reg_no: subtype.taxRegNo, Saddress: subtype.address, Srating: null });
          break;
        case "Administrator":
          await tx.insert(administrator).values({
            User_ID: userId,
            Atitle: subtype.title,
            Asalary: subtype.salary.toFixed(2),
          });
          break;
        case "Engineer":
          await tx.insert(engineer).values({
            User_ID: userId,
            ENGspecialization: subtype.specialization,
            ENGyear_of_exp: subtype.yearsOfExp,
            ENGsalary: subtype.salary.toFixed(2),
          });
          break;
        case "Worker":
          await tx.insert(worker).values({
            User_ID: userId,
            Wsalary: subtype.salary.toFixed(2),
            Wskills: subtype.skills,
            Wavailability: subtype.availability,
            Task_ID: null,
            Assignment_date: null,
          });
          break;
      }
      return userId;
    });
  } catch (error) {
    // Two concurrent sign-ups with the same email: the unique constraint is the final arbiter.
    if (isUniqueEmailViolation(error)) throw new ConflictError("An account with this email already exists.", "EMAIL_TAKEN");
    throw error;
  }
}

const subtypeTables = {
  Administrator: administrator,
  Engineer: engineer,
  Client: client,
  Supplier: supplier,
  Worker: worker,
} as const;

export interface AccountListFilter {
  role?: UserRole;
  status?: AccountStatus;
  q?: string;
  page: number;
  pageSize: number;
}

/** Paged account directory for administrators (ADM-001). */
export async function listAccounts(db: Database, filter: AccountListFilter) {
  const conditions: SQL[] = [];
  if (filter.status) conditions.push(eq(userAccount.Uacc_status, filter.status));
  if (filter.q) {
    const pattern = `%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push(or(ilike(userAccount.Uname, pattern), ilike(userAccount.Uemail, pattern))!);
  }
  if (filter.role) {
    const table = subtypeTables[filter.role];
    conditions.push(exists(db.select({ one: sql`1` }).from(table).where(eq(table.User_ID, userAccount.User_ID))));
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db.select({ total: count() }).from(userAccount).where(where);
  const idRows = await db
    .select({ id: userAccount.User_ID })
    .from(userAccount)
    .where(where)
    .orderBy(userAccount.User_ID)
    .limit(filter.pageSize)
    .offset((filter.page - 1) * filter.pageSize);

  const ids = idRows.map((r) => r.id);
  const rows =
    ids.length === 0
      ? []
      : await db.query.userAccount.findMany({
          where: inArray(userAccount.User_ID, ids),
          with: withSubtypes,
          orderBy: userAccount.User_ID,
        });

  return { items: rows.map(toAccountDto), total: totalRow?.total ?? 0, page: filter.page, pageSize: filter.pageSize };
}

/**
 * Rejects a job applicant by deleting their account: only a Pending Worker or Engineer qualifies.
 * Sessions, the subtype row and the account go in one transaction. If anything else already points
 * at the account (a message, say), nothing is deleted and the answer is 409.
 */
export async function deleteApplicantAccount(db: Database, userId: number, deleteSessions: (tx: DbTx, userId: number) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      const [locked] = await tx.select({ status: userAccount.Uacc_status }).from(userAccount).where(eq(userAccount.User_ID, userId)).for("update");
      if (!locked) throw new NotFoundError("No account exists with that ID.", "ACCOUNT_NOT_FOUND");
      const current = (await findAccountById(tx, userId))!;
      if (locked.status !== "Pending" || !(current.worker || current.engineer)) {
        throw new ConflictError("Only a Pending Worker or Engineer applicant can be rejected by deleting the account.", "NOT_AN_APPLICANT");
      }
      await deleteSessions(tx, userId);
      if (current.worker) await tx.delete(worker).where(eq(worker.User_ID, userId));
      if (current.engineer) await tx.delete(engineer).where(eq(engineer.User_ID, userId));
      await tx.delete(userAccount).where(eq(userAccount.User_ID, userId));
    });
  } catch (error) {
    const pgErr = (error as { cause?: { code?: string } })?.cause ?? (error as { code?: string });
    if (pgErr?.code === "23503") {
      throw new ConflictError("This applicant already has records in WASLA, so the account cannot be deleted. Set it Inactive instead.", "ACCOUNT_IN_USE");
    }
    throw error;
  }
}

export interface ProfileChanges {
  name?: string;
  phone?: string | null;
  /** Clients and Suppliers. */
  address?: string;
  /** Suppliers only. */
  taxRegNo?: string;
  /** Workers only; null clears them. */
  skills?: string | null;
  /** Engineers only. */
  specialization?: string;
  yearsOfExp?: number;
}

/**
 * `PATCH /auth/me/profile`: a signed-in user changes their own name or phone; a Client also their
 * address, a Supplier their address and tax registration number, a Worker their skills, an Engineer their specialization and years of experience. A field
 * that belongs to another role is refused. The account is always the session's, never one named in
 * the request. The change is written in one transaction and the updated account is returned in the
 * `GET /auth/me` shape.
 */
export async function updateOwnProfile(db: Database, userId: number, role: UserRole, changes: ProfileChanges) {
  if (changes.address !== undefined && role !== "Client" && role !== "Supplier") {
    throw new ValidationError({ address: ["Only a Client or a Supplier has an address on their profile."] });
  }
  if (changes.taxRegNo !== undefined && role !== "Supplier") {
    throw new ValidationError({ taxRegNo: ["Only a Supplier has a tax registration number on their profile."] });
  }
  if (changes.skills !== undefined && role !== "Worker") {
    throw new ValidationError({ skills: ["Only a Worker has skills on their profile."] });
  }
  if ((changes.specialization !== undefined || changes.yearsOfExp !== undefined) && role !== "Engineer") {
    throw new ValidationError({ [changes.specialization !== undefined ? "specialization" : "yearsOfExp"]: ["Only an Engineer has this on their profile."] });
  }
  return db.transaction(async (tx) => {
    const account: Partial<typeof userAccount.$inferInsert> = {};
    if (changes.name !== undefined) account.Uname = changes.name;
    if (changes.phone !== undefined) account.Uphone_number = changes.phone;
    if (Object.keys(account).length) await tx.update(userAccount).set(account).where(eq(userAccount.User_ID, userId));
    if (role === "Client" && changes.address !== undefined) await tx.update(client).set({ Caddress: changes.address }).where(eq(client.User_ID, userId));
    if (role === "Supplier" && (changes.address !== undefined || changes.taxRegNo !== undefined)) {
      await tx
        .update(supplier)
        .set({
          ...(changes.address !== undefined ? { Saddress: changes.address } : {}),
          ...(changes.taxRegNo !== undefined ? { Stax_reg_no: changes.taxRegNo } : {}),
        })
        .where(eq(supplier.User_ID, userId));
    }
    if (changes.skills !== undefined) await tx.update(worker).set({ Wskills: changes.skills }).where(eq(worker.User_ID, userId));
    if (changes.specialization !== undefined || changes.yearsOfExp !== undefined) {
      await tx
        .update(engineer)
        .set({
          ...(changes.specialization !== undefined ? { ENGspecialization: changes.specialization } : {}),
          ...(changes.yearsOfExp !== undefined ? { ENGyear_of_exp: changes.yearsOfExp } : {}),
        })
        .where(eq(engineer.User_ID, userId));
    }

    const updated = await findAccountById(tx, userId);
    if (!updated) throw new NotFoundError("No account exists with that ID.", "ACCOUNT_NOT_FOUND");
    return toAccountDto(updated);
  });
}

/**
 * Replaces a signed-in user's password hash and runs any session rotation in the same transaction.
 * `verifiedHash` is the hash the current password was checked against: if another request changed the
 * password since then, nothing is written and the caller gets a 409.
 */
export async function updateOwnPassword(
  db: Database,
  userId: number,
  verifiedHash: string,
  passwordHash: string,
  onUpdated?: (tx: DbTx) => Promise<void>,
): Promise<void> {
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(userAccount)
      .set({ Upassword: passwordHash })
      .where(and(eq(userAccount.User_ID, userId), eq(userAccount.Upassword, verifiedHash)))
      .returning({ id: userAccount.User_ID });
    if (updated.length === 0) {
      throw new ConflictError("Your password was just changed from another session. Sign in again with the new password.", "PASSWORD_CHANGED");
    }
    if (onUpdated) await onUpdated(tx);
  });
}
