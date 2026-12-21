import { getMonthInfo } from "./format-inr";
import type { MgCategory } from "./maruti-types";

export interface ParsedSheetRow {
  subCompanyName: string;
  entryDate: string | null;
  monthLabel: string;
  monthOrder: number;
  partyName: string;
  itemOrProcess: string;
  refNo: string;
  quantity: number;
  unit: string;
  amountInr: number;
  taxableAmountInr: number;
  paidAmountInr: number;
  diffAmountInr: number;
  lateDays: number;
  billType: string;
  brokerName: string;
  takaOrCartoon: number;
  sourceRow: number;
}

// RFC-4180 CSV parser
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(cell.trim());
        cell = "";
      } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
        row.push(cell.trim());
        if (row.some((c) => c !== "")) rows.push(row);
        row = [];
        cell = "";
        if (ch === "\r") i++;
      } else if (ch === "\r") {
        row.push(cell.trim());
        if (row.some((c) => c !== "")) rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

export function cleanNumber(val?: string): number {
  if (!val) return 0;
  const cleaned = val.replace(/[₹$,\s]/g, "").replace(/[^\d.\-]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function findCol(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const cand of candidates) {
    const c = cand.toLowerCase().replace(/[^a-z0-9]/g, "");
    const exact = normalized.indexOf(c);
    if (exact !== -1) return exact;
  }
  for (const cand of candidates) {
    const c = cand.toLowerCase().replace(/[^a-z0-9]/g, "");
    const partial = normalized.findIndex((h) => h.includes(c));
    if (partial !== -1) return partial;
  }
  return -1;
}

// Exact BY FIRM codes discovered in Maruti Group's live Google Sheets
export function normalizeFirmCode(raw: string | undefined, defaultMainName: string): string {
  const val = (raw || "").trim();
  if (!val) return defaultMainName;
  const code = val.toUpperCase().replace(/\s+/g, "");
  if (code === "MAF" || code === "MF" || code.includes("MARUTIFAB")) return "Maruti Fab";
  if (code === "AF" || code.includes("ANJANIFAB")) return "Anjani Fab";
  if (code === "ATX" || code === "AT" || code.includes("ANJANITEX")) return "Anjani Tex";
  if (code === "SP" || code === "SPC" || code.includes("SHYAM")) return "Shyam Polycoat";
  if (code === "MRF" || code.includes("ROYAL")) return "Maruti Royal Fabric";
  if (code === "MTF" || code.includes("TEXFAB")) return "Maruti Tex Fab";
  if (code === "MC" || code.includes("CREATION")) return "Maruti Creation";
  return val;
}

export function parseTabRows(
  csvText: string,
  defaultMainName: string,
  category: MgCategory
): ParsedSheetRow[] {
  const rows = parseCsv(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0];
  const iFirm = findCol(headers, ["by firm", "sub company", "subcompany", "firm", "branch"]);
  const iDate = findCol(headers, ["bill date", "ch date", "date", "entry date"]);
  const iMonth = findCol(headers, ["month", "mon"]);
  const iBillType = findCol(headers, ["bill type", "type"]);
  const iBillNo = findCol(headers, ["bill no", "ch no", "challan no", "po no", "ref no", "ref"]);
  const iParty = findCol(headers, ["party name", "party", "company name", "supplier", "customer", "job worker"]);
  const iBroker = findCol(headers, ["broker name", "broker"]);
  const iItem = findCol(headers, ["quality name", "deniar", "item name", "item", "quality", "process", "material"]);
  const iTaka = findCol(headers, ["taka nos", "taka", "cartoon", "carton"]);
  const iQty = findCol(headers, ["meter", "weight", "pis", "qty", "quantity", "mtrs"]);
  const iTaxable = findCol(headers, ["taxable amount", "amount"]);
  const iTotal = findCol(headers, ["total amount", "grand total", "net amount", "total"]);
  const iPaid = findCol(headers, ["paid amount", "paid"]);
  const iDiff = findCol(headers, ["diff amount", "pending", "balance"]);
  const iLate = findCol(headers, ["late day", "late days", "overdue"]);

  const parsed: ParsedSheetRow[] = [];

  for (let r = 1; r < rows.length; r++) {
    const line = rows[r];
    const srNo = (line[0] || "").trim();
    const rawParty = iParty !== -1 ? (line[iParty] || "").trim() : "";
    const rawBillNo = iBillNo !== -1 ? (line[iBillNo] || "").trim() : "";
    const rawItem = iItem !== -1 ? (line[iItem] || "").trim() : "";
    const totalAmt = iTotal !== -1 ? cleanNumber(line[iTotal]) : 0;
    const taxableAmt = iTaxable !== -1 ? cleanNumber(line[iTaxable]) : totalAmt;
    const paidAmt = iPaid !== -1 ? cleanNumber(line[iPaid]) : 0;
    const diffAmt = iDiff !== -1 ? cleanNumber(line[iDiff]) : Math.max(0, totalAmt - paidAmt);
    const qty = iQty !== -1 ? cleanNumber(line[iQty]) : 0;
    const taka = iTaka !== -1 ? cleanNumber(line[iTaka]) : 0;
    const lateDays = iLate !== -1 ? Math.round(cleanNumber(line[iLate])) : 0;
    const billType = iBillType !== -1 ? (line[iBillType] || "").trim() : "";
    const brokerName = iBroker !== -1 ? (line[iBroker] || "").trim() : "";

    // Skip template blank formula rows (e.g. "0 | | 0.00 | 45")
    if (!rawParty && !rawBillNo && !rawItem) continue;
    if (/^total\b|^grand total\b/i.test(srNo) || /^total\b/i.test(rawParty)) continue;
    if (totalAmt === 0 && qty === 0 && taxableAmt === 0) continue;

    const { monthLabel, monthOrder, isoDate } = getMonthInfo(
      iDate !== -1 ? line[iDate] : null,
      iMonth !== -1 ? line[iMonth] : null
    );

    const headerMatchedUnit =
      iQty !== -1 ? (headers[iQty] || "").toLowerCase() : "";
    const unit = headerMatchedUnit.includes("weight")
      ? "kg"
      : headerMatchedUnit.includes("pis")
      ? "pcs"
      : "meters";

    parsed.push({
      subCompanyName: normalizeFirmCode(iFirm !== -1 ? line[iFirm] : undefined, defaultMainName),
      entryDate: isoDate,
      monthLabel,
      monthOrder,
      partyName: rawParty || "Unspecified",
      itemOrProcess: rawItem || billType || category.toUpperCase(),
      refNo: rawBillNo || srNo || `R-${r}`,
      quantity: qty,
      unit,
      amountInr: totalAmt || taxableAmt,
      taxableAmountInr: taxableAmt,
      paidAmountInr: paidAmt,
      diffAmountInr: diffAmt,
      lateDays,
      billType,
      brokerName,
      takaOrCartoon: taka,
      sourceRow: r + 1,
    });
  }

  return parsed;
}

export async function fetchGoogleSheetTabCsv(
  sheetId: string,
  tabName: string
): Promise<{ ok: true; csv: string } | { ok: false; error: string }> {
  const encodedTab = encodeURIComponent(tabName.trim());
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodedTab}`;

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      return {
        ok: false,
        error: `Tab "${tabName}" HTTP ${res.status}. Share sheet as "Anyone with the link can view".`,
      };
    }
    const csv = await res.text();
    if (csv.trim().startsWith("<!DOCTYPE") || csv.trim().startsWith("<html")) {
      return {
        ok: false,
        error: `Google Sheet "${tabName}" requires sign-in (set sharing to "Anyone with the link can view" or sync via gsheets).`,
      };
    }
    return { ok: true, csv };
  } catch (err) {
    return {
      ok: false,
      error: `Network error fetching "${tabName}": ${err instanceof Error ? err.message : "unknown"}`,
    };
  }
}
