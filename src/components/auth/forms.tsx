"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import {
  register,
  resendVerification,
  sendPasswordReset,
  signIn,
  updatePassword,
} from "@/app/actions/auth";
import { initialAuthFormState, type AuthFormState } from "@/lib/auth/schemas";

function InputField({
  label,
  name,
  error,
  hint,
  ...inputProps
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
}) {
  const id = `field-${name}`;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold">{label}</label>
      <input
        id={id}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="h-11 w-full rounded-md border bg-[var(--background)] px-3 text-sm text-[var(--foreground)] placeholder:text-[var(--muted)]/70 transition focus:border-[var(--accent)] focus:outline-none"
        {...inputProps}
      />
      {hint && !error && <p id={`${id}-hint`} className="text-[10px] leading-4 text-[var(--muted)]">{hint}</p>}
      {error && <p id={`${id}-error`} className="feedback-enter text-[11px] leading-4 text-rose-300">{error}</p>}
    </div>
  );
}

function FormNotice({ state }: { state: AuthFormState }) {
  if (!state.message) return null;

  return (
    <div
      role={state.status === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`feedback-enter rounded-lg border px-3.5 py-3 text-xs leading-5 ${state.status === "error" ? "border-rose-400/25 bg-rose-400/[0.07] text-[var(--foreground)]" : "border-emerald-300/25 bg-emerald-300/[0.07] text-[var(--foreground)]"}`}
    >
      {state.message}
    </div>
  );
}

function SubmitButton({ pending, children }: { pending: boolean; children: string }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-strong)] px-4 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-65"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

function fieldError(state: AuthFormState, name: string) {
  return state.fieldErrors?.[name];
}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialAuthFormState);
  const searchParams = useSearchParams();
  const accountDisabled = searchParams.get("error") === "account_disabled";
  const nextPath = searchParams.get("next") ?? "";

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={nextPath} />
      <InputField label="Email address" name="email" type="email" autoComplete="email" required placeholder="you@example.com" error={fieldError(state, "email")} />
      <InputField label="Password" name="password" type="password" autoComplete="current-password" required placeholder="Your password" error={fieldError(state, "password")} />
      <div className="-mt-1 flex justify-end"><Link href="/forgot-password" className="text-[11px] font-semibold text-[var(--accent)] hover:text-[var(--foreground)]">Forgot password?</Link></div>
      {accountDisabled && <FormNotice state={{ status: "error", message: "This account is suspended or disabled. Contact an administrator." }} />}
      <FormNotice state={state} />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
    </form>
  );
}

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(register, initialAuthFormState);
  const [resendState, resendAction, resendPending] = useActionState(resendVerification, initialAuthFormState);

  if (state.status === "success") {
    return (
      <div className="space-y-4">
        <FormNotice state={state} />
        {state.email && (
          <form action={resendAction}>
            <input type="hidden" name="email" value={state.email} />
            <button type="submit" disabled={resendPending} className="text-xs font-semibold text-[var(--accent)] hover:text-[var(--foreground)] disabled:opacity-60">
              {resendPending ? "Sending…" : "Resend verification email"}
            </button>
            <div className="mt-3"><FormNotice state={resendState} /></div>
          </form>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-3.5">
      <InputField label="Full name" name="fullName" autoComplete="name" required maxLength={80} placeholder="Your name" error={fieldError(state, "fullName")} />
      <InputField label="Username" name="username" autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" placeholder="your_username" hint="3–24 letters, numbers, or underscores." error={fieldError(state, "username")} />
      <InputField label="Email address" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" error={fieldError(state, "email")} />
      <InputField label="School, college, or university" name="institution" autoComplete="organization" maxLength={160} placeholder="Optional" error={fieldError(state, "institution")} />
      <InputField label="Password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} placeholder="Create a strong password" hint="10+ characters with uppercase, lowercase, and a number." error={fieldError(state, "password")} />
      <InputField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={128} placeholder="Enter it again" error={fieldError(state, "confirmPassword")} />
      <div className="space-y-1.5 pt-1">
        <label className="flex items-start gap-2.5 text-xs leading-5 text-[var(--muted)]">
          <input type="checkbox" name="terms" required className="mt-1 size-4 shrink-0 accent-[var(--accent-strong)]" />
          <span>I agree to the <Link href="/terms" target="_blank" className="font-semibold text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2">Terms and Conditions</Link>.</span>
        </label>
        {fieldError(state, "terms") && <p className="pl-6 text-[11px] text-rose-300">{fieldError(state, "terms")}</p>}
      </div>
      <FormNotice state={state} />
      <SubmitButton pending={pending}>Create account</SubmitButton>
      <p className="text-center text-[10px] leading-4 text-[var(--muted)]">Supabase Auth handles your password securely. Eventify never stores it in the profile database.</p>
    </form>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(sendPasswordReset, initialAuthFormState);

  return (
    <form action={formAction} className="space-y-4">
      <InputField label="Email address" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" error={fieldError(state, "email")} />
      <FormNotice state={state} />
      <SubmitButton pending={pending}>Send reset link</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState(updatePassword, initialAuthFormState);

  return (
    <form action={formAction} className="space-y-4">
      <InputField label="New password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} hint="10+ characters with uppercase, lowercase, and a number." error={fieldError(state, "password")} />
      <InputField label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required minLength={10} maxLength={128} error={fieldError(state, "confirmPassword")} />
      <FormNotice state={state} />
      <SubmitButton pending={pending}>Update password</SubmitButton>
    </form>
  );
}