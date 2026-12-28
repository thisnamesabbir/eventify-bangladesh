import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { getOrganizationIdentity } from "@/lib/organization/server";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const identity = await getOrganizationIdentity();
  return <AuthPage route="login" organizationName={identity.name} />;
}