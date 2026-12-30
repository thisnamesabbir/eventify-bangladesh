import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { CookieNotice } from "@/components/cms/cookie-notice";
import { MarketingFooter } from "@/components/landing/marketing-footer";
import { MarketingNav } from "@/components/landing/marketing-nav";
import { getPublicWebsiteSettings } from "@/lib/cms/public";
import { getOrganizationIdentity } from "@/lib/organization/server";

export async function generateMetadata(): Promise<Metadata> {
  const [identity, settings] = await Promise.all([getOrganizationIdentity(), getPublicWebsiteSettings()]);
  return {
    title: { default: settings?.seo_title || `${identity.name} | Student innovation across Bangladesh`, template: `%s | ${identity.name}` },
    description: settings?.meta_description || identity.positioning,
    icons: identity.faviconUrl ? { icon: identity.faviconUrl } : undefined,
  };
}

async function MarketingLayoutContent({ children }: Readonly<{ children: React.ReactNode }>) {
  await connection();
  const [identity, settings] = await Promise.all([getOrganizationIdentity(), getPublicWebsiteSettings()]);
  return (
    <div className="public-winter relative">
      <MarketingNav identity={identity} />
      {children}
      <MarketingFooter identity={identity} footerText={settings?.footer_text ?? ""} />
      <CookieNotice notice={settings?.cookie_notice ?? ""} />
    </div>
  );
}

export default function MarketingLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<div className="min-h-screen animate-pulse bg-[var(--background)]" aria-label="Loading page" />}>
      <MarketingLayoutContent>{children}</MarketingLayoutContent>
    </Suspense>
  );
}