"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, Layers, Users, Wallet, Package } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { useErp } from "./ErpContext";
import { Badge, Button, Card, PageHeader, StatCard } from "./ui";
import { FY_MONTHS } from "@/lib/format-inr";
import type { MgCategory } from "@/lib/maruti-types";

export function CategorySummaryView({
  category,
  title,
  description,
  partyLabel,
  accentColor,
}: {
  category: MgCategory;
  title: string;
  description: string;
  partyLabel: string;
  accentColor: string;
}) {
  const {
    filteredEntries,
    selectedFY,
    selectedMainCompanyId,
    selectedSubCompany,
    companyNameById,
    inr,
    qty,
  } = useErp();

  const rows = useMemo(
    () => filteredEntries.filter((e) => e.category === category),
    [filteredEntries, category]
  );

  const metrics = useMemo(() => {
    const totalAmt = rows.reduce((a, b) => a + b.amountInr, 0);
    const totalPaid = rows.reduce((a, b) => a + b.paidAmountInr, 0);
    const totalDiff = rows.reduce((a, b) => a + b.diffAmountInr, 0);
    const lateCount = rows.filter((r) => r.diffAmountInr > 0 && r.lateDays > 0).length;
    const totalQty = rows.reduce((a, b) => a + b.quantity, 0);
    const uniqueParties = new Set(rows.map((r) => r.partyName)).size;
    const primaryUnit = rows[0]?.unit || (category === "purchase" ? "kg" : "meters");
    return { totalAmt, totalPaid, totalDiff, lateCount, totalQty, uniqueParties, primaryUnit };
  }, [rows, category]);

  const monthlyData = useMemo(() => {
    return FY_MONTHS.map((m) => {
      const mRows = rows.filter((r) => r.monthLabel === m.label);
      const val =
        category === "production"
          ? mRows.reduce((a, b) => a + b.quantity, 0)
          : Number((mRows.reduce((a, b) => a + b.amountInr, 0) / 100000).toFixed(2));
      return { month: m.label, value: val };
    });
  }, [rows, category]);

  const topParties = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => {
      const key = r.partyName || "Unspecified";
      const val = category === "production" ? r.quantity : r.amountInr;
      map.set(key, (map.get(key) || 0) + val);
    });
    return Array.from(map.entries())
      .map(([name, val]) => ({
        name,
        display: category === "production" ? val : Number((val / 100000).toFixed(2)),
      }))
      .sort((a, b) => b.display - a.display)
      .slice(0, 6);
  }, [rows, category]);

  function exportCsv() {
    const header = ["Date", "Month", "Main Company", "Sub Company", "Ref No", partyLabel, "Item/Process", "Qty", "Unit", "Amount INR"];
    const lines = rows.map((r) =>
      [
        r.entryDate || "",
        r.monthLabel,
        companyNameById(r.mainCompanyId),
        r.subCompanyName,
        r.refNo,
        `"${r.partyName.replace(/"/g, '""')}"`,
        `"${r.itemOrProcess.replace(/"/g, '""')}"`,
        r.quantity,
        r.unit,
        r.amountInr,
      ].join(",")
    );
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `maruti-group-${category}-${selectedFY.replace(/\s+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const scopeLabel =
    selectedMainCompanyId === "all"
      ? "All Maruti Group"
      : selectedSubCompany !== "all"
      ? `${companyNameById(selectedMainCompanyId)} → ${selectedSubCompany}`
      : companyNameById(selectedMainCompanyId);

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={`${description} · ${scopeLabel} · ${selectedFY}`}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={exportCsv}>
              <Download className="h-4 w-4" />
              Export CSV
            </Button>
            <Link href="/sheets">
              <Button size="sm">
                <FileSpreadsheet className="h-4 w-4" />
                Sync Google Sheet
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Total Bill Value (INR)"
          value={inr(metrics.totalAmt)}
          trend={inr(metrics.totalAmt, false)}
          trendTone="good"
          subtext={`${rows.length} entries · ${qty(metrics.totalQty, metrics.primaryUnit)}`}
          icon={<Wallet className="h-4 w-4" />}
        />
        <StatCard
          label="Paid Amount (INR)"
          value={inr(metrics.totalPaid)}
          trend={
            metrics.totalAmt > 0
              ? `${Math.round((metrics.totalPaid / metrics.totalAmt) * 100)}% collected`
              : "0%"
          }
          trendTone="good"
          subtext="From PAID AMOUNT column"
          icon={<Package className="h-4 w-4" />}
        />
        <StatCard
          label="Pending / Diff Amount"
          value={inr(metrics.totalDiff)}
          trend={metrics.lateCount > 0 ? `${metrics.lateCount} late bill(s)` : "On time"}
          trendTone={metrics.lateCount > 0 ? "bad" : "neutral"}
          subtext="From DIFF AMOUNT column"
          icon={<Layers className="h-4 w-4" />}
        />
        <StatCard
          label={`Unique ${partyLabel}s`}
          value={String(metrics.uniqueParties)}
          trend={selectedFY}
          trendTone="neutral"
          subtext={scopeLabel}
          icon={<Users className="h-4 w-4" />}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold">
              Monthly Summary ({selectedFY})
            </h2>
            <Badge tone="teal">
              {category === "production" ? metrics.primaryUnit : "INR ₹ Lakhs"}
            </Badge>
          </div>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: number) =>
                    category === "production" ? qty(v, metrics.primaryUnit) : `₹${v.toFixed(2)} L`
                  }
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="value" fill={accentColor} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-base font-bold mb-1">Top {partyLabel}s</h2>
          <p className="text-xs text-slate-500 mb-4">
            Ranked by {category === "production" ? "quantity" : "value (₹ Lakhs)"}
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topParties} layout="vertical" margin={{ left: 0, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10, fill: "#64748B" }} />
                <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 10, fill: "#64748B" }} />
                <Tooltip
                  formatter={(v: number) =>
                    category === "production" ? qty(v, metrics.primaryUnit) : `₹${v.toFixed(2)} L`
                  }
                  contentStyle={{ borderRadius: 10, fontSize: 12 }}
                />
                <Bar dataKey="display" fill={accentColor} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Synced Summary Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Synced Sheet Records ({rows.length})</h2>
            <p className="text-xs text-slate-500">
              Data is managed in Google Sheets — update your spreadsheet and click Sync Sheets.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800">
              <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Date / Month</th>
                <th className="px-4 py-3">Company / Firm</th>
                <th className="px-4 py-3">Ref #</th>
                <th className="px-4 py-3">{partyLabel}</th>
                <th className="px-4 py-3">Item / Quality</th>
                <th className="px-4 py-3 text-right">Quantity</th>
                <th className="px-4 py-3 text-right">Total (INR)</th>
                <th className="px-4 py-3 text-right">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-mono-num text-xs font-semibold">{r.entryDate || r.monthLabel}</div>
                    <div className="text-[10px] text-slate-400">
                      {r.monthLabel}
                      {r.lateDays > 0 && r.diffAmountInr > 0 && (
                        <span className="ml-1 font-bold text-rose-500">· {r.lateDays}d late</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {r.subCompanyName}
                    </div>
                    {r.subCompanyName !== companyNameById(r.mainCompanyId) && (
                      <div className="text-[10px] text-teal-600">{companyNameById(r.mainCompanyId)}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    <div>{r.refNo}</div>
                    {r.billType && <div className="text-[10px] text-sky-600 font-bold">{r.billType}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <div>{r.partyName}</div>
                    {r.brokerName && <div className="text-[10px] font-normal text-slate-400">Broker: {r.brokerName}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                    {r.itemOrProcess}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs font-semibold whitespace-nowrap">
                    {qty(r.quantity, r.unit)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs font-bold text-slate-900 dark:text-white whitespace-nowrap">
                    {inr(r.amountInr, false)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-xs whitespace-nowrap">
                    {r.diffAmountInr > 0 ? (
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        {inr(r.diffAmountInr, false)}
                      </span>
                    ) : (
                      <span className="text-emerald-600 font-bold">PAID</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-500">
                    No {category} records match the current company/year filter. Connect your sheet on{" "}
                    <Link href="/sheets" className="font-bold text-teal-700 underline">
                      Google Sheets Sync
                    </Link>
                    .
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
