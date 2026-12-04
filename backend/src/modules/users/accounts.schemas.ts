import { z } from "zod";
import { emailField, newPasswordField, optionalPhone, requiredText } from "../auth/auth.schemas.js";

const salary = z.number().finite().min(0, "Salary must be 0 or greater.").max(9_999_999_999_999_999.99);

/** Fields every staff account shares; each role adds its own subtype object. */
const staffBase = {
  name: requiredText("Full name", 150),
  email: emailField,
  password: newPasswordField,
  phone: optionalPhone,
  accStatus: z.enum(["Active", "Pending"]).default("Active"),
};

export const createStaffBody = z.discriminatedUnion("role", [
  z
    .object({
      ...staffBase,
      role: z.literal("Administrator"),
      administrator: z.object({ title: requiredText("Title", 100), department: requiredText("Department", 100), salary }).strict(),
    })
    .strict(),
  z
    .object({
      ...staffBase,
      role: z.literal("Engineer"),
      engineer: z
        .object({
          specialization: requiredText("Specialization", 150),
          yearsOfExp: z.number().int().min(0, "Years of experience must be 0 or greater.").max(80),
          salary,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...staffBase,
      role: z.literal("Worker"),
      worker: z
        .object({
          salary,
          skills: z.string().trim().max(4000).nullish().transform((v) => (v ? v : null)),
          availability: z.boolean().default(true),
        })
        .strict(),
    })
    .strict(),
]);

export const accountListQuery = z.object({
  role: z.enum(["Administrator", "Engineer", "Client", "Supplier", "Worker"]).optional(),
  status: z.enum(["Active", "Inactive", "Pending"]).optional(),
  q: z.string().trim().max(254).optional().transform((v) => (v ? v : undefined)),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const userIdParams = z.object({ userId: z.coerce.number().int().min(1).max(2_147_483_647) });

/** `salary` may be given when activating a Worker or Engineer (an applicant signs up with salary 0). */
export const updateStatusBody = z
  .object({ status: z.enum(["Active", "Inactive", "Pending"]), salary: salary.optional() })
  .strict()
  .refine((body) => body.salary === undefined || body.status === "Active", { path: ["salary"], message: "A salary can only be set when activating." });
