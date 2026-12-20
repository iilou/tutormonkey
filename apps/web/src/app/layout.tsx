import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { AppProvider } from "@/app/provider";
import { cn } from "@/utils/cn";

import "./globals.css";

const onest = localFont({
  src: "./fonts/onest.woff2",
  weight: "100 900",
  variable: "--font-onest",
});

const hankenGrotesk = localFont({
  src: "./fonts/hanken-grotesk.woff2",
  weight: "100 900",
  variable: "--font-hanken-grotesk",
});

const geistMono = localFont({
  src: "./fonts/geist-mono.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "TutorMonkey",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={cn(onest.variable, hankenGrotesk.variable, geistMono.variable)}
      suppressHydrationWarning
    >
      <body>
        <AppProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-button-primary focus:px-3 focus:py-2 focus:text-button-primary-fg"
          >
            Skip to content
          </a>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
