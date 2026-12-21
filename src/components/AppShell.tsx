"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  TrendingUp,
  ShoppingCart,
  ArrowRightLeft,
  Factory,
  FileSpreadsheet,
  Settings,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Building2,
} from "lucide-react";
import { useErp } from "./ErpContext";

const NAV_ITEMS = [
  { href: "/", label: "Group Summary", short: "Summary", icon: LayoutDashboard },
  { href: "/sales", label: "Sales Summary", short: "Sales", icon: TrendingUp },
  { href: "/purchase", label: "Purchase Summary", short: "Purchase", icon: ShoppingCart },
  { href: "/job", label: "Job Work Summary", short: "Job Work", icon: ArrowRightLeft },
  { href: "/production", label: "Production Summary", short: "Prod.", icon: Factory },
  { href: "/sheets", label: "Google Sheets Sync", short: "Sheets", icon: FileSpreadsheet },
  { href: "/settings", label: "Companies & Roles", short: "Settings", icon: Settings },
];

const MOBILE_TABS = [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[5]];

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  floor_supervisor: "Floor Supv.",
  qc_inspector: "QC Inspector",
  accounts: "Accounts",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    profile,
    mainCompanies,
    subCompaniesForSelected,
    financialYears,
    selectedFY,
    setSelectedFY,
    selectedMainCompanyId,
    setSelectedMainCompanyId,
    selectedSubCompany,
    setSelectedSubCompany,
    searchQuery,
    setSearchQuery,
    darkMode,
    toggleDarkMode,
    signOut,
  } = useErp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  if (pathname === "/login") {
    return <>{children}</>;
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] transition-all duration-200 sticky top-0 h-screen ${
          collapsed ? "w-[74px]" : "w-[252px]"
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800/80">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <img src="/icons/logo.svg" alt="Maruti Group" className="h-8 w-8 rounded-xl shrink-0" />
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  Maruti Group
                </div>
                <div className="text-[10px] font-semibold text-teal-700 dark:text-teal-400 truncate">
                  Summary ERP · Sheets
                </div>
              </div>
            )}
          </Link>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-teal-700 text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                } ${collapsed ? "justify-center px-0" : ""}`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Quick Company Tree */}
        {!collapsed && (
          <div className="px-3 pb-2">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2.5 space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1.5 pb-0.5 flex items-center gap-1">
                <Building2 className="h-3 w-3" /> Main Companies
              </div>
              <button
                onClick={() => setSelectedMainCompanyId("all")}
                className={`w-full text-left px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  selectedMainCompanyId === "all"
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                }`}
              >
                All Maruti Group
              </button>
              {mainCompanies.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedMainCompanyId(c.id)}
                  className={`w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    selectedMainCompanyId === c.id
                      ? "bg-teal-700 text-white font-semibold"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="text-[10px] opacity-70">{c.shortCode}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!collapsed && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800">
            {profile && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    {profile.fullName}
                  </div>
                  <div className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                    {ROLE_LABELS[profile.role] ?? profile.role}
                  </div>
                </div>
                <button
                  onClick={signOut}
                  title="Sign out"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="no-print fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px]" onClick={() => setMobileDrawerOpen(false)} />
          <div className="relative z-10 h-full w-72 max-w-[85vw] bg-white dark:bg-[#0F172A] shadow-2xl flex flex-col pt-safe">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <img src="/icons/logo.svg" alt="Maruti Group" className="h-8 w-8 rounded-xl" />
                <div>
                  <div className="text-sm font-bold">Maruti Group ERP</div>
                  <div className="text-[10px] text-teal-600 font-semibold">Google Sheets Hub</div>
                </div>
              </div>
              <button onClick={() => setMobileDrawerOpen(false)} className="p-2 rounded-lg text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileDrawerOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold ${
                      active ? "bg-teal-700 text-white" : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3 pb-safe">
              <select
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-bold"
              >
                {financialYears.map((fy) => (
                  <option key={fy} value={fy}>{fy}</option>
                ))}
              </select>
              <select
                value={selectedMainCompanyId}
                onChange={(e) => setSelectedMainCompanyId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-bold"
              >
                <option value="all">All Maruti Group</option>
                {mainCompanies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              {profile && (
                <button
                  onClick={signOut}
                  className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900 py-2 text-xs font-bold text-rose-600"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign Out ({profile.fullName})
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-b border-slate-200/80 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 pt-safe">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1 max-w-xs hidden xl:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search party, bill, item..."
                className="w-full rounded-xl bg-slate-100/80 dark:bg-slate-800/70 pl-9 pr-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              />
            </div>

            {/* Global FY & Company Selectors */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
              <select
                aria-label="Financial Year"
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-2.5 py-1.5 text-xs font-bold text-teal-800 dark:text-teal-300 cursor-pointer shrink-0"
              >
                {financialYears.map((fy) => (
                  <option key={fy} value={fy}>{fy}</option>
                ))}
              </select>

              <select
                aria-label="Main Company"
                value={selectedMainCompanyId}
                onChange={(e) => setSelectedMainCompanyId(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
              >
                <option value="all">All Maruti Group</option>
                {mainCompanies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>

              {subCompaniesForSelected.length > 0 && (
                <select
                  aria-label="Sub Company"
                  value={selectedSubCompany}
                  onChange={(e) => setSelectedSubCompany(e.target.value)}
                  className="rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 px-2.5 py-1.5 text-xs font-bold text-sky-800 dark:text-sky-300 cursor-pointer shrink-0"
                >
                  <option value="all">All {subCompaniesForSelected.length} Sub-Companies</option>
                  {subCompaniesForSelected.map((sub) => (
                    <option key={sub.id} value={sub.name}>{sub.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href="/sheets"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 text-xs font-bold transition-colors"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Sync Sheets
            </Link>
            <button
              onClick={toggleDarkMode}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
              title="Toggle light/dark mode"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 pb-safe">
        <div className="grid grid-cols-5 h-15">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  active ? "text-teal-700 dark:text-teal-400" : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "stroke-[2.4]" : ""}`} />
                {item.short}
              </Link>
            );
          })}
          <button
            onClick={() => setMobileDrawerOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
            More
          </button>
        </div>
      </nav>
    </div>
  );
}
