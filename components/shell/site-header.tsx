"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Moon, Sun, Settings, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { IS_STATIC } from "@/lib/runtime";
import { LogoMark } from "./logo";

const NAV = [
  { href: "/", label: "Editor" },
  { href: "/thread", label: "Thread" },
  { href: "/bulk", label: "Bulk" },
  { href: "/video", label: "Video" },
  ...(IS_STATIC ? [] : [{ href: "/history", label: "History" }, { href: "/docs", label: "API" }]),
];

export function SiteHeader() {
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <LogoMark className="size-6 text-primary" />
          <span>PostFrame</span>
        </Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn("rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground", isActive(n.href) && "bg-muted text-foreground")}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <Sun className="hidden dark:block" />
            <Moon className="dark:hidden" />
          </Button>
          <Link href="/settings" aria-label="Settings" className={cn("inline-flex size-8 items-center justify-center rounded-lg hover:bg-muted", isActive("/settings") && "bg-muted")}>
            <Settings className="size-4" />
          </Link>
          <Sheet>
            <SheetTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu" />}>
              <Menu />
            </SheetTrigger>
            <SheetContent side="left">
              <SheetHeader>
                <SheetTitle>PostFrame</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-1 px-4" aria-label="Mobile">
                {[...NAV, { href: "/settings", label: "Settings" }].map((n) => (
                  <Link key={n.href} href={n.href} className={cn("rounded-md px-3 py-2 text-sm hover:bg-muted", isActive(n.href) && "bg-muted font-medium")}>
                    {n.label}
                  </Link>
                ))}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
