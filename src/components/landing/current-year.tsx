import { io } from "next/cache";

export async function CurrentYear({ organizationName }: { organizationName: string }) {
  await io();
  const year = new Date().getFullYear();

  return <span>© {year} {organizationName}</span>;
}
