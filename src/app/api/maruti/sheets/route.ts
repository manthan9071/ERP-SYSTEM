import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { extractGoogleSheetId } from "@/lib/format-inr";

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  const sheetUrl = String(body.sheetUrl ?? "").trim();
  const sheetId = extractGoogleSheetId(sheetUrl);

  const { data, error } = await supabase
    .from("mg_sheet_connections")
    .update({
      sheet_url: sheetUrl,
      sheet_id: sheetId,
      tab_sales: String(body.tabSales ?? "Sales").trim() || "Sales",
      tab_purchase: String(body.tabPurchase ?? "Purchase").trim() || "Purchase",
      tab_job: String(body.tabJob ?? "Job").trim() || "Job",
      tab_production: String(body.tabProduction ?? "Production").trim() || "Production",
      updated_at: new Date().toISOString(),
    })
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  }

  return NextResponse.json({ data, sheetId });
}

export async function POST(request: Request) {
  const body = await request.json();
  const fy = String(body.financialYear ?? "").trim();
  if (!fy) {
    return NextResponse.json({ error: "Financial year is required (e.g. FY 2027-28)" }, { status: 400 });
  }

  const supabase = await createServerSupabase();
  const { data: mains, error: mainErr } = await supabase
    .from("mg_companies")
    .select("id, short_code")
    .eq("is_main", true);

  if (mainErr || !mains?.length) {
    return NextResponse.json({ error: "Could not load main companies" }, { status: 400 });
  }

  const suffix = fy.replace(/[^0-9]/g, "").slice(-4) || Date.now().toString().slice(-4);
  const rows = mains.map((co) => ({
    id: `conn-${co.short_code.toLowerCase()}-${suffix}`,
    main_company_id: co.id,
    financial_year: fy,
    sheet_url: "",
    sheet_id: "",
    tab_sales: "Sales",
    tab_purchase: "Purchase",
    tab_job: "Job",
    tab_production: "Production",
    last_status: "not_connected",
    last_message: `Paste your ${fy} Google Sheet URL and click Sync Now`,
    row_counts: { sales: 0, purchase: 0, job: 0, production: 0 },
  }));

  const { error } = await supabase
    .from("mg_sheet_connections")
    .upsert(rows, { onConflict: "main_company_id,financial_year" });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  }

  return NextResponse.json({ ok: true, financialYear: fy }, { status: 201 });
}
