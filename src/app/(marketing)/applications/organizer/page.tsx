import type { Metadata } from "next";
import { ApplicationLandingPage } from "@/components/cms/public-application-form";

export const metadata: Metadata = { title: "Become an Eventify organizer" };

export default function OrganizerApplicationPage() {
  return <ApplicationLandingPage type="organizer" />;
}
