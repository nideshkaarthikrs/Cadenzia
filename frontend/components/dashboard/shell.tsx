"use client";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Building2,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  PanelLeft,
  Settings2,
  Wallet,
  X,
} from "lucide-react";
import { APP_NAME, API_CONFIGURATION_ERROR, VOICE_CONSOLE_PATH } from "@/lib/config";
import { api, clearAccess, demoKey } from "@/lib/api";
import { keys } from "@/lib/query-keys";
import { useUI } from "@/stores/ui";
import type { Organisation } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "./primitives";
const orgTypeLabels: Record<Organisation["org_type"], string> = {
  coaching: "Coaching institute",
  school: "School",
  sports_academy: "Sports academy",
  arts_school: "Arts school",
};
const nav = [
  { href: "/", title: "Overview", icon: LayoutDashboard },
  { href: "/receivables", title: "Receivables", icon: Wallet },
  { href: "/queue", title: "Human review", icon: ClipboardCheck },
  { href: VOICE_CONSOLE_PATH, title: "Voice console", icon: Mic },
  { href: "/analytics", title: "Analytics", icon: BarChart3 },
  { href: "/policies", title: "Policies", icon: Settings2 },
  { href: "/audit", title: "Audit log", icon: FileText },
];
const subscribe = () => () => {};
export function AccessGate({ children }: { children: ReactNode }) {
  const key = useSyncExternalStore(subscribe, demoKey, () => undefined);
  useEffect(() => {
    if (key === "" || API_CONFIGURATION_ERROR)
      window.location.replace(
        "/access?next=" +
          encodeURIComponent(location.pathname + location.search),
      );
  }, [key]);
  return key && !API_CONFIGURATION_ERROR ? (
    children
  ) : (
    <div className="min-h-screen grid place-items-center">
      <div className="w-64">
        <LoadingState rows={2} />
      </div>
    </div>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  return (
    <AccessGate>
      <ShellContent>{children}</ShellContent>
    </AccessGate>
  );
}
function ShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const collapsed = useUI((s) => s.collapsed);
  const toggle = useUI((s) => s.toggleSidebar);
  const [mobile, setMobile] = useState(false);
  const org = useQuery({
    queryKey: keys.org,
    queryFn: () => api.org(),
    staleTime: 30000,
    refetchInterval: 30000,
  });
  const claims = useQuery({
    queryKey: keys.claims(),
    queryFn: () => api.claims(),
    refetchInterval: 5000,
    enabled: org.isSuccess,
  });
  const escalations = useQuery({
    queryKey: keys.escalations(),
    queryFn: () => api.escalations(),
    refetchInterval: 5000,
    enabled: org.isSuccess,
  });
  const pendingReviews =
    claims.data && escalations.data
      ? claims.data.total + escalations.data.total
      : null;
  const active = nav.find((n) => n.href === pathname);
  return (
    <div className={"shell" + (collapsed ? " collapsed" : "")}>
      <a href="#main-content" className="skip-link">Skip to content</a>
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={"sidebar" + (mobile ? " mobile-open" : "")}>
        <div className="flex items-center justify-between px-2">
          <Link href="/" className="wordmark" aria-label={APP_NAME}>
            {collapsed ? "C" : APP_NAME.toLowerCase()}
            <span className="text-primary">.</span>
          </Link>
          <button
            aria-label="Close menu"
            className="mobile-menu"
            onClick={() => setMobile(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="workspace">
          <div className="workspace-icon">
            <Building2 size={18} />
          </div>
          <div className="workspace-text min-w-0">
            <p className="font-semibold text-xs leading-snug">
              {org.data?.name.split(",")[0] || "Organisation"}
            </p>
            <p className="muted text-[11px] mt-0.5">
              {org.data ? orgTypeLabels[org.data.org_type] || "Workspace" : "Workspace"}
            </p>
          </div>
        </div>
        <nav aria-label="Main navigation">
          <div className="nav-label">Workspace</div>
          {nav.map((n) => (
            <div key={n.href}>
              {n.href === "/policies" && (
                <div className="nav-label mt-7">Administration</div>
              )}
              <Link
                href={n.href}
                prefetch={n.href !== VOICE_CONSOLE_PATH}
                title={n.title}
                aria-label={
                  n.href === "/queue" && pendingReviews !== null
                    ? n.title + ", " + pendingReviews + " pending items"
                    : undefined
                }
                aria-current={pathname === n.href ? "page" : undefined}
                className={"nav-link" + (pathname === n.href ? " active" : "")}
                onClick={() => setMobile(false)}
              >
                <n.icon />
                <span className="nav-text flex-1">{n.title}</span>
                {n.href === "/queue" && pendingReviews !== null && (
                  <Badge
                    aria-hidden="true"
                    className={
                      "nav-text " + (pendingReviews > 0 ? "badge-amber" : "")
                    }
                  >
                    {pendingReviews > 99 ? "99+" : pendingReviews}
                  </Badge>
                )}
              </Link>
            </div>
          ))}
        </nav>
        <div className="mt-auto border-t pt-4">
          <button
            className="nav-link w-full"
            onClick={clearAccess}
            title="Sign out"
          >
            <LogOut />
            <span className="nav-text">Sign out</span>
          </button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="topbar">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="desktop-toggle"
              onClick={toggle}
              aria-label="Toggle sidebar"
            >
              <PanelLeft />
            </Button>
            <strong className="text-sm truncate">
              {active?.title || "Dashboard"}
            </strong>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[12px] text-muted-foreground hidden md:block">
              {org.data?.name}
            </span>
            {org.data?.demo_override_active && (
              <Badge className="badge-rose">Override active</Badge>
            )}
          </div>
        </header>
        <main className="main-content" id="main-content" tabIndex={-1}>
          {org.isPending ? (
            <LoadingState />
          ) : org.isError && !org.data ? (
            <ErrorState error={org.error} retry={() => org.refetch()} />
          ) : (
            <div className="page-surface" key={pathname}>{children}</div>
          )}
        </main>
      </div>
    </div>
  );
}
