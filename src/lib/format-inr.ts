// Maruti Group accounting year: November -> October (e.g. 11-2026 TO 10-2027)
export const FY_MONTHS = [
  { label: "Nov", order: 1 },
  { label: "Dec", order: 2 },
  { label: "Jan", order: 3 },
  { label: "Feb", order: 4 },
  { label: "Mar", order: 5 },
  { label: "Apr", order: 6 },
  { label: "May", order: 7 },
  { label: "Jun", order: 8 },
  { label: "Jul", order: 9 },
  { label: "Aug", order: 10 },
  { label: "Sep", order: 11 },
  { label: "Oct", order: 12 },
];

export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount || 0);
  const sign = (amount || 0) < 0 ? "-" : "";
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}₹${Math.round(abs).toLocaleString("en-IN")}`;
}

export function formatInrFull(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

export function formatQtyIn(qty: number, unit = "meters"): string {
  const lower = (unit || "meters").toLowerCase();
  const shortUnit = lower.startsWith("m")
    ? "m"
    : lower.startsWith("k")
    ? "kg"
    : lower.startsWith("r")
    ? "rolls"
    : lower.startsWith("p")
    ? "pcs"
    : unit;
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(qty || 0)} ${shortUnit}`;
}

export function getMonthInfo(rawDate?: string | null, rawMonth?: string | null): {
  monthLabel: string;
  monthOrder: number;
  isoDate: string | null;
} {
  if (rawMonth) {
    const clean = rawMonth.trim().toLowerCase().slice(0, 3);
    const match = FY_MONTHS.find((m) => m.label.toLowerCase() === clean);
    if (match) return { monthLabel: match.label, monthOrder: match.order, isoDate: null };
  }

  if (rawDate) {
    const trimmed = rawDate.trim();
    let d: Date | null = null;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      d = new Date(trimmed.slice(0, 10));
    } else if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(trimmed)) {
      // Indian DD/MM/YYYY format used across Maruti Group sheets!
      const [day, mon, yr] = trimmed.split(/[\/\-]/).map(Number);
      d = new Date(Date.UTC(yr, mon - 1, day));
    } else {
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) d = new Date(parsed);
    }
    if (d && !Number.isNaN(d.getTime())) {
      const jsMonth = d.getUTCMonth(); // 0=Jan .. 11=Dec
      // Map to Nov(10)->1, Dec(11)->2, Jan(0)->3 .. Oct(9)->12
      const fyOrder = jsMonth >= 10 ? jsMonth - 9 : jsMonth + 3;
      const found = FY_MONTHS.find((m) => m.order === fyOrder) ?? FY_MONTHS[0];
      const iso = d.toISOString().slice(0, 10);
      return { monthLabel: found.label, monthOrder: found.order, isoDate: iso };
    }
  }

  return { monthLabel: "Nov", monthOrder: 1, isoDate: null };
}

export function extractGoogleSheetId(input: string): string {
  const trimmed = (input || "").trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) return trimmed;
  return "";
}
