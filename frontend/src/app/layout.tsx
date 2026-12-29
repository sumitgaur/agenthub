import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "AgentHub — The Global AI Agent Marketplace",
  description:
    "Discover AI. Delegate Work. Unlock Possibilities. Buy, subscribe to, and publish specialized AI Agents with transparent 85/15 creator monetization.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B1220]">
        <AuthProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
