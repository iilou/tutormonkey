import { z } from "zod";

const usernamePattern = /^[a-z0-9_]{3,24}$/;

export const profileSchema = z
  .object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .refine((value) => value === "" || usernamePattern.test(value), "Use 3 to 24 letters, numbers or underscores."),
    currentPassword: z.string(),
    password: z
      .string()
      .refine((value) => value === "" || value.length >= 8, "Use at least 8 characters.")
      .refine((value) => value.length <= 72, "Use at most 72 characters."),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Passwords don’t match.",
    path: ["confirmPassword"],
  })
  .refine((values) => values.password === "" || values.currentPassword !== "", {
    message: "Enter your current password.",
    path: ["currentPassword"],
  });

export type ProfileValues = z.infer<typeof profileSchema>;
