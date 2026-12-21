import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapProfile } from "@/lib/supabase/mappers";
import type { MgCompany, MgSheetConnection, MgSummaryEntry, MgSyncLog } from "@/lib/maruti-types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapCompany = (r: any): MgCompany => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  parentCompanyId: r.parent_company_id,
  isMain: Boolean(r.is_main),
  sortOrder: Number(r.sort_order ?? 0),
  shortCode: r.short_code,
  accentColor: r.accent_color,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapConnection = (r: any): MgSheetConnection => ({
  id: r.id,
  mainCompanyId: r.main_company_id,
  financialYear: r.financial_year,
  sheetUrl: r.sheet_url ?? "",
  sheetId: r.sheet_id ?? "",
  tabSales: r.tab_sales ?? "Sales",
  tabPurchase: r.tab_purchase ?? "Purchase",
  tabJob: r.tab_job ?? "Job",
  tabProduction: r.tab_production ?? "Production",
  lastSyncedAt: r.last_synced_at,
  lastStatus: r.last_status,
  lastMessage: r.last_message,
  rowCounts: r.row_counts ?? { sales: 0, purchase: 0, job: 0, production: 0 },
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapEntry = (r: any): MgSummaryEntry => ({
  id: r.id,
  connectionId: r.connection_id,
  mainCompanyId: r.main_company_id,
  subCompanyName: r.sub_company_name,
  financialYear: r.financial_year,
  category: r.category,
  entryDate: r.entry_date,
  monthLabel: r.month_label,
  monthOrder: Number(r.month_order ?? 1),
  partyName: r.party_name ?? "",
  itemOrProcess: r.item_or_process ?? "",
  refNo: r.ref_no ?? "",
  quantity: Number(r.quantity ?? 0),
  unit: r.unit ?? "meters",
  amountInr: Number(r.amount_inr ?? 0),
  taxableAmountInr: Number(r.taxable_amount_inr ?? r.amount_inr ?? 0),
  paidAmountInr: Number(r.paid_amount_inr ?? 0),
  diffAmountInr: Number(r.diff_amount_inr ?? 0),
  lateDays: Number(r.late_days ?? 0),
  billType: r.bill_type ?? "",
  brokerName: r.broker_name ?? "",
  takaOrCartoon: Number(r.taka_or_cartoon ?? 0),
  sourceRow: Number(r.source_row ?? 0),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapLog = (r: any): MgSyncLog => ({
  id: r.id,
  connectionId: r.connection_id,
  mainCompanyId: r.main_company_id,
  financialYear: r.financial_year,
  status: r.status,
  rowsImported: Number(r.rows_imported ?? 0),
  message: r.message ?? "",
  syncedBy: r.synced_by,
  createdAt: r.created_at,
});

export async function GET() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [profileRes, companiesRes, connRes, entriesRes, logsRes] = await Promise.all([
    supabase.from("user_profiles").select("*").eq("id", user.id).single(),
    supabase.from("mg_companies").select("*").order("sort_order"),
    supabase
      .from("mg_sheet_connections")
      .select("*")
      .order("financial_year", { ascending: false }),
    supabase
      .from("mg_summary_entries")
      .select("*")
      .order("entry_date", { ascending: false })
      .limit(5000),
    supabase
      .from("mg_sync_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const connections = (connRes.data ?? []).map(mapConnection);
  const financialYears = Array.from(new Set(connections.map((c) => c.financialYear))).sort(
    (a, b) => b.localeCompare(a)
  );

  return NextResponse.json({
    profile: profileRes.data ? mapProfile(profileRes.data) : null,
    companies: (companiesRes.data ?? []).map(mapCompany),
    connections,
    entries: (entriesRes.data ?? []).map(mapEntry),
    syncLogs: (logsRes.data ?? []).map(mapLog),
    financialYears: financialYears.length > 0 ? financialYears : ["FY 2026-27"],
  });
}
