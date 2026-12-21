import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapDispatch, mapJobChallan, mapSalesOrder } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const [soRes, chRes, dpRes] = await Promise.all([
    supabase.from("sales_orders").select("*").order("created_at", { ascending: false }),
    supabase.from("job_challans").select("*").order("created_at", { ascending: false }),
    supabase.from("dispatches").select("*").order("dispatch_date", { ascending: false }),
  ]);
  return NextResponse.json({
    salesOrders: (soRes.data ?? []).map(mapSalesOrder),
    jobChallans: (chRes.data ?? []).map(mapJobChallan),
    dispatches: (dpRes.data ?? []).map(mapDispatch),
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  if (body.entity === "challan") {
    const { data, error } = await supabase
      .from("job_challans")
      .insert({
        id: `ch-${Date.now()}`,
        challan_no:
          body.challanNo?.trim() ||
          `CH-${body.direction === "inward" ? "IN" : "OUT"}-${Math.floor(450 + Math.random() * 500)}`,
        direction: body.direction || "outward",
        party_name: body.partyName?.trim() || "Partner Processing Unit",
        process_type: body.processType?.trim() || "Dyeing / Finishing",
        lot_ref: body.lotRef?.trim() || "GR-9021-R14",
        quantity: Number(body.quantity ?? 1000),
        unit: body.unit || "meters",
        expected_return_date:
          body.expectedReturnDate || new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
        status: "issued",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data: mapJobChallan(data) }, { status: 201 });
  }

  if (body.entity === "dispatch") {
    const { data, error } = await supabase
      .from("dispatches")
      .insert({
        id: `dp-${Date.now()}`,
        packing_list_no: body.packingListNo?.trim() || `PL-2026-${Math.floor(710 + Math.random() * 250)}`,
        so_no: body.soNo?.trim() || "SO-8821",
        customer_name: body.customerName?.trim() || "Customer",
        rolls_count: Number(body.rollsCount ?? 20),
        net_weight_kg: Number(body.netWeightKg ?? 320),
        gross_weight_kg: Number(body.grossWeightKg ?? 338),
        total_meters: Number(body.totalMeters ?? 2000),
        carrier: body.carrier?.trim() || "DHL Global Freight",
        tracking_no: body.trackingNo?.trim() || "Pending BL",
        dispatch_date: body.dispatchDate || new Date().toISOString().slice(0, 10),
        status: "packing",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data: mapDispatch(data) }, { status: 201 });
  }

  const { data, error } = await supabase
    .from("sales_orders")
    .insert({
      id: `so-${Date.now()}`,
      so_no: body.soNo?.trim() || `SO-${Math.floor(8830 + Math.random() * 150)}`,
      customer_name: body.customerName?.trim() || "Global Apparel Buyer",
      customer_country: body.customerCountry?.trim() || "United States",
      product_summary: body.productSummary?.trim() || "Custom Woven Fabric",
      stage: body.stage || "spinning",
      quantity: Number(body.quantity ?? 5000),
      dispatched_qty: 0,
      unit: body.unit || "meters",
      unit_price_usd: Number(body.unitPriceUsd ?? 4.5),
      currency: body.currency || "USD",
      progress_pct: 10,
      delivery_date:
        body.deliveryDate || new Date(Date.now() + 18 * 86400000).toISOString().slice(0, 10),
      status: "confirmed",
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: mapSalesOrder(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  if (body.entity === "challan") {
    const { data, error } = await supabase
      .from("job_challans")
      .update({ status: body.status })
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data: mapJobChallan(data) });
  }

  if (body.entity === "dispatch") {
    const { data, error } = await supabase
      .from("dispatches")
      .update({ status: body.status })
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ data: mapDispatch(data) });
  }

  const payload: Record<string, unknown> = {};
  if (body.status !== undefined) payload.status = body.status;
  if (body.progressPct !== undefined) payload.progress_pct = Number(body.progressPct);
  const { data, error } = await supabase
    .from("sales_orders")
    .update(payload)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: mapSalesOrder(data) });
}
