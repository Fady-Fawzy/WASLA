// Authentication persistence, kept in its own "auth" schema so the 29 dbo business tables
// (and their parity with schema.txt) stay untouched. Owner decision BD-07: PostgreSQL-backed sessions.

import { foreignKey, index, integer, pgSchema, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";
import { userAccount } from "./schema.js";

export const authSchema = pgSchema("auth");

/**
 * One row per signed-in browser. The cookie holds a random token; only its SHA-256 digest is stored,
 * so a database leak does not hand out usable sessions.
 */
export const session = authSchema.table(
  "Session",
  {
    /** SHA-256 hex digest of the opaque session token. */
    Session_ID: varchar("Session_ID", { length: 64 }).notNull(),
    User_ID: integer("User_ID").notNull(),
    Created_at: timestamp("Created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    Expires_at: timestamp("Expires_at", { withTimezone: true, mode: "date" }).notNull(),
    /**
     * Digest of the password hash at sign-in. When the password changes this no longer matches,
     * so every older session is rejected even if bulk cleanup failed.
     */
    Credential_fp: varchar("Credential_fp", { length: 64 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "PK_Session", columns: [t.Session_ID] }),
    foreignKey({ name: "FK_Session_UserAccount", columns: [t.User_ID], foreignColumns: [userAccount.User_ID] })
      .onDelete("no action")
      .onUpdate("no action"),
    index("IX_Session_User_ID").on(t.User_ID),
    index("IX_Session_Expires_at").on(t.Expires_at),
  ],
);
