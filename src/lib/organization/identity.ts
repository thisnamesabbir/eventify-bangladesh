export type OrganizationIdentity = {
  name: string;
  tagline: string;
  homepageHeadline: string;
  positioning: string;
  purpose: string;
  vision: string;
  mission: string;
  focusAreas: string[];
  objectives: string[];
  logoUrl: string;
  bannerUrl: string;
  faviconUrl: string;
  heroImageUrl: string;
  about: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
};

export const DEFAULT_ORGANIZATION_IDENTITY: OrganizationIdentity = {
  name: "EVENTIFY",
  tagline: "Connect. Create. Compete. Grow.",
  homepageHeadline: "A home for Bangladesh’s next generation of makers.",
  positioning: "A student-focused organization building opportunities, communities and platforms for the next generation of Bangladesh.",
  purpose: "Eventify exists to support students, young innovators, creators, developers, gamers and future entrepreneurs across Bangladesh.",
  vision: "To build a connected ecosystem where every student in Bangladesh gets the opportunity, resources and support to innovate, create, compete and grow.",
  mission: "Support students through technology and ICT, robotics and engineering, gaming and esports, cybersecurity, artificial intelligence, programming, science and innovation, entrepreneurship, game development, creative technology, student collaboration, competitions and events, mentorship and industry connections.",
  focusAreas: [
    "Technology and ICT",
    "Robotics and Engineering",
    "Gaming and Esports",
    "Cybersecurity",
    "Artificial Intelligence",
    "Programming",
    "Science and Innovation",
    "Entrepreneurship",
    "Game Development",
    "Creative Technology",
    "Student Collaboration",
    "Competitions and Events",
    "Mentorship and Industry Connections",
  ],
  objectives: [
    "Discover talented students across Bangladesh.",
    "Give students opportunities to showcase inventions.",
    "Support student-led innovation projects.",
    "Help students find teammates.",
    "Organize technology and gaming events.",
    "Connect students with companies and sponsors.",
    "Build communities in schools, colleges and universities.",
    "Create opportunities for student leadership.",
    "Support young developers and creators.",
    "Build a nationwide student network.",
  ],
  logoUrl: "/branding/eventify-mark.png",
  bannerUrl: "",
  faviconUrl: "/branding/eventify-mark.png",
  heroImageUrl: "",
  about: "",
  contactEmail: "",
  contactPhone: "",
  contactAddress: "",
  primaryCtaLabel: "Explore opportunities",
  primaryCtaHref: "/events",
  secondaryCtaLabel: "Browse events",
  secondaryCtaHref: "/events",
};

function settingText(settings: Record<string, unknown>, key: string, fallback: string, maxLength: number) {
  const value = settings[key];
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLength);
}

function settingLines(settings: Record<string, unknown>, key: string, fallback: string[]) {
  const value = settings[key];
  if (typeof value !== "string") return fallback;
  return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 30);
}

function safeImageUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function safeNavigationHref(value: unknown, fallback: string) {
  if (typeof value !== "string" || value.length > 500) return fallback;
  const href = value.trim();
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function organizationIdentityFromSettings(value: unknown): OrganizationIdentity {
  const settings = value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

  const secondaryCtaHref = safeNavigationHref(settings.homepage_secondary_cta_href, DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaHref);
  const isLegacyCommunityCta = secondaryCtaHref === "/community" || secondaryCtaHref === "/communities";
  return {
    name: settingText(settings, "platform_name", DEFAULT_ORGANIZATION_IDENTITY.name, 120),
    tagline: settingText(settings, "organization_tagline", DEFAULT_ORGANIZATION_IDENTITY.tagline, 160),
    homepageHeadline: settingText(settings, "homepage_headline", DEFAULT_ORGANIZATION_IDENTITY.homepageHeadline, 140)
      || DEFAULT_ORGANIZATION_IDENTITY.homepageHeadline,
    positioning: settingText(settings, "organization_positioning", DEFAULT_ORGANIZATION_IDENTITY.positioning, 500),
    purpose: settingText(settings, "organization_purpose", DEFAULT_ORGANIZATION_IDENTITY.purpose, 1500),
    vision: settingText(settings, "organization_vision", DEFAULT_ORGANIZATION_IDENTITY.vision, 1500),
    mission: settingText(settings, "organization_mission", DEFAULT_ORGANIZATION_IDENTITY.mission, 3000),
    focusAreas: settingLines(settings, "organization_focus_areas", DEFAULT_ORGANIZATION_IDENTITY.focusAreas),
    objectives: settingLines(settings, "organization_objectives", DEFAULT_ORGANIZATION_IDENTITY.objectives),
    logoUrl: safeImageUrl(settings.logo_url) || DEFAULT_ORGANIZATION_IDENTITY.logoUrl,
    bannerUrl: "",
    faviconUrl: safeImageUrl(settings.favicon_url) || DEFAULT_ORGANIZATION_IDENTITY.faviconUrl,
    heroImageUrl: safeImageUrl(settings.homepage_hero_image_url),
    about: settingText(settings, "organization_about", "", 5000),
    contactEmail: settingText(settings, "organization_contact_email", "", 320),
    contactPhone: settingText(settings, "organization_contact_phone", "", 40),
    contactAddress: settingText(settings, "organization_contact_address", "", 500),
    primaryCtaLabel: settingText(settings, "homepage_primary_cta_label", DEFAULT_ORGANIZATION_IDENTITY.primaryCtaLabel, 60),
    primaryCtaHref: safeNavigationHref(settings.homepage_primary_cta_href, DEFAULT_ORGANIZATION_IDENTITY.primaryCtaHref),
    secondaryCtaLabel: isLegacyCommunityCta
      ? DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaLabel
      : settingText(settings, "homepage_secondary_cta_label", DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaLabel, 60),
    secondaryCtaHref: isLegacyCommunityCta
      ? DEFAULT_ORGANIZATION_IDENTITY.secondaryCtaHref
      : secondaryCtaHref,
  };
}
