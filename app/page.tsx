import { Suspense } from "react";
import { EditorApp } from "@/components/editor/editor-app";

export default function Home() {
  return (
    <Suspense>
      <EditorApp />
    </Suspense>
  );
}
