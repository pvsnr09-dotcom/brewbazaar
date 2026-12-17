import { z } from "zod";

/** bcrypt only uses the first 72 bytes of a password, so longer ones are rejected, not truncated. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;

const byteLength = (value: string) => new TextEncoder().encode(value).length;

const email = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .max(254, "That email address is too long.")
  .pipe(z.email({ error: "Enter a valid email address." }));

const newPassword = z
  .string({ error: "Enter a password." })
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .refine((value) => byteLength(value) <= PASSWORD_MAX_BYTES, {
    error: "That password is too long (maximum 72 bytes).",
  })
  .refine((value) => value.trim().length > 0, { error: "Enter a password." });

export const signupSchema = z.object({
  email,
  password: newPassword,
  name: z
    .string()
    .trim()
    .max(80, "Keep your name under 80 characters.")
    .optional()
    .transform((value) => (value ? value : undefined)),
});

export const loginSchema = z.object({
  email,
  password: z
    .string({ error: "Enter your password." })
    .min(1, "Enter your password.")
    .refine((value) => byteLength(value) <= PASSWORD_MAX_BYTES, {
      error: "Email or password is incorrect.",
    }),
});

export type SignupInput = z.output<typeof signupSchema>;
export type LoginInput = z.output<typeof loginSchema>;

/** Field → first error message, for form display. Never includes submitted values. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    result[field] ??= issue.message;
  }
  return result;
}
