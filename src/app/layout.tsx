import type { Metadata, Viewport } from "next";
import "@fontsource-variable/red-hat-display";
import "@fontsource-variable/red-hat-text";
import "@fontsource-variable/red-hat-mono";
import "./globals.css";
import { Toaster } from "@/components/ui/toast";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Aividify: AI video studio", template: "%s · Aividify" },
  description: "Create cinematic videos, animate images, transform ideas into stories, and bring your creativity to life with AI.",
};
export const viewport: Viewport = { themeColor: "#05060d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
