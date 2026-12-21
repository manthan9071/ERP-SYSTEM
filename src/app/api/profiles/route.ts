import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapProfile } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("user_profiles")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ data: (data ?? []).map(mapProfile) });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  const { data, error } = await supabase
    .from("user_profiles")
    .update({
      role: body.role,
      department: body.department,
      shift: body.shift,
      updated_at: new Date().toISOString(),
    })
    .eq("id", body.id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: "Only Admins can update team roles" },
      { status: 403 }
    );
  }
  return NextResponse.json({ data: mapProfile(data) });
}
