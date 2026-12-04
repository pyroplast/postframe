import type { Metadata } from "next";
import { BulkApp } from "@/components/bulk/bulk-app";

export const metadata: Metadata = { title: "Bulk" };

export default function BulkPage() {
  return <BulkApp />;
}
