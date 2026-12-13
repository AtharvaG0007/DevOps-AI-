import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "DevOps AI — Understand what broke", description: "Evidence-based AI investigations for software teams.", applicationName: "DevOps AI" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
