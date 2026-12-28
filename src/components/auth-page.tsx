import Link from "next/link";
import { KeyRound, LockKeyhole, UserRoundPlus } from "lucide-react";
import { ForgotPasswordForm, LoginForm, RegisterForm } from "@/components/auth/forms";

const authPages = {
  login: {
    title: "Welcome back",
    description: "Sign in to pick up where your campus life left off.",
    icon: LockKeyhole,
  },
  register: {
    title: "Make room for more",
    description: "Join students discovering events, opportunities, and teams.",
    icon: UserRoundPlus,
  },
  "forgot-password": {
    title: "Reset your password",
    description: "We’ll send a secure reset link if an account matches your email.",
    icon: KeyRound,
  },
} as const;

export type AuthRoute = keyof typeof authPages;

export function AuthPage({ route, organizationName }: { route: AuthRoute; organizationName: string }) {
  const page = authPages[route];
  const Icon = page.icon;

  return (
    <section className="rise-in w-full max-w-md border-y border-[var(--line)] bg-[var(--surface)] px-5 py-8 sm:border sm:px-9 sm:py-10">
      <span className="grid size-11 place-items-center border border-[var(--line)] bg-[var(--surface-raised)] text-[var(--accent)]">
        <Icon size={20} />
      </span>
      <h1 className="mt-6 text-3xl leading-tight sm:text-4xl">{page.title}</h1>
      <p className="mt-3 text-[13px] leading-6 text-[var(--muted)]">{page.description}</p>
      <div className="mt-7">
        {route === "login" && <LoginForm />}
        {route === "register" && <RegisterForm />}
        {route === "forgot-password" && <ForgotPasswordForm />}
      </div>
      {route === "login" && <p className="mt-6 border-t pt-5 text-center text-xs text-[var(--muted)]">New to {organizationName}? <Link href="/register" className="font-semibold text-[var(--accent)] hover:text-[var(--foreground)]">Create an account</Link></p>}
      {route === "register" && <p className="mt-6 border-t pt-5 text-center text-xs text-[var(--muted)]">Already on {organizationName}? <Link href="/login" className="font-semibold text-[var(--accent)] hover:text-[var(--foreground)]">Sign in</Link></p>}
      {route === "forgot-password" && <p className="mt-6 border-t pt-5 text-center text-xs text-[var(--muted)]">Remembered it? <Link href="/login" className="font-semibold text-[var(--accent)] hover:text-[var(--foreground)]">Back to sign in</Link></p>}
    </section>
  );
}