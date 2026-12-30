"use client";

import dynamic from "next/dynamic";

const GlobalWinterWorld = dynamic(
  () => import("@/components/winter/global-winter-world").then((module) => module.GlobalWinterWorld),
  { ssr: false, loading: () => <div aria-hidden="true" className="winter-world-enchanted winter-world-fallback" /> },
);

export function GlobalWinterLoader() {
  return <GlobalWinterWorld />;
}
