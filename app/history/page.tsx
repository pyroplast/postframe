import type { Metadata } from "next";
import { HistoryApp } from "@/components/history/history-app";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return <HistoryApp />;
}
