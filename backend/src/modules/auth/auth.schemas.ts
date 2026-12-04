import { z } from "zod";

// Field limits mirror schema.txt column sizes and the frontend validators in waslaSchema.js.

export const emailField = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .max(254, "Email must be at most 254 characters.")
  .pipe(z.email("Enter a valid email address."))
  .transform((v) => v.toLowerCase());

/** New-password policy: 10–128 characters with at least one letter and one digit. */
export const newPasswordField = z
  .string()
  .min(10, "Password must be 10–128 characters.")
  .max(128, "Password must be 10–128 characters.")
  .refine((v) => /\p{L}/u.test(v) && /\p{Nd}/u.test(v), "Password must include at least one letter and one number.");

const optionalPhone = z
  .string()
  .trim()
  .max(20, "Phone number must be at most 20 characters.")
  .nullish()
  .transform((v) => (v ? v : null));

const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);

export const signInBody = z.object({
  email: emailField,
  // Sign-in accepts any non-empty password so policy changes never lock out existing users.
  password: z.string().min(1, "Enter your password.").max(1024),
  rememberMe: z.boolean().optional().default(false),
});

// .strict() rejects unknown keys such as `type: "Applicant"` or `clientType` (unsupported in the schema).
export const registerClientBody = z
  .object({
    name: requiredText("Full name", 150),
    email: emailField,
    password: newPasswordField,
    phone: optionalPhone,
    address: requiredText("Address", 500),
  })
  .strict();

export const registerSupplierBody = z
  .object({
    name: requiredText("Supplier name", 150),
    email: emailField,
    password: newPasswordField,
    phone: optionalPhone,
    taxRegNo: requiredText("Tax registration number", 50),
    address: requiredText("Address", 500),
  })
  .strict();

const salary = z.number().finite().min(0, "Salary must be 0 or greater.").max(9_999_999_999_999_999.99);

export const createStaffBody = z.discriminatedUnion("role", [
  z
    .object({
      role: z.literal("Administrator"),
      name: requiredText("Full name", 150),
      email: emailField,
      password: newPasswordField,
      phone: optionalPhone,
      accStatus: z.enum(["Active", "Pending"]).optional().default("Active"),
      administrator: z.object({ title: requiredText("Title", 100), department: requiredText("Department", 100), salary }).strict(),
    })
    .strict(),
  z
    .object({
      role: z.literal("Engineer"),
      name: requiredText("Full name", 150),
      email: emailField,
      password: newPasswordField,
      phone: optionalPhone,
      accStatus: z.enum(["Active", "Pending"]).optional().default("Active"),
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
      role: z.literal("Worker"),
      name: requiredText("Full name", 150),
      email: emailField,
      password: newPasswordField,
      phone: optionalPhone,
      accStatus: z.enum(["Active", "Pending"]).optional().default("Active"),
      worker: z
        .object({
          salary,
          skills: z.string().trim().max(4000).nullish().transform((v) => (v ? v : null)),
          availability: z.boolean().optional().default(true),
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

export const updateStatusBody = z.object({ status: z.enum(["Active", "Inactive", "Pending"]) }).strict();
