import type { Metadata } from "next";
import { GlobalSearchWorkspace } from "@/components/discovery/global-search";

export const metadata: Metadata = { title: "Discover" };

export default function SearchPage() {
  return <GlobalSearchWorkspace />;
}
