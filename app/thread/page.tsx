import type { Metadata } from "next";
import { Suspense } from "react";
import { ThreadApp } from "@/components/thread/thread-app";

export const metadata: Metadata = { title: "Thread" };

export default function ThreadPage() {
  return (
    <Suspense>
      <ThreadApp />
    </Suspense>
  );
}
