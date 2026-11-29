import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { AppProvider } from "@/app/provider";

import "./globals.css";

const inter = localFont({
  src: "./fonts/inter.woff2",
  weight: "100 900",
  variable: "--font-inter",
});

const lora = localFont({
  src: "./fonts/lora.woff2",
  weight: "400 700",
  variable: "--font-lora",
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: "TutorMonkey",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${lora.variable}`} suppressHydrationWarning>
      <body>
        <AppProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
          >
            Skip to content
          </a>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
