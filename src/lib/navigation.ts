import {
  Bell,
  Compass,
  LayoutDashboard,
  Trophy,
  Award,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  Home,
  BriefcaseBusiness,
  CalendarDays,
  UsersRound,
  Lightbulb,
  type LucideIcon,
} from "lucide-react";

export type WorkspaceSection = {
  slug: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const workspaceSections: WorkspaceSection[] = [
  {
    slug: "search",
    label: "Search",
    description: "Search events and teams.",
    icon: Compass,
  },
  {
    slug: "community",
    label: "Community",
    description: "Join learning groups, community projects, and organized events.",
    icon: UsersRound,
  },
  {
    slug: "events",
    label: "Events",
    description: "Discover campus events, competitions, and opportunities.",
    icon: Compass,
  },
  {
    slug: "teams",
    label: "Teams",
    description: "Bring people together to build, practice, and compete.",
    icon: Sparkles,
  },
  {
    slug: "opportunities",
    label: "Opportunities",
    description: "Discover hackathons, competitions, internships, and workshops.",
    icon: BriefcaseBusiness,
  },
  {
    slug: "innovation",
    label: "Innovation Projects",
    description: "Find student projects and innovation collaborators.",
    icon: Lightbulb,
  },
  {
    slug: "leaderboards",
    label: "Leaderboards",
    description: "Celebrate real participation, achievements, winners, and contributions.",
    icon: Trophy,
  },
  {
    slug: "certificates",
    label: "Certificates",
    description: "Manage event certificates and verify credentials.",
    icon: Award,
  },
  {
    slug: "notifications",
    label: "Notifications",
    description: "Keep up with the updates that matter to you.",
    icon: Bell,
  },
  {
    slug: "profile",
    label: "Profile",
    description: "Shape your student profile and make your interests visible.",
    icon: UserRound,
  },
  {
    slug: "settings",
    label: "Settings",
    description: "Manage your account, preferences, and privacy choices.",
    icon: Settings2,
  },
  {
    slug: "admin",
    label: "Admin",
    description: "A foundation for future platform administration tools.",
    icon: ShieldCheck,
  },
];

export const homeNavigation = {
  href: "/dashboard",
  label: "Home",
  icon: LayoutDashboard,
};

export const workspaceNavigation = [
  { href: "/dashboard", label: "Home", icon: Home, matches: (pathname: string) => pathname === "/dashboard" },
  { href: "/events", label: "Events", icon: CalendarDays, matches: (pathname: string) => pathname === "/events" || pathname.startsWith("/events/") },
  { href: "/community", label: "Community", icon: UsersRound, matches: (pathname: string) => pathname === "/community" || pathname.startsWith("/community/") },
  { href: "/announcements", label: "Announcements", icon: Bell, matches: (pathname: string) => pathname === "/announcements" },
  { href: "/teams", label: "Teams", icon: Sparkles, matches: (pathname: string) => pathname === "/teams" || pathname.startsWith("/teams/") },
  { href: "/innovation", label: "Innovation Hub", icon: Lightbulb, matches: (pathname: string) => pathname === "/innovation" },
  { href: "/opportunities", label: "Opportunities", icon: BriefcaseBusiness, matches: (pathname: string) => pathname === "/opportunities" || pathname.startsWith("/opportunities/") },
  { href: "/leaderboards", label: "Leaderboards", icon: Trophy, matches: (pathname: string) => pathname === "/leaderboards" },
  { href: "/certificates", label: "Certificates", icon: Award, matches: (pathname: string) => pathname === "/certificates" || pathname.startsWith("/certificates/") },
] satisfies Array<{ href: string; label: string; icon: LucideIcon; matches: (pathname: string) => boolean }>;

export function getWorkspaceSection(slug: string) {
  return workspaceSections.find((section) => section.slug === slug);
}