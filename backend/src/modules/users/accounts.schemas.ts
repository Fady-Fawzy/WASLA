import { z } from "zod";
import { emailField, newPasswordField, optionalPhone, requiredText } from "../auth/auth.schemas.js";

const salary = z.number().finite().min(0, "Salary must be 0 or greater.").max(9_999_999_999_999_999.99);

/**
 * ADM-018: the Super Admin creates General or Material admins (stored in Atitle). There is only one
 * Super Admin (made with `npm run admin:create`). Engineers and Workers join through the job
 * application sign-up and are activated by an administrator.
 */
export const createStaffBody = z
  .object({
    name: requiredText("Full name", 150),
    email: emailField,
    password: newPasswordField,
    phone: optionalPhone,
    accStatus: z.enum(["Active", "Pending"]).default("Active"),
    role: z.literal("Administrator", { message: "Only Administrator accounts can be created here; engineers and workers apply through sign-up." }),
    administrator: z
      .object({
        title: z.enum(["General Admin", "Material Admin"], { message: "Choose General Admin or Material Admin." }),
        department: requiredText("Department", 100),
        salary,
      })
      .strict(),
  })
  .strict();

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
