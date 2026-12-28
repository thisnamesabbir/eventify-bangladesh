import type { Metadata } from "next";
import { ApplicationLandingPage } from "@/components/cms/public-application-form";

export const metadata: Metadata = { title: "Volunteer with Eventify" };

export default function VolunteerApplicationPage() {
  return <ApplicationLandingPage type="volunteer" />;
}
