import "dotenv/config";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline/promises";
import { count } from "drizzle-orm";
import { disconnectDatabase, getDatabase } from "../src/config/database.js";
import { parseEnv } from "../src/config/env.js";
import { administrator } from "../src/db/index.js";
import { emailField, newPasswordField } from "../src/modules/auth/auth.schemas.js";
import { hashPassword } from "../src/modules/auth/password.js";
import { createAccount } from "../src/modules/users/account-repository.js";

/**
 * Provisions an Active Administrator account (BD-10: initial admin via an explicit procedure,
 * never public registration or seeded credentials).
 *
 *   npm run admin:create -- --name "Mona Ali" --email mona@wasla.example --title "Operations Manager" --department Operations --salary 30000
 *
 * The password is read from WASLA_ADMIN_PASSWORD if set, otherwise prompted for.
 * Refuses to run when an Administrator already exists unless --additional is passed
 * (later admins should normally be created in the app by an existing admin).
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      name: { type: "string" },
      email: { type: "string" },
      phone: { type: "string" },
      title: { type: "string", default: "Administrator" },
      department: { type: "string", default: "Management" },
      salary: { type: "string", default: "0" },
      additional: { type: "boolean", default: false },
    },
  });

  if (!values.name || !values.email) {
    throw new Error('Usage: npm run admin:create -- --name "Full Name" --email you@example.com [--title ...] [--department ...] [--salary 0] [--phone ...]');
  }
  const email = emailField.parse(values.email);
  const salary = Number(values.salary);
  if (!Number.isFinite(salary) || salary < 0) throw new Error("--salary must be a number >= 0.");

  const env = parseEnv();
  const db = getDatabase(env);

  const [existing] = await db.select({ n: count() }).from(administrator);
  if ((existing?.n ?? 0) > 0 && !values.additional) {
    throw new Error("An Administrator already exists. Create further admins in the app, or pass --additional.");
  }

  let password = process.env.WASLA_ADMIN_PASSWORD ?? "";
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question("Password for the new admin (10-128 chars, letter + digit): ");
    rl.close();
  }
  const checked = newPasswordField.safeParse(password);
  if (!checked.success) throw new Error(checked.error.issues.map((i) => i.message).join(" "));

  const userId = await createAccount(
    db,
    { name: values.name.trim(), email, phone: values.phone?.trim() || null, passwordHash: await hashPassword(password), status: "Active" },
    { role: "Administrator", title: values.title, department: values.department, salary },
  );
  console.info(`Administrator created: User_ID ${userId}, ${email}, status Active.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
