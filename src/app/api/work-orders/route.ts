import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapWorkOrder } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("work_orders")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: (data ?? []).map(mapWorkOrder) });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload = {
    id: `wo-${Date.now()}`,
    order_no: body.orderNo?.trim() || `WO-2026-${Math.floor(1050 + Math.random() * 890)}`,
    sales_order_ref: body.salesOrderRef?.trim() || null,
    stage: body.stage || "weaving",
    product_name: body.productName?.trim() || "Untitled Fabric Order",
    spec_summary: body.specSummary?.trim() || "Standard Spec",
    yarn_count_or_style: body.yarnCountOrStyle?.trim() || null,
    shade_code: body.shadeCode?.trim() || null,
    gsm: body.gsm ? Number(body.gsm) : null,
    width_inches: body.widthInches ? Number(body.widthInches) : null,
    planned_qty: Number(body.plannedQty ?? 1000),
    completed_qty: Number(body.completedQty ?? 0),
    unit: body.unit || "meters",
    assigned_machine_code: body.assignedMachineCode || null,
    shift: body.shift || "A",
    priority: body.priority || "normal",
    status: body.status || "planned",
    due_date: body.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    supervisor: body.supervisor?.trim() || "Floor Lead",
  };
  const { data, error } = await supabase.from("work_orders").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapWorkOrder(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload: Record<string, unknown> = {};
  if (body.completedQty !== undefined) payload.completed_qty = Number(body.completedQty);
  if (body.status !== undefined) payload.status = body.status;
  if (body.priority !== undefined) payload.priority = body.priority;
  if (body.shift !== undefined) payload.shift = body.shift;

  const { data, error } = await supabase
    .from("work_orders")
    .update(payload)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapWorkOrder(data) });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("work_orders").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ ok: true });
}
