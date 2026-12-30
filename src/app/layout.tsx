import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { AppProviders } from "@/components/app-providers";
import { GlobalWinterLoader } from "@/components/winter/global-winter-loader";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "EVENTIFY | Student innovation across Bangladesh",
    template: "%s | EVENTIFY",
  },
  description: "A student-focused organization building opportunities, communities and platforms for the next generation of Bangladesh.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} h-full antialiased`}
      suppressHydrationWarning
      data-scroll-behavior="smooth"
    >
      <body className="min-h-full flex flex-col">
        <GlobalWinterLoader />
        <div className="relative z-[1] flex min-h-screen flex-1 flex-col">
          <AppProviders>{children}</AppProviders>
        </div>
      </body>
    </html>
  );
}
