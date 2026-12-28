import type { Metadata } from "next";
import { ApplicationLandingPage } from "@/components/cms/public-application-form";

export const metadata: Metadata = { title: "Submit an innovation" };

export default function InnovationApplicationPage() {
  return <ApplicationLandingPage type="innovation" />;
}
