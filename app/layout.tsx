import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/shell/providers";
import { SiteHeader } from "@/components/shell/site-header";
import { StaticBanner } from "@/components/shell/static-banner";
import { BASE_PATH } from "@/lib/runtime";

const inter = Inter({ variable: "--font-sans", subsets: ["latin", "latin-ext", "cyrillic", "greek"] });

export const metadata: Metadata = {
  title: { default: "PostFrame", template: "%s · PostFrame" },
  description: "Turn public X posts into images, carousels, PDFs and short videos. Open source, self-hosted, bring your own model.",
  manifest: `${BASE_PATH}/manifest.webmanifest`,
  icons: { icon: `${BASE_PATH}/icon.svg`, apple: `${BASE_PATH}/icons/icon-192.png` },
  appleWebApp: { capable: true, title: "PostFrame", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d10" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <Providers>
          <SiteHeader />
          <StaticBanner />
          <main className="flex-1 flex flex-col">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
