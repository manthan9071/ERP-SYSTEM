import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapInvoice, mapPo, mapSupplier } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const [supRes, poRes, invRes] = await Promise.all([
    supabase.from("suppliers").select("*").order("code"),
    supabase.from("purchase_orders").select("*").order("expected_date", { ascending: false }),
    supabase.from("invoices").select("*").order("issue_date", { ascending: false }),
  ]);
  return NextResponse.json({
    suppliers: (supRes.data ?? []).map(mapSupplier),
    purchaseOrders: (poRes.data ?? []).map(mapPo),
    invoices: (invRes.data ?? []).map(mapInvoice),
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  if (body.entity === "supplier") {
    const { data, error } = await supabase
      .from("suppliers")
      .insert({
        id: `sup-${Date.now()}`,
        code: body.code?.trim() || `SUP-${Math.floor(10 + Math.random() * 890)}`,
        name: body.name?.trim() || "New Textile Supplier",
        category: body.category?.trim() || "Yarn & Fiber",
        country: body.country?.trim() || "India",
        contact_email: body.contactEmail?.trim() || "sales@supplier.example",
        lead_time_days: Number(body.leadTimeDays ?? 10),
        quality_rating: Number(body.qualityRating ?? 4.5),
        currency: body.currency || "USD",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
    return NextResponse.json({ data: mapSupplier(data) }, { status: 201 });
  }

  if (body.entity === "invoice") {
    const subtotalUsd = Number(body.subtotalUsd ?? 0);
    const taxRate = Number(body.taxRate ?? 0);
    const taxAmountUsd = Number(((subtotalUsd * taxRate) / 100).toFixed(2));
    const { data, error } = await supabase
      .from("invoices")
      .insert({
        id: `invx-${Date.now()}`,
        invoice_no:
          body.invoiceNo?.trim() ||
          `${body.invoiceType === "purchase" ? "BILL" : body.invoiceType === "job_work" ? "JW" : "INV"}-2026-${Math.floor(
            910 + Math.random() * 80
          )}`,
        party_name: body.partyName?.trim() || "Customer / Vendor",
        invoice_type: body.invoiceType || "sales",
        subtotal_usd: subtotalUsd,
        tax_template: body.taxTemplate || `Tax ${taxRate}%`,
        tax_rate: taxRate,
        tax_amount_usd: taxAmountUsd,
        total_usd: Number((subtotalUsd + taxAmountUsd).toFixed(2)),
        currency: body.currency || "USD",
        issue_date: new Date().toISOString().slice(0, 10),
        due_date: body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        status: "unpaid",
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
    return NextResponse.json({ data: mapInvoice(data) }, { status: 201 });
  }

  const { data, error } = await supabase
    .from("purchase_orders")
    .insert({
      id: `po-${Date.now()}`,
      po_no: body.poNo?.trim() || `PO-2026-${Math.floor(520 + Math.random() * 400)}`,
      supplier_name: body.supplierName?.trim() || "Apex Spinning Mills",
      material: body.material?.trim() || "Combed Cotton Yarn",
      quantity: Number(body.quantity ?? 1000),
      unit: body.unit || "kg",
      total_usd: Number(body.totalUsd ?? 3500),
      currency: body.currency || "USD",
      expected_date: body.expectedDate || new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
      status: "draft",
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapPo(data) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  if (body.entity === "invoice") {
    const { data, error } = await supabase
      .from("invoices")
      .update({ status: body.status })
      .eq("id", body.id)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
    return NextResponse.json({ data: mapInvoice(data) });
  }

  const { data, error } = await supabase
    .from("purchase_orders")
    .update({ status: body.status })
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  return NextResponse.json({ data: mapPo(data) });
}
