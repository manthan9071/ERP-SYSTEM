"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  AlertCircle,
  Clock,
} from "lucide-react";
import { useErp } from "@/components/ErpContext";
import { Badge, Button, Card, Input, Label, Modal, PageHeader, Tabs } from "@/components/ui";
import type { MgSheetConnection } from "@/lib/maruti-types";

const SAMPLE_TEMPLATES: Record<string, { filename: string; content: string }> = {
  Sales: {
    filename: "sample-Sales-tab.csv",
    content: [
      "Date,Sub Company,Bill No,Party Name,Item,Qty,Unit,Amount",
      "2026-04-18,Maruti Fab,MF/26-27/014,Shree Ganesh Textiles,Polyester Grey 60,42000,meters,3864000",
      "2026-05-12,Anjani Fab,AF/26-27/029,Vardhman Traders,Cotton Twill Dyed,28500,meters,3135000",
      "2026-06-22,Anjani Tex,AT/26-27/041,Kaveri Apparels,Rayon Slub Print,31000,meters,2945000",
      "2026-07-15,Shyam Polycoat,SP/26-27/018,Metro Furnishings,PU Coated Fabric,19200,meters,2688000",
    ].join("\n"),
  },
  Purchase: {
    filename: "sample-Purchase-tab.csv",
    content: [
      "Date,Sub Company,PO No,Supplier Name,Material,Qty,Unit,Amount",
      "2026-04-08,Maruti Fab,PO-MF-101,Apex Spinning Mills,40s Cotton Yarn,14500,kg,3190000",
      "2026-06-11,Anjani Fab,PO-AF-204,Reliance Filament,150D Polyester Yarn,18200,kg,2457000",
    ].join("\n"),
  },
  Job: {
    filename: "sample-Job-tab.csv",
    content: [
      "Date,Sub Company,Challan No,Job Worker,Process,Qty,Unit,Amount",
      "2026-05-06,Maruti Fab,JW-MF-01,Om Sai Dyeing House,Jet Dyeing & Finish,38000,meters,760000",
      "2026-07-22,Anjani Tex,JW-AT-14,Prism Digital Printers,Digital Reactive Print,26000,meters,910000",
    ].join("\n"),
  },
  Production: {
    filename: "sample-Production-tab.csv",
    content: [
      "Date,Sub Company,Batch,Shed,Quality,Qty,Unit,Amount",
      "2026-04-30,Maruti Fab,PRD-MF-04,Weaving Shed A,Grey Polyester 60,48500,meters,0",
      "2026-06-30,Shyam Polycoat,PRD-SP-06,Coating Line 01,PU Coated Fabric,24600,meters,0",
    ].join("\n"),
  },
};

function downloadTemplate(tab: string) {
  const tpl = SAMPLE_TEMPLATES[tab];
  if (!tpl) return;
  const blob = new Blob([tpl.content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = tpl.filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function SheetsSyncPage() {
  const {
    mainCompanies,
    connections,
    syncLogs,
    financialYears,
    selectedFY,
    setSelectedFY,
    companyNameById,
    refresh,
    toast,
  } = useErp();

  const [drafts, setDrafts] = useState<
    Record<
      string,
      { sheetUrl: string; tabSales: string; tabPurchase: string; tabJob: string; tabProduction: string }
    >
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [addFyModal, setAddFyModal] = useState(false);
  const [newFy, setNewFy] = useState("FY 2027-28");

  useEffect(() => {
    const next: typeof drafts = {};
    connections.forEach((c) => {
      next[c.id] = {
        sheetUrl: c.sheetUrl,
        tabSales: c.tabSales,
        tabPurchase: c.tabPurchase,
        tabJob: c.tabJob,
        tabProduction: c.tabProduction,
      };
    });
    setDrafts(next);
  }, [connections]);

  const fyConnections = connections.filter((c) => c.financialYear === selectedFY);

  async function saveConnection(conn: MgSheetConnection) {
    const draft = drafts[conn.id];
    if (!draft) return;
    setSavingId(conn.id);
    const res = await fetch("/api/maruti/sheets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: conn.id, ...draft }),
    });
    setSavingId(null);
    if (res.ok) {
      await refresh();
      toast(`Saved Google Sheet link for ${companyNameById(conn.mainCompanyId)} (${conn.financialYear})`);
    } else {
      const j = await res.json().catch(() => ({}));
      toast(j.error || "Could not save sheet link", "error");
    }
  }

  async function syncConnection(conn: MgSheetConnection) {
    // Save latest draft first so user can paste & click Sync directly
    const draft = drafts[conn.id];
    if (draft) {
      await fetch("/api/maruti/sheets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: conn.id, ...draft }),
      });
    }
    setSyncingId(conn.id);
    const res = await fetch("/api/maruti/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ connectionId: conn.id }),
    });
    setSyncingId(null);
    const json = await res.json().catch(() => ({}));
    await refresh();
    const r = json.results?.[0];
    if (r?.status === "synced") {
      toast(`${r.companyName}: ${r.message}`, "success");
    } else if (r?.status === "partial") {
      toast(`${r.companyName}: Partial sync — check tab warnings`, "info");
    } else {
      toast(r?.message || "Sync failed — check sheet sharing & tab names", "error");
    }
  }

  async function syncAllForYear() {
    setSyncingAll(true);
    const res = await fetch("/api/maruti/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ financialYear: selectedFY }),
    });
    setSyncingAll(false);
    const json = await res.json().catch(() => ({}));
    await refresh();
    const okCount = (json.results ?? []).filter((r: { status: string }) => r.status === "synced").length;
    toast(`Synced ${okCount} / ${fyConnections.length} company sheets for ${selectedFY}`, okCount > 0 ? "success" : "info");
  }

  async function addFinancialYear(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/maruti/sheets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ financialYear: newFy }),
    });
    if (res.ok) {
      await refresh();
      setSelectedFY(newFy.trim());
      setAddFyModal(false);
      toast(`Added ${newFy} slots for all 4 Maruti Group companies`);
    } else {
      toast("Could not add financial year", "error");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Google Sheets Sync Hub"
        description="Connect 1 Google Sheet per Main Company for each Financial Year (tabs: Sales, Purchase, Job, Production)."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setAddFyModal(true)}>
              <Plus className="h-4 w-4" />
              Add Year
            </Button>
            <Button size="sm" onClick={syncAllForYear} disabled={syncingAll}>
              <RefreshCw className={`h-4 w-4 ${syncingAll ? "animate-spin" : ""}`} />
              {syncingAll ? "Syncing..." : `Sync All (${selectedFY})`}
            </Button>
          </>
        }
      />

      <Tabs
        active={selectedFY}
        onChange={setSelectedFY}
        tabs={financialYears.map((fy) => ({
          id: fy,
          label: fy,
          count: connections.filter((c) => c.financialYear === fy && c.lastStatus === "synced").length,
        }))}
      />

      {/* Setup Guide Banner */}
      <Card className="p-4 sm:p-5 bg-teal-50/60 dark:bg-teal-950/20 border-teal-200/80 dark:border-teal-900">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-teal-900 dark:text-teal-200 flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4" />
              How to connect a Google Sheet (no coding needed)
            </div>
            <p className="text-xs text-teal-800/90 dark:text-teal-300/90 leading-relaxed">
              1. Open your year-wise Google Sheet → Click <strong>Share → Anyone with the link (Viewer)</strong>.{" "}
              2. Make sure it has tabs named <strong>Sales, Purchase, Job, Production</strong> (or customize the tab names below).{" "}
              3. Paste the URL below and click <strong>Sync Now</strong>. For <strong>Maruti Fab</strong>, include a{" "}
              <strong>Sub Company</strong> column (<code>Maruti Fab</code>, <code>Anjani Fab</code>, <code>Anjani Tex</code>,{" "}
              <code>Shyam Polycoat</code>).
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 shrink-0">
            {["Sales", "Purchase", "Job", "Production"].map((tab) => (
              <Button key={tab} variant="secondary" size="sm" onClick={() => downloadTemplate(tab)}>
                <Download className="h-3.5 w-3.5" />
                {tab} CSV
              </Button>
            ))}
          </div>
        </div>
      </Card>

      {/* 4 Main Company Sheet Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {mainCompanies.map((co) => {
          const conn = fyConnections.find((c) => c.mainCompanyId === co.id);
          if (!conn) return null;
          const draft = drafts[conn.id] ?? {
            sheetUrl: conn.sheetUrl,
            tabSales: conn.tabSales,
            tabPurchase: conn.tabPurchase,
            tabJob: conn.tabJob,
            tabProduction: conn.tabProduction,
          };
          const isSaving = savingId === conn.id;
          const isSyncing = syncingId === conn.id;

          return (
            <Card key={conn.id} className="p-5 space-y-4 relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: co.accentColor }} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{co.name}</h3>
                    {co.id === "co-maruti-fab" && <Badge tone="sky">4 Sub-Companies</Badge>}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {selectedFY} ·{" "}
                    {co.id === "co-maruti-fab"
                      ? "Maruti Fab, Anjani Fab, Anjani Tex, Shyam Polycoat"
                      : "Standalone Main Company Sheet"}
                  </div>
                </div>

                <Badge
                  tone={
                    conn.lastStatus === "synced"
                      ? "emerald"
                      : conn.lastStatus === "partial"
                      ? "amber"
                      : conn.lastStatus === "error"
                      ? "rose"
                      : "slate"
                  }
                >
                  {conn.lastStatus === "synced" && <CheckCircle2 className="h-3 w-3" />}
                  {conn.lastStatus === "error" && <AlertCircle className="h-3 w-3" />}
                  {conn.lastStatus === "not_connected" && <Clock className="h-3 w-3" />}
                  {conn.lastStatus.replace("_", " ")}
                </Badge>
              </div>

              <div>
                <Label>Google Sheet URL or Spreadsheet ID</Label>
                <div className="flex gap-2">
                  <Input
                    placeholder="https://docs.google.com/spreadsheets/d/1ABC.../edit"
                    value={draft.sheetUrl}
                    onChange={(e) =>
                      setDrafts({ ...drafts, [conn.id]: { ...draft, sheetUrl: e.target.value } })
                    }
                  />
                  {draft.sheetUrl && (
                    <a
                      href={draft.sheetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Open in Google Sheets"
                    >
                      <ExternalLink className="h-4 w-4 text-slate-500" />
                    </a>
                  )}
                </div>
              </div>

              {/* Tab Names */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    ["tabSales", "Sales Tab"],
                    ["tabPurchase", "Purchase Tab"],
                    ["tabJob", "Job Tab"],
                    ["tabProduction", "Production Tab"],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <Label>{label}</Label>
                    <Input
                      className="py-1.5 text-xs font-mono-num"
                      value={draft[field]}
                      onChange={(e) =>
                        setDrafts({ ...drafts, [conn.id]: { ...draft, [field]: e.target.value } })
                      }
                    />
                  </div>
                ))}
              </div>

              {/* Status & Row Counts */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap gap-2 font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                  <span>Sales: {conn.rowCounts?.sales ?? 0}</span>
                  <span>• Purch: {conn.rowCounts?.purchase ?? 0}</span>
                  <span>• Job: {conn.rowCounts?.job ?? 0}</span>
                  <span>• Prod: {conn.rowCounts?.production ?? 0}</span>
                </div>
                <span className="text-slate-400">
                  {conn.lastSyncedAt
                    ? `Synced ${new Date(conn.lastSyncedAt).toLocaleString("en-IN")}`
                    : "Not synced yet"}
                </span>
              </div>

              {conn.lastMessage && (
                <div
                  className={`text-[11px] leading-snug ${
                    conn.lastStatus === "error"
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-500"
                  }`}
                >
                  {conn.lastMessage}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isSaving}
                  onClick={() => saveConnection(conn)}
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSaving ? "Saving..." : "Save Link"}
                </Button>
                <Button size="sm" disabled={isSyncing} onClick={() => syncConnection(conn)}>
                  <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                  {isSyncing ? "Syncing..." : "Sync Now"}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Sync History Log */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-bold">Recent Sync History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Year</th>
                <th className="px-4 py-3">Rows</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {syncLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString("en-IN")}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-semibold">
                    {companyNameById(log.mainCompanyId)}
                  </td>
                  <td className="px-4 py-2.5 font-mono-num text-xs">{log.financialYear}</td>
                  <td className="px-4 py-2.5 font-mono-num text-xs font-bold">{log.rowsImported}</td>
                  <td className="px-4 py-2.5">
                    <Badge
                      tone={
                        log.status === "synced"
                          ? "emerald"
                          : log.status === "partial"
                          ? "amber"
                          : "rose"
                      }
                    >
                      {log.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 max-w-md truncate">
                    {log.message}
                  </td>
                </tr>
              ))}
              {syncLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-400">
                    No Google Sheet sync runs logged yet. Paste a sheet link above and click Sync Now.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add Financial Year Modal */}
      <Modal
        open={addFyModal}
        onClose={() => setAddFyModal(false)}
        title="Add Financial Year"
        subtitle="Creates sheet connection slots for all 4 Maruti Group main companies"
        maxWidth="max-w-sm"
      >
        <form onSubmit={addFinancialYear} className="space-y-4">
          <div>
            <Label>Financial Year Label</Label>
            <Input
              required
              placeholder="FY 2027-28"
              value={newFy}
              onChange={(e) => setNewFy(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddFyModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Add Year</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
