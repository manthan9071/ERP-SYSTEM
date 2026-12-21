import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { extractGoogleSheetId } from "@/lib/format-inr";
import { fetchGoogleSheetTabCsv, parseTabRows } from "@/lib/google-sheets";
import type { MgCategory } from "@/lib/maruti-types";

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let query = supabase.from("mg_sheet_connections").select("*");
  if (body.connectionId) {
    query = query.eq("id", body.connectionId);
  } else if (body.financialYear) {
    query = query.eq("financial_year", body.financialYear);
  } else {
    return NextResponse.json({ error: "Provide connectionId or financialYear" }, { status: 400 });
  }

  const { data: connections, error: connErr } = await query;
  if (connErr || !connections?.length) {
    return NextResponse.json({ error: "Connection not found" }, { status: 404 });
  }

  const { data: companies } = await supabase.from("mg_companies").select("id, name");
  const companyMap = new Map<string, string>((companies ?? []).map((c) => [c.id, c.name]));

  const results: Array<{
    connectionId: string;
    companyName: string;
    status: "synced" | "partial" | "error";
    rowsImported: number;
    message: string;
  }> = [];

  for (const conn of connections) {
    const companyName = companyMap.get(conn.main_company_id) || "Company";
    const sheetId = conn.sheet_id || extractGoogleSheetId(conn.sheet_url || "");

    if (!sheetId) {
      results.push({
        connectionId: conn.id,
        companyName,
        status: "error",
        rowsImported: 0,
        message: "No Google Sheet URL configured yet",
      });
      continue;
    }

    const tabs: Array<{ category: MgCategory; tabName: string }> = [
      { category: "sales", tabName: conn.tab_sales || "SELL_BILL" },
      { category: "purchase", tabName: conn.tab_purchase || "PURCHASE" },
      { category: "job", tabName: conn.tab_job || "JOB" },
      { category: "production", tabName: conn.tab_production || "MILLGIN_BILL" },
    ];

    const rowCounts: Record<MgCategory, number> = { sales: 0, purchase: 0, job: 0, production: 0 };
    const allNewEntries: Array<Record<string, unknown>> = [];
    const errors: string[] = [];

    for (const { category, tabName } of tabs) {
      const fetched = await fetchGoogleSheetTabCsv(sheetId, tabName);
      if (!fetched.ok) {
        errors.push(`${category.toUpperCase()}: ${fetched.error}`);
        continue;
      }
      const parsed = parseTabRows(fetched.csv, companyName, category);
      rowCounts[category] = parsed.length;
      parsed.forEach((p, idx) => {
        allNewEntries.push({
          id: `${conn.id}-${category}-${idx}-${Date.now()}`,
          connection_id: conn.id,
          main_company_id: conn.main_company_id,
          sub_company_name: p.subCompanyName,
          financial_year: conn.financial_year,
          category,
          entry_date: p.entryDate,
          month_label: p.monthLabel,
          month_order: p.monthOrder,
          party_name: p.partyName,
          item_or_process: p.itemOrProcess,
          ref_no: p.refNo,
          quantity: p.quantity,
          unit: p.unit,
          amount_inr: p.amountInr,
          taxable_amount_inr: p.taxableAmountInr,
          paid_amount_inr: p.paidAmountInr,
          diff_amount_inr: p.diffAmountInr,
          late_days: p.lateDays,
          bill_type: p.billType,
          broker_name: p.brokerName,
          taka_or_cartoon: p.takaOrCartoon,
          source_row: p.sourceRow,
        });
      });
    }

    const totalImported = allNewEntries.length;
    const status: "synced" | "partial" | "error" =
      errors.length === 0 ? "synced" : totalImported > 0 ? "partial" : "error";
    const message =
      errors.length === 0
        ? `Synced ${totalImported} rows (Sales: ${rowCounts.sales}, Purchase: ${rowCounts.purchase}, Job: ${rowCounts.job}, Prod: ${rowCounts.production})`
        : errors.join(" | ");

    // Replace existing entries for this connection only if at least one tab succeeded
    if (totalImported > 0 || errors.length === 0) {
      await supabase.from("mg_summary_entries").delete().eq("connection_id", conn.id);
      // Insert in safe chunks of 500
      for (let i = 0; i < allNewEntries.length; i += 500) {
        await supabase.from("mg_summary_entries").insert(allNewEntries.slice(i, i + 500));
      }
    }

    await supabase
      .from("mg_sheet_connections")
      .update({
        sheet_id: sheetId,
        last_synced_at: new Date().toISOString(),
        last_status: status,
        last_message: message,
        row_counts: rowCounts,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conn.id);

    await supabase.from("mg_sync_logs").insert({
      id: `log-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      connection_id: conn.id,
      main_company_id: conn.main_company_id,
      financial_year: conn.financial_year,
      status,
      rows_imported: totalImported,
      message,
      synced_by: user.email ?? "User",
    });

    results.push({
      connectionId: conn.id,
      companyName,
      status,
      rowsImported: totalImported,
      message,
    });
  }

  return NextResponse.json({ results });
}
