import React, { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Cpu,
  LayoutDashboard,
  Workflow,
  Users,
  Inbox,
  Megaphone,
  Plug,
  Zap,
  BookOpen,
  Settings,
  ChevronsUpDown,
  Check,
  Menu,
  FlaskConical,
  LogOut,
  ArrowRight,
  CircleDot,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useYimy } from "@/lib/yimy/store";
import { demo } from "@/lib/yimy/apiClient";
import { useAuth } from "@/lib/AuthContext";

import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import ConnectionAlerts from "./ConnectionAlerts";
import Logo from "@/components/yimy/Logo";
import { Avatar, DemoBadge } from "@/components/yimy/primitives";

const mainNav = [
  { label: "Home", to: "/", icon: LayoutDashboard, end: true },
  { label: "Automations", to: "/automations", icon: Workflow },
  { label: "Contacts", to: "/contacts", icon: Users },
  { label: "Inbox", to: "/inbox", icon: Inbox, flag: "Optional" },
  { label: "Broadcasting", to: "/broadcasts", icon: Megaphone, flag: "Later" },
];

const setupNav = [
  { label: "Channels & Connections", to: "/channels", icon: Plug },
  { label: "Business Actions", to: "/actions", icon: Zap },
  { label: "Knowledge", to: "/knowledge", icon: BookOpen },
  { label: "Settings & Team", to: "/settings", icon: Settings },
];

function NavItem({ item, unread, onNavigate, collapsed = false }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group flex min-h-[40px] items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
          collapsed && "justify-center px-0",
          isActive
            ? "bg-card text-foreground shadow-[0_1px_2px_rgba(28,29,27,0.06)] ring-1 ring-border"
            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn("h-4 w-4 shrink-0", isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} aria-hidden="true" />
          <span className={cn("flex-1 truncate", collapsed && "sr-only")}>{item.label}</span>
          {unread > 0 && item.to === "/inbox" && (
            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">{unread}</span>
          )}
          {item.flag && !unread && (
            <span className="rounded border border-border px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">
              {item.flag}
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

function Switcher({ onNavigate, collapsed = false }) {
  const { db, workspace, workspaceId, applications, application, selectWorkspace, selectApplication } = useYimy();
  const workspaces = db?.workspaces || [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn("flex w-full items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-2 text-left transition-colors hover:border-primary/30 hover:bg-card", collapsed && "justify-center px-1.5")}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-[11px] font-bold uppercase text-accent-foreground">
            {workspace?.name?.slice(0, 2) || "YC"}
          </span>
          <span className={cn("min-w-0 flex-1", collapsed && "sr-only")}>
            <span className="block truncate text-[12px] font-semibold leading-tight text-foreground">{workspace?.name}</span>
            <span className="block truncate text-[11px] leading-tight text-muted-foreground">{application?.name}</span>
          </span>
          {!collapsed && <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
          <span className="sr-only">Switch workspace or application</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[272px]">
        <DropdownMenuLabel className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">Workspace</DropdownMenuLabel>
        {workspaces.map((ws) => (
          <DropdownMenuItem key={ws.id} onSelect={() => { selectWorkspace(ws.id); onNavigate?.(); }} className="gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-secondary text-[10px] font-bold uppercase">
              {ws.name.slice(0, 2)}
            </span>
            <span className="flex-1 truncate text-[13px]">{ws.name}</span>
            {ws.id === workspaceId && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">Application</DropdownMenuLabel>
        {applications.map((app) => (
          <DropdownMenuItem key={app.id} onSelect={() => { selectApplication(app.id); onNavigate?.(); }} className="gap-2">
            <CircleDot className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1 truncate text-[13px]">{app.name}</span>
            {app.id === application?.id && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {demo && <DropdownMenuItem asChild>
          <Link to="/setup" className="gap-2 text-[13px]">
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            Setup checklist
          </Link>
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarBody({ onNavigate, collapsed = false, onToggleCollapse }) {
  const { conversations, automations } = useYimy();
  const { user, logout } = useAuth();
  const unread = (conversations || []).reduce((sum, c) => sum + (c.unread || 0), 0);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={cn("px-3 pb-3 pt-4", collapsed && "px-2")}>
        <div className={cn("mb-3 flex items-center", collapsed ? "flex-col gap-2" : "justify-between")}>
        <Link to="/" onClick={onNavigate} className="flex items-center rounded-lg px-1 py-1" aria-label="YimyChat home">
          <Logo compact={collapsed} />
        </Link>
        {onToggleCollapse && <button type="button" onClick={onToggleCollapse} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <PanelLeftOpen className="h-4 w-4"/> : <PanelLeftClose className="h-4 w-4"/>}</button>}
        </div>
        <Switcher onNavigate={onNavigate} collapsed={collapsed} />
      </div>

      <nav className={cn("yc-scroll flex-1 overflow-y-auto px-2 pb-4", collapsed && "px-1.5")} aria-label="Main navigation">
        <ul className="space-y-0.5">
          {mainNav.filter(item => demo || ["/", "/automations"].includes(item.to)).map((item) => (
            <li key={item.to}>
              <NavItem item={item} unread={unread} onNavigate={onNavigate} collapsed={collapsed} />
            </li>
          ))}
        </ul>
        {!collapsed && <p className="yc-label px-2.5 pb-1.5 pt-5">Setup</p>}
        <ul className="space-y-0.5">
          {!demo && user?.is_platform_admin && <li>
            <NavItem item={{ label: "Channel Management", to: "/platform/channels", icon: Settings }}
              unread={0} onNavigate={onNavigate} collapsed={collapsed} />
          </li>}
          {!demo && user?.is_platform_admin && <li>
            <NavItem item={{ label: "AI Management", to: "/platform/ai", icon: Cpu }}
              unread={0} onNavigate={onNavigate} collapsed={collapsed} />
          </li>}
          {!demo && user?.is_platform_admin && <li>
            <NavItem item={{ label: "Action Registry", to: "/platform/action-registry", icon: Zap }}
              unread={0} onNavigate={onNavigate} collapsed={collapsed} />
          </li>}
          {setupNav.filter(item => demo || ["/channels", "/actions"].includes(item.to)).map((item) => (
            <li key={item.to}>
              <NavItem item={item} unread={0} onNavigate={onNavigate} collapsed={collapsed} />
            </li>
          ))}
        </ul>
        {demo && !collapsed && <div className="mt-5 rounded-lg border border-dashed border-amber-300/70 bg-amber-50/50 px-2.5 py-2">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-900">
            <FlaskConical className="h-3 w-3" aria-hidden="true" /> Prototype workspace
          </p>
          <p className="mt-1 text-[11px] leading-snug text-amber-900/80">
            {automations?.length || 0} automations seeded. Nothing is sent to customers.
          </p>
        </div>}
      </nav>

      <div className={cn("border-t border-border px-3 py-3", collapsed && "px-1.5")}>
        <div className="flex items-center gap-2">
          <Avatar name={user?.full_name || "Admin"} size="sm" />
          <div className={cn("min-w-0 flex-1", collapsed && "sr-only")}>
            <p className="truncate text-[12px] font-semibold leading-tight text-foreground">{user?.full_name || "Admin"}</p>
            <p className="truncate text-[11px] leading-tight text-muted-foreground">{user?.email || (user?.is_platform_admin ? "KT administrator" : "Workspace admin")}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className={cn("flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground", collapsed && "ml-auto")}
            aria-label="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        {demo && !collapsed && <div className="mt-2">
          <DemoBadge>All external calls simulated</DemoBadge>
        </div>}
      </div>
    </div>
  );
}

export default function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const { application, workspace } = useYimy();
  const fullBleed = location.pathname.startsWith("/automations/") || location.pathname === "/test";

  return (
    <div className="fixed inset-0 flex min-h-0 overflow-hidden bg-background">
      <aside className={cn("sticky top-0 hidden h-full shrink-0 border-r border-border bg-[#FBFAF6] transition-[width] duration-200 lg:flex lg:flex-col", sidebarCollapsed ? "w-[72px]" : "w-[256px]")}>
        <SidebarBody collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((value) => !value)} />
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/95 px-3 py-2 backdrop-blur lg:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[300px] p-0">
              <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
              <SidebarBody onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-semibold leading-tight text-foreground">{application?.name || "YimyChat"}</p>
            <p className="truncate text-[10px] leading-tight text-muted-foreground">{workspace?.name}</p>
          </div>
          {demo && <DemoBadge>Demo</DemoBadge>}
        </header>

        {!demo && <ConnectionAlerts key={application?.id} />}
        <main className={cn("min-h-0 min-w-0 flex-1", fullBleed ? "overflow-hidden" : "overflow-y-auto px-4 py-5 md:px-8 md:py-7")}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}


