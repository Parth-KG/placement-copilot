import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Placement Copilot",
  description: "An agent that reads campus placement notices, checks eligibility, researches the company and tracks deadlines.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans text-zinc-100 antialiased">{children}</body>
    </html>
  );
}
