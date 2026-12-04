import type { Metadata } from "next";
import { VideoApp } from "@/components/video/video-app";

export const metadata: Metadata = { title: "Video" };

export default function VideoPage() {
  return <VideoApp />;
}
