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

export const optionalPhone = z
  .string()
  .trim()
  .max(20, "Phone number must be at most 20 characters.")
  .nullish()
  .transform((v) => (v ? v : null));

export const requiredText = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required.`).max(max, `${label} must be at most ${max} characters.`);

export const signInBody = z.object({
  email: emailField,
  // Sign-in accepts any non-empty password so policy changes never lock out existing users.
  password: z.string().min(1, "Enter your password.").max(1024),
  rememberMe: z.boolean().default(false),
});

export const changePasswordBody = z
  .strictObject({
    currentPassword: z.string().min(1, "Enter your current password.").max(1024),
    newPassword: newPasswordField,
  })
  .refine((body) => body.currentPassword !== body.newPassword, {
    message: "New password must be different from your current password.",
    path: ["newPassword"],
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

/**
 * `PATCH /auth/me/profile`: the fields an account may change itself. Email and password are not
 * editable here; `address` belongs to Clients and Suppliers, `taxRegNo` to Suppliers, `skills` to Workers and `specialization` /
 * `yearsOfExp` to Engineers only (the repository refuses them for other roles).
 * An omitted key is left alone; `phone: null` or "" clears the phone number.
 */
export const updateProfileBody = z
  .strictObject({
    name: requiredText("Full name", 150).optional(),
    phone: z
      .string()
      .trim()
      .max(20, "Phone number must be at most 20 characters.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    address: requiredText("Address", 500).optional(),
    taxRegNo: requiredText("Tax registration number", 50).optional(),
    skills: z
      .string()
      .trim()
      .max(4000, "Skills must be at most 4000 characters.")
      .nullable()
      .optional()
      .transform((v) => (v === undefined ? undefined : v || null)),
    specialization: requiredText("Specialization", 150).optional(),
    yearsOfExp: z.number().int("Use whole years.").min(0, "Years of experience must be 0 or greater.").max(80, "Years of experience must be at most 80.").optional(),
  })
  .refine((body) => Object.values(body).some((v) => v !== undefined), { message: "Change at least one field." });

/** Job applicants sign up as Workers or Engineers; the account stays Pending until an admin activates it. */
export const registerWorkerBody = z
  .object({
    name: requiredText("Full name", 150),
    email: emailField,
    password: newPasswordField,
    phone: optionalPhone,
    skills: z.string().trim().max(4000, "Skills must be at most 4000 characters.").nullish().transform((v) => (v ? v : null)),
  })
  .strict();

export const registerEngineerBody = z
  .object({
    name: requiredText("Full name", 150),
    email: emailField,
    password: newPasswordField,
    phone: optionalPhone,
    specialization: requiredText("Specialization", 150),
    yearsOfExp: z.number().int("Use whole years.").min(0, "Years of experience must be 0 or greater.").max(80, "Years of experience must be at most 80."),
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
