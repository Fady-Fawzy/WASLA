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
