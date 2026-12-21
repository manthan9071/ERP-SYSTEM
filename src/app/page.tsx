"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowRightLeft,
  Building2,
  Factory,
  FileSpreadsheet,
  ShoppingCart,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Legend,
} from "recharts";
import { useErp } from "@/components/ErpContext";
import { Badge, Button, Card, PageHeader, StatCard } from "@/components/ui";
import { FY_MONTHS } from "@/lib/format-inr";

const MARUTI_FAB_SUBS = ["Maruti Fab", "Anjani Fab", "Anjani Tex", "Shyam Polycoat"];

export default function GroupSummaryPage() {
  const {
    mainCompanies,
    entries,
    filteredEntries,
    selectedFY,
    selectedMainCompanyId,
    setSelectedMainCompanyId,
    selectedSubCompany,
    setSelectedSubCompany,
    companyNameById,
    inr,
    qty,
    isPreviewData,
  } = useErp();

  const kpis = useMemo(() => {
    const sumAmt = (cat: string) =>
      filteredEntries.filter((e) => e.category === cat).reduce((a, b) => a + b.amountInr, 0);
    const sumQty = (cat: string) =>
      filteredEntries.filter((e) => e.category === cat).reduce((a, b) => a + b.quantity, 0);

    const sales = sumAmt("sales");
    const purchase = sumAmt("purchase");
    const job = sumAmt("job");
    const prodQty = sumQty("production");
    const salesQty = sumQty("sales");
    const grossSpread = sales - purchase - job;
    return { sales, purchase, job, prodQty, salesQty, grossSpread };
  }, [filteredEntries]);

  const companyComparison = useMemo(() => {
    return mainCompanies.map((co) => {
      const coRows = entries.filter(
        (e) => e.financialYear === selectedFY && e.mainCompanyId === co.id
      );
      const sales = coRows.filter((r) => r.category === "sales").reduce((a, b) => a + b.amountInr, 0);
      const purchase = coRows
        .filter((r) => r.category === "purchase")
        .reduce((a, b) => a + b.amountInr, 0);
      const job = coRows.filter((r) => r.category === "job").reduce((a, b) => a + b.amountInr, 0);
      const production = coRows
        .filter((r) => r.category === "production")
        .reduce((a, b) => a + b.quantity, 0);
      return {
        id: co.id,
        name: co.name,
        short: co.shortCode,
        color: co.accentColor,
        salesLakhs: Number((sales / 100000).toFixed(2)),
        purchaseLakhs: Number((purchase / 100000).toFixed(2)),
        jobLakhs: Number((job / 100000).toFixed(2)),
        sales,
        purchase,
        job,
        production,
      };
    });
  }, [mainCompanies, entries, selectedFY]);

  const marutiFabSubs = useMemo(() => {
    const mfRows = entries.filter(
      (e) => e.financialYear === selectedFY && e.mainCompanyId === "co-maruti-fab"
    );
    const totalSales = mfRows
      .filter((r) => r.category === "sales")
      .reduce((a, b) => a + b.amountInr, 0);

    return MARUTI_FAB_SUBS.map((name) => {
      const subRows = mfRows.filter((r) => r.subCompanyName === name);
      const sales = subRows.filter((r) => r.category === "sales").reduce((a, b) => a + b.amountInr, 0);
      const purchase = subRows
        .filter((r) => r.category === "purchase")
        .reduce((a, b) => a + b.amountInr, 0);
      const job = subRows.filter((r) => r.category === "job").reduce((a, b) => a + b.amountInr, 0);
      const production = subRows
        .filter((r) => r.category === "production")
        .reduce((a, b) => a + b.quantity, 0);
      const sharePct = totalSales > 0 ? Math.round((sales / totalSales) * 100) : 0;
      return { name, sales, purchase, job, production, sharePct };
    });
  }, [entries, selectedFY]);

  const monthlyTrend = useMemo(() => {
    return FY_MONTHS.map((m) => {
      const mRows = filteredEntries.filter((e) => e.monthLabel === m.label);
      return {
        month: m.label,
        sales: Number((mRows.filter((r) => r.category === "sales").reduce((a, b) => a + b.amountInr, 0) / 100000).toFixed(2)),
        purchase: Number((mRows.filter((r) => r.category === "purchase").reduce((a, b) => a + b.amountInr, 0) / 100000).toFixed(2)),
        job: Number((mRows.filter((r) => r.category === "job").reduce((a, b) => a + b.amountInr, 0) / 100000).toFixed(2)),
      };
    });
  }, [filteredEntries]);

  const activeScopeLabel =
    selectedMainCompanyId === "all"
      ? "Maruti Group (All 4 Companies)"
      : selectedSubCompany !== "all"
      ? `${companyNameById(selectedMainCompanyId)} → ${selectedSubCompany}`
      : companyNameById(selectedMainCompanyId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive Group Summary"
        description={`${activeScopeLabel} · ${selectedFY} · Read-only totals synced from year-wise Google Sheets`}
        actions={
          <Link href="/sheets">
            <Button size="sm">
              <FileSpreadsheet className="h-4 w-4" />
              Connect / Sync Sheets
            </Button>
          </Link>
        }
      />

      {isPreviewData && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>Showing sample {selectedFY} summary preview.</strong> Paste your company-wise
            Google Sheet links in <strong>Google Sheets Sync</strong> and click{" "}
            <strong>Sync Now</strong> to load live Maruti Group numbers automatically.
          </div>
          <Link href="/sheets" className="shrink-0">
            <Button size="sm" variant="secondary">
              Connect Google Sheets <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      )}

      {/* Headline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link href="/sales">
          <StatCard
            label={`Total Sales (${selectedFY})`}
            value={inr(kpis.sales)}
            trend={inr(kpis.sales, false)}
            trendTone="good"
            subtext={`${qty(kpis.salesQty)} dispatched`}
            icon={<TrendingUp className="h-4 w-4" />}
          />
        </Link>
        <Link href="/purchase">
          <StatCard
            label={`Total Purchase (${selectedFY})`}
            value={inr(kpis.purchase)}
            trend={inr(kpis.purchase, false)}
            trendTone="warn"
            subtext="Raw material & yarn"
            icon={<ShoppingCart className="h-4 w-4" />}
          />
        </Link>
        <Link href="/job">
          <StatCard
            label={`Job Work (${selectedFY})`}
            value={inr(kpis.job)}
            trend={kpis.grossSpread >= 0 ? `Spread ${inr(kpis.grossSpread)}` : `Spread ${inr(kpis.grossSpread)}`}
            trendTone={kpis.grossSpread >= 0 ? "good" : "bad"}
            subtext="Dyeing, print & processing"
            icon={<ArrowRightLeft className="h-4 w-4" />}
          />
        </Link>
        <Link href="/production">
          <StatCard
            label={`Production Output (${selectedFY})`}
            value={qty(kpis.prodQty)}
            trend={`${filteredEntries.filter((e) => e.category === "production").length} entries`}
            trendTone="neutral"
            subtext="Synced from Production tab"
            icon={<Factory className="h-4 w-4" />}
          />
        </Link>
      </div>

      {/* Main Company Comparison + Maruti Fab 4 Sub-Companies */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Card className="xl:col-span-2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                4 Main Companies Comparison ({selectedFY})
              </h2>
              <p className="text-xs text-slate-500">
                Sales vs Purchase vs Job Work in ₹ Lakhs (all synced sheets)
              </p>
            </div>
            <Badge tone="teal">INR ₹ Lakhs</Badge>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={companyComparison} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v: number) => `₹${v.toFixed(2)} L`}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="salesLakhs" name="Sales (₹L)" fill="#0F766E" radius={[6, 6, 0, 0]} />
                <Bar dataKey="purchaseLakhs" name="Purchase (₹L)" fill="#D97706" radius={[6, 6, 0, 0]} />
                <Bar dataKey="jobLakhs" name="Job Work (₹L)" fill="#0369A1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Maruti Fab — 4 Sub-Companies Card */}
        <Card className="p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-teal-600" />
                  Maruti Fab Sub-Companies
                </h2>
                <p className="text-xs text-slate-500">4 sub-firms inside Maruti Fab sheet</p>
              </div>
              <Badge tone="sky">4 Firms</Badge>
            </div>
            <div className="space-y-3 mt-3">
              {marutiFabSubs.map((sub) => {
                const isSelected =
                  selectedMainCompanyId === "co-maruti-fab" && selectedSubCompany === sub.name;
                return (
                  <button
                    key={sub.name}
                    onClick={() => {
                      setSelectedMainCompanyId("co-maruti-fab");
                      setSelectedSubCompany(sub.name);
                    }}
                    className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                      isSelected
                        ? "border-teal-600 bg-teal-50/70 dark:bg-teal-950/30"
                        : "border-slate-200 dark:border-slate-800 hover:border-teal-500/50"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 dark:text-white">{sub.name}</span>
                      <span className="font-mono-num font-bold text-teal-700 dark:text-teal-400">
                        {inr(sub.sales)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{ width: `${sub.sharePct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span>Purch: {inr(sub.purchase)} · Job: {inr(sub.job)}</span>
                      <span className="font-mono-num">{qty(sub.production)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Card>
      </div>

      {/* Indian FY Monthly Trend (Apr - Mar) */}
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Monthly Financial Trend — {selectedFY} (Nov → Oct)
            </h2>
            <p className="text-xs text-slate-500">
              {activeScopeLabel} · Values in ₹ Lakhs
            </p>
          </div>
        </div>
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthlyTrend} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0F766E" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0F766E" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="purchGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#D97706" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#D97706" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
              <Tooltip
                formatter={(v: number) => `₹${v.toFixed(2)} L`}
                contentStyle={{ borderRadius: 12, fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="sales" name="Sales (₹L)" stroke="#0F766E" strokeWidth={2.5} fill="url(#salesGrad)" />
              <Area type="monotone" dataKey="purchase" name="Purchase (₹L)" stroke="#D97706" strokeWidth={2} fill="url(#purchGrad)" />
              <Area type="monotone" dataKey="job" name="Job Work (₹L)" stroke="#0369A1" strokeWidth={2} fillOpacity={0} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* 4 Main Company Quick Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {companyComparison.map((co) => (
          <button
            key={co.id}
            onClick={() => setSelectedMainCompanyId(co.id)}
            className="text-left group cursor-pointer"
          >
            <Card
              className={`p-4 h-full transition-all relative overflow-hidden ${
                selectedMainCompanyId === co.id
                  ? "border-teal-600 ring-2 ring-teal-600/20"
                  : "hover:border-teal-500/60"
              }`}
            >
              <div className="absolute top-0 left-0 right-0 h-1" style={{ backgroundColor: co.color }} />
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[11px] font-bold text-slate-400">{co.short}</span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-all" />
              </div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-1">{co.name}</div>
              <div className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Sales</span>
                  <span className="font-mono-num font-bold text-teal-700 dark:text-teal-400">{inr(co.sales)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Purchase</span>
                  <span className="font-mono-num font-semibold">{inr(co.purchase)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Job Work</span>
                  <span className="font-mono-num font-semibold">{inr(co.job)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Production</span>
                  <span className="font-mono-num font-bold">{qty(co.production)}</span>
                </div>
              </div>
            </Card>
          </button>
        ))}
      </div>
    </div>
  );
}
