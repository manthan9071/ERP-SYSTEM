import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import {
  mapDispatch,
  mapEmployee,
  mapInventory,
  mapInvoice,
  mapJobChallan,
  mapMachine,
  mapPo,
  mapProfile,
  mapQc,
  mapSalesOrder,
  mapSettings,
  mapStockTx,
  mapSupplier,
  mapThroughput,
  mapWorkOrder,
} from "@/lib/supabase/mappers";
import { INITIAL_SEED_DATA } from "@/lib/seed";

export async function GET() {
  const { url } = getSupabaseConfig();
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [
    profileRes,
    settingsRes,
    machinesRes,
    workOrdersRes,
    inventoryRes,
    stockTxRes,
    salesRes,
    challansRes,
    dispatchesRes,
    qcRes,
    suppliersRes,
    posRes,
    invoicesRes,
    employeesRes,
    throughputRes,
  ] = await Promise.all([
    supabase.from("user_profiles").select("*").eq("id", user.id).single(),
    supabase.from("erp_settings").select("*").eq("id", "default").single(),
    supabase.from("machines").select("*").order("code"),
    supabase.from("work_orders").select("*").order("created_at", { ascending: false }),
    supabase.from("inventory_items").select("*").order("received_date", { ascending: false }),
    supabase.from("stock_transactions").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("sales_orders").select("*").order("created_at", { ascending: false }),
    supabase.from("job_challans").select("*").order("created_at", { ascending: false }),
    supabase.from("dispatches").select("*").order("dispatch_date", { ascending: false }),
    supabase.from("qc_inspections").select("*").order("inspection_date", { ascending: false }),
    supabase.from("suppliers").select("*").order("code"),
    supabase.from("purchase_orders").select("*").order("expected_date", { ascending: false }),
    supabase.from("invoices").select("*").order("issue_date", { ascending: false }),
    supabase.from("employees").select("*").order("emp_code"),
    supabase.from("daily_throughput").select("*").order("sort_order"),
  ]);

  const data = {
    settings: settingsRes.data ? mapSettings(settingsRes.data) : INITIAL_SEED_DATA.settings,
    machines: (machinesRes.data ?? []).map(mapMachine),
    workOrders: (workOrdersRes.data ?? []).map(mapWorkOrder),
    inventory: (inventoryRes.data ?? []).map(mapInventory),
    stockTransactions: (stockTxRes.data ?? []).map(mapStockTx),
    salesOrders: (salesRes.data ?? []).map(mapSalesOrder),
    jobChallans: (challansRes.data ?? []).map(mapJobChallan),
    dispatches: (dispatchesRes.data ?? []).map(mapDispatch),
    qcInspections: (qcRes.data ?? []).map(mapQc),
    suppliers: (suppliersRes.data ?? []).map(mapSupplier),
    purchaseOrders: (posRes.data ?? []).map(mapPo),
    invoices: (invoicesRes.data ?? []).map(mapInvoice),
    employees: (employeesRes.data ?? []).map(mapEmployee),
    dailyThroughput: (throughputRes.data ?? []).map(mapThroughput),
  };

  return NextResponse.json({
    data,
    profile: profileRes.data ? mapProfile(profileRes.data) : null,
    storage: { mode: "supabase", supabaseUrl: url },
  });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.companyName !== undefined) updatePayload.company_name = body.companyName;
  if (body.plantLocation !== undefined) updatePayload.plant_location = body.plantLocation;
  if (body.defaultCurrency !== undefined) updatePayload.default_currency = body.defaultCurrency;
  if (body.defaultLengthUnit !== undefined) updatePayload.default_length_unit = body.defaultLengthUnit;
  if (body.defaultWeightUnit !== undefined) updatePayload.default_weight_unit = body.defaultWeightUnit;
  if (body.exchangeRates !== undefined) updatePayload.exchange_rates = body.exchangeRates;
  if (body.taxTemplates !== undefined) updatePayload.tax_templates = body.taxTemplates;

  const { data, error } = await supabase
    .from("erp_settings")
    .update(updatePayload)
    .eq("id", "default")
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: error.code === "42501" ? "Admin role required to update organization settings" : error.message },
      { status: error.code === "42501" ? 403 : 400 }
    );
  }

  return NextResponse.json({ data: mapSettings(data), storage: { mode: "supabase" } });
}
