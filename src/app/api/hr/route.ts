import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapEmployee } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("employees").select("*").order("emp_code");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: (data ?? []).map(mapEmployee) });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("employees")
    .insert({
      id: `emp-${Date.now()}`,
      emp_code: body.empCode?.trim() || `TX-${Math.floor(140 + Math.random() * 800)}`,
      full_name: body.fullName?.trim() || "New Operator",
      department: body.department || "weaving",
      role_title: body.roleTitle?.trim() || "Machine Operator",
      shift: body.shift || "A",
      pay_type: body.payType || "piece_rate",
      base_rate_usd: Number(body.baseRateUsd ?? 0.16),
      piece_rate_unit: body.pieceRateUnit || "m",
      attendance_status: "present",
      output_units_mtd: Number(body.outputUnitsMtd ?? 0),
      efficiency_pct: Number(body.efficiencyPct ?? 85),
      overtime_hours: Number(body.overtimeHours ?? 0),
      deductions_usd: Number(body.deductionsUsd ?? 0),
      payroll_status: "draft",
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapEmployee(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload: Record<string, unknown> = {};
  if (body.attendanceStatus !== undefined) payload.attendance_status = body.attendanceStatus;
  if (body.payrollStatus !== undefined) payload.payroll_status = body.payrollStatus;
  if (body.outputUnitsMtd !== undefined) payload.output_units_mtd = Number(body.outputUnitsMtd);

  const { data, error } = await supabase
    .from("employees")
    .update(payload)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapEmployee(data) });
}
