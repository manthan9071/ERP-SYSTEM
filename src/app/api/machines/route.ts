import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapMachine } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("machines").select("*").order("code");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: (data ?? []).map(mapMachine) });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload = {
    id: `m-${Date.now()}`,
    code: body.code?.trim() || `MC-${Date.now().toString().slice(-3)}`,
    name: body.name?.trim() || "New Production Machine",
    stage: body.stage || "weaving",
    machine_type: body.machineType || "Air-Jet Loom",
    status: body.status || "idle",
    shift: body.shift || "A",
    operator_name: body.operatorName?.trim() || "Unassigned",
    rpm_or_speed: Number(body.rpmOrSpeed ?? 0),
    target_output_meters: Number(body.targetOutputMeters ?? 1000),
    actual_output_meters: Number(body.actualOutputMeters ?? 0),
    efficiency: Number(body.efficiency ?? 0),
    downtime_reason: body.downtimeReason ?? null,
  };
  const { data, error } = await supabase.from("machines").insert(payload).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapMachine(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload: Record<string, unknown> = { last_updated: new Date().toISOString() };
  if (body.status !== undefined) payload.status = body.status;
  if (body.rpmOrSpeed !== undefined) payload.rpm_or_speed = Number(body.rpmOrSpeed);
  if (body.downtimeReason !== undefined) payload.downtime_reason = body.downtimeReason;
  if (body.status === "running") payload.downtime_reason = null;
  if (body.status === "idle") payload.efficiency = 0;

  const { data, error } = await supabase
    .from("machines")
    .update(payload)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapMachine(data) });
}
