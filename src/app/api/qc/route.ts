import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapQc } from "@/lib/supabase/mappers";
import { calculateFourPoint } from "@/lib/units";

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("qc_inspections")
    .select("*")
    .order("inspection_date", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: (data ?? []).map(mapQc) });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  const rollLengthYards = Number(body.rollLengthYards ?? 100);
  const cuttableWidthInches = Number(body.cuttableWidthInches ?? 58);
  const pts1 = Number(body.pts1 ?? 0);
  const pts2 = Number(body.pts2 ?? 0);
  const pts3 = Number(body.pts3 ?? 0);
  const pts4 = Number(body.pts4 ?? 0);

  const calc = calculateFourPoint({
    rollLengthYards,
    cuttableWidthInches,
    pts1,
    pts2,
    pts3,
    pts4,
  });

  const { data, error } = await supabase
    .from("qc_inspections")
    .insert({
      id: `qc-${Date.now()}`,
      report_no: body.reportNo?.trim() || `QC-4P-${Math.floor(3110 + Math.random() * 800)}`,
      lot_no: body.lotNo?.trim() || "FF-5510-NVY",
      product_name: body.productName?.trim() || "Fabric Roll Inspection",
      stage: body.stage || "dispatch",
      inspector: body.inspector?.trim() || "Neha Kulkarni",
      roll_length_yards: rollLengthYards,
      cuttable_width_inches: cuttableWidthInches,
      pts_1: pts1,
      pts_2: pts2,
      pts_3: pts3,
      pts_4: pts4,
      total_points: calc.totalPoints,
      points_per_100_sq_yd: calc.pointsPer100SqYd,
      target_gsm: body.targetGsm ? Number(body.targetGsm) : null,
      actual_gsm: body.actualGsm ? Number(body.actualGsm) : null,
      shade_delta_e:
        body.shadeDeltaE !== "" && body.shadeDeltaE !== undefined ? Number(body.shadeDeltaE) : null,
      primary_defect: body.primaryDefect?.trim() || "Minor Slub",
      grade: calc.grade,
      inspection_date: new Date().toISOString().slice(0, 10),
      notes: body.notes?.trim() || "",
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapQc(data) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("qc_inspections").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ ok: true });
}
