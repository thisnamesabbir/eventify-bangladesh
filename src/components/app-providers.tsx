"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { ModalProvider } from "@/components/ui/modal-provider";

export function AppProviders({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem={true} storageKey="eventify-theme" disableTransitionOnChange>
      <ModalProvider>
        {children}
        <Toaster position="bottom-right" richColors closeButton />
      </ModalProvider>
    </ThemeProvider>
  );
}