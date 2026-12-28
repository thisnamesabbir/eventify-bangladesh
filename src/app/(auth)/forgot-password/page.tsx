import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { getOrganizationIdentity } from "@/lib/organization/server";

export const metadata: Metadata = { title: "Reset password" };

export default async function ForgotPasswordPage() {
  const identity = await getOrganizationIdentity();
  return <AuthPage route="forgot-password" organizationName={identity.name} />;
}