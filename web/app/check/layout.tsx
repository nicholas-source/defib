import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Check a contract · Defib",
  description: "Run Defib's triage on any reactive contract on Lasna, with a second opinion from Reactive MCP.",
};

export default function CheckLayout({ children }: { children: React.ReactNode }) {
  return children;
}
