import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { mapInventory, mapStockTx } from "@/lib/supabase/mappers";

export async function GET() {
  const supabase = await createServerSupabase();
  const [invRes, txRes] = await Promise.all([
    supabase.from("inventory_items").select("*").order("received_date", { ascending: false }),
    supabase.from("stock_transactions").select("*").order("created_at", { ascending: false }),
  ]);
  if (invRes.error) return NextResponse.json({ error: invRes.error.message }, { status: 400 });
  return NextResponse.json({
    data: (invRes.data ?? []).map(mapInventory),
    transactions: (txRes.data ?? []).map(mapStockTx),
  });
}

export async function POST(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();

  if (body.action === "transaction") {
    const { data: item, error: fetchErr } = await supabase
      .from("inventory_items")
      .select("*")
      .eq("id", body.inventoryItemId)
      .single();
    if (fetchErr || !item) return NextResponse.json({ error: "Lot not found" }, { status: 404 });

    const qty = Number(body.quantity ?? 0);
    let nextQty = Number(item.quantity);
    if (body.txType === "in") nextQty = Number((nextQty + qty).toFixed(2));
    else if (body.txType === "out") nextQty = Math.max(0, Number((nextQty - qty).toFixed(2)));
    else if (body.txType === "adjust") nextQty = Math.max(0, qty);

    const { data: updated, error: updErr } = await supabase
      .from("inventory_items")
      .update({ quantity: nextQty, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .select("*")
      .single();
    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });

    const { data: tx } = await supabase
      .from("stock_transactions")
      .insert({
        id: `tx-${Date.now()}`,
        inventory_item_id: item.id,
        lot_no: item.lot_no,
        tx_type: body.txType,
        quantity: qty,
        unit: item.unit,
        reference: body.reference || "MANUAL-ADJ",
        note: body.note || "",
      })
      .select("*")
      .single();

    return NextResponse.json(
      { data: mapInventory(updated), transaction: tx ? mapStockTx(tx) : null },
      { status: 201 }
    );
  }

  const newLotId = `inv-${Date.now()}`;
  const qty = Number(body.quantity ?? 0);
  const { data: newLot, error } = await supabase
    .from("inventory_items")
    .insert({
      id: newLotId,
      lot_no: body.lotNo?.trim() || `LOT-${Date.now().toString().slice(-5)}`,
      sku: body.sku?.trim() || "TEX-GEN-01",
      name: body.name?.trim() || "New Textile Lot",
      category: body.category || "grey_fabric",
      shade_lot: body.shadeLot?.trim() || null,
      supplier_name: body.supplierName?.trim() || "Internal",
      warehouse_bin: body.warehouseBin?.trim() || "WH-A / R01",
      quantity: qty,
      unit: body.unit || "meters",
      weight_kg: body.weightKg ? Number(body.weightKg) : null,
      gsm: body.gsm ? Number(body.gsm) : null,
      width_inches: body.widthInches ? Number(body.widthInches) : null,
      reorder_level: Number(body.reorderLevel ?? 100),
      unit_cost_usd: Number(body.unitCostUsd ?? 2.5),
      status: body.status || "available",
      received_date: body.receivedDate || new Date().toISOString().slice(0, 10),
    })
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await supabase.from("stock_transactions").insert({
    id: `tx-${Date.now()}`,
    inventory_item_id: newLotId,
    lot_no: newLot.lot_no,
    tx_type: "in",
    quantity: qty,
    unit: newLot.unit,
    reference: "INITIAL-GRN",
    note: "Opening lot receipt",
  });

  return NextResponse.json({ data: mapInventory(newLot) }, { status: 201 });
}

export async function PATCH(request: Request) {
  const body = await request.json();
  const supabase = await createServerSupabase();
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) payload.status = body.status;
  if (body.quantity !== undefined) payload.quantity = Number(body.quantity);
  if (body.warehouseBin !== undefined) payload.warehouse_bin = body.warehouseBin;

  const { data, error } = await supabase
    .from("inventory_items")
    .update(payload)
    .eq("id", body.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: mapInventory(data) });
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const supabase = await createServerSupabase();
  const { error } = await supabase.from("inventory_items").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ ok: true });
}
