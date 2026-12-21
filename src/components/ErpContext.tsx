"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { UserProfile } from "@/lib/supabase/mappers";
import type {
  MgCompany,
  MgSheetConnection,
  MgSummaryEntry,
  MgSyncLog,
} from "@/lib/maruti-types";
import { formatInrCompact, formatInrFull, formatQtyIn } from "@/lib/format-inr";

interface ToastMsg {
  id: number;
  text: string;
  tone: "success" | "info" | "error";
}

interface ErpContextValue {
  profile: UserProfile | null;
  companies: MgCompany[];
  mainCompanies: MgCompany[];
  subCompaniesForSelected: MgCompany[];
  connections: MgSheetConnection[];
  entries: MgSummaryEntry[];
  filteredEntries: MgSummaryEntry[];
  syncLogs: MgSyncLog[];
  financialYears: string[];
  selectedFY: string;
  setSelectedFY: (fy: string) => void;
  selectedMainCompanyId: string; // "all" or company id
  setSelectedMainCompanyId: (id: string) => void;
  selectedSubCompany: string; // "all" or sub company name
  setSelectedSubCompany: (name: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  toast: (text: string, tone?: "success" | "info" | "error") => void;
  inr: (amt: number, compact?: boolean) => string;
  qty: (n: number, unit?: string) => string;
  companyNameById: (id: string) => string;
  isPreviewData: boolean;
}

const ErpContext = createContext<ErpContextValue | null>(null);

export function ErpProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === "/login";

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [companies, setCompanies] = useState<MgCompany[]>([]);
  const [connections, setConnections] = useState<MgSheetConnection[]>([]);
  const [entries, setEntries] = useState<MgSummaryEntry[]>([]);
  const [syncLogs, setSyncLogs] = useState<MgSyncLog[]>([]);
  const [financialYears, setFinancialYears] = useState<string[]>(["FY 2026-27"]);

  const [selectedFY, setSelectedFY] = useState("FY 2026-27");
  const [selectedMainCompanyId, setSelectedMainCompanyIdState] = useState("all");
  const [selectedSubCompany, setSelectedSubCompany] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const toast = useCallback((text: string, tone: "success" | "info" | "error" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setSelectedMainCompanyId = useCallback((id: string) => {
    setSelectedMainCompanyIdState(id);
    setSelectedSubCompany("all");
  }, []);

  const refresh = useCallback(async () => {
    if (isLogin) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch("/api/maruti", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) return;
      const json = await res.json();
      setProfile(json.profile ?? null);
      setCompanies(json.companies ?? []);
      setConnections(json.connections ?? []);
      setEntries(json.entries ?? []);
      setSyncLogs(json.syncLogs ?? []);
      if (json.financialYears?.length) {
        setFinancialYears(json.financialYears);
        setSelectedFY((prev) => (json.financialYears.includes(prev) ? prev : json.financialYears[0]));
      }
    } catch {
      // Offline PWA resilience
    } finally {
      setLoading(false);
    }
  }, [isLogin, router]);

  useEffect(() => {
    refresh();
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem("maruti-theme");
      if (savedTheme === "dark") {
        setDarkMode(true);
        document.documentElement.classList.add("dark");
      }
    }
  }, [refresh]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("maruti-theme", next ? "dark" : "light");
      }
      return next;
    });
  }, []);

  const signOut = useCallback(async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setProfile(null);
    router.push("/login");
    router.refresh();
  }, [router]);

  const mainCompanies = useMemo(
    () => companies.filter((c) => c.isMain).sort((a, b) => a.sortOrder - b.sortOrder),
    [companies]
  );

  const subCompaniesForSelected = useMemo(() => {
    if (selectedMainCompanyId === "all") return [];
    return companies
      .filter((c) => !c.isMain && c.parentCompanyId === selectedMainCompanyId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [companies, selectedMainCompanyId]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (e.financialYear !== selectedFY) return false;
      if (selectedMainCompanyId !== "all" && e.mainCompanyId !== selectedMainCompanyId) return false;
      if (selectedSubCompany !== "all" && e.subCompanyName !== selectedSubCompany) return false;
      if (
        q &&
        !`${e.partyName} ${e.itemOrProcess} ${e.refNo} ${e.subCompanyName} ${e.monthLabel}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, selectedFY, selectedMainCompanyId, selectedSubCompany, searchQuery]);

  const companyNameById = useCallback(
    (id: string) => companies.find((c) => c.id === id)?.name ?? id,
    [companies]
  );

  const isPreviewData = useMemo(
    () =>
      connections
        .filter((c) => c.financialYear === selectedFY)
        .every((c) => c.lastStatus === "not_connected"),
    [connections, selectedFY]
  );

  const inr = useCallback(
    (amt: number, compact = true) => (compact ? formatInrCompact(amt) : formatInrFull(amt)),
    []
  );

  const qty = useCallback((n: number, unit = "meters") => formatQtyIn(n, unit), []);

  return (
    <ErpContext.Provider
      value={{
        profile,
        companies,
        mainCompanies,
        subCompaniesForSelected,
        connections,
        entries,
        filteredEntries,
        syncLogs,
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
        loading,
        refresh,
        signOut,
        toast,
        inr,
        qty,
        companyNameById,
        isPreviewData,
      }}
    >
      {children}
      <div className="no-print fixed bottom-20 lg:bottom-5 right-4 z-[80] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg border transition-all ${
              t.tone === "error"
                ? "bg-rose-600 text-white border-rose-500"
                : t.tone === "info"
                ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-700"
                : "bg-teal-700 text-white border-teal-600"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-white/80" />
            {t.text}
          </div>
        ))}
      </div>
    </ErpContext.Provider>
  );
}

export function useErp() {
  const ctx = useContext(ErpContext);
  if (!ctx) throw new Error("useErp must be used inside ErpProvider");
  return ctx;
}
