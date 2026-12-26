import { z } from "zod";

const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.");

const email = z.string().trim().pipe(z.email("Enter a valid email."));

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, "Use 3 to 24 letters, numbers or underscores.");

export const signInSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or email."),
  password: z.string().min(1, "Enter your password."),
});

export const signUpSchema = z
  .object({
    username,
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords don’t match.",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({ email });

const newPassword = z
  .object({
    password,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords don’t match.",
    path: ["confirmPassword"],
  });

const emailedCode = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from the email.");

export const confirmEmailSchema = z.object({ email, code: emailedCode });

export const resetWithCodeSchema = z
  .object({
    email,
    code: emailedCode,
  })
  .and(newPassword);

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Enter your current password.") })
  .and(newPassword);

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ConfirmEmailInput = z.infer<typeof confirmEmailSchema>;
export type ResetWithCodeInput = z.infer<typeof resetWithCodeSchema>;

export type AuthResult = {
  error?: string;
  usernameError?: string;
  currentPasswordError?: string;
  notice?: string;
  codeSent?: boolean;
  emailToConfirm?: string;
};
