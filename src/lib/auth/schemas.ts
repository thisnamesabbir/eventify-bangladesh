import { z } from "zod";

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, "Use 3–24 letters, numbers, or underscores.");

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name.").max(80, "Name must be 80 characters or fewer."),
    username: usernameSchema,
    email: emailSchema,
    password: z
      .string()
      .min(10, "Use at least 10 characters.")
      .max(128, "Password must be 128 characters or fewer.")
      .regex(/[a-z]/, "Add a lowercase letter.")
      .regex(/[A-Z]/, "Add an uppercase letter.")
      .regex(/[0-9]/, "Add a number."),
    confirmPassword: z.string(),
    institution: z.string().trim().max(160, "Institution must be 160 characters or fewer."),
    terms: z.boolean().refine((value) => value, "You must agree to the Terms and Conditions."),
  })
  .superRefine((values, context) => {
    if (values.password !== values.confirmPassword) {
      context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
    }
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

export const emailSchemaForRecovery = z.object({ email: emailSchema });

export const passwordSchema = z
  .object({
    password: z
      .string()
      .min(10, "Use at least 10 characters.")
      .max(128, "Password must be 128 characters or fewer.")
      .regex(/[a-z]/, "Add a lowercase letter.")
      .regex(/[A-Z]/, "Add an uppercase letter.")
      .regex(/[0-9]/, "Add a number."),
    confirmPassword: z.string(),
  })
  .superRefine((values, context) => {
    if (values.password !== values.confirmPassword) {
      context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match." });
    }
  });

const commaSeparatedList = z
  .string()
  .max(1000)
  .transform((value) => [...new Set(value.split(",").map((item) => item.trim()).filter(Boolean))])
  .pipe(z.array(z.string().min(1).max(40)).max(20, "Add no more than 20 items."));

export const profileSchema = z.object({
  username: usernameSchema,
  fullName: z.string().trim().min(2, "Enter your full name.").max(80),
  profileVisibility: z.enum(["public", "private"]),
  bio: z.string().trim().max(500, "Bio must be 500 characters or fewer."),
  institution: z.string().trim().max(160, "Institution must be 160 characters or fewer."),
  skills: commaSeparatedList,
  interests: commaSeparatedList,
  location: z.string().trim().max(120, "Location must be 120 characters or fewer."),
  department: z.string().trim().max(160, "Department must be 160 characters or fewer."),
  district: z.string().trim().max(120, "District must be 120 characters or fewer."),
  gamingInterests: commaSeparatedList,
});

export type AuthFormState = {
  status: "idle" | "success" | "error";
  message: string;
  fieldErrors?: Record<string, string>;
  email?: string;
};

export const initialAuthFormState: AuthFormState = { status: "idle", message: "" };