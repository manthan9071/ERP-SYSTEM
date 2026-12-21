import type { CurrencyCode, ErpSettings, Stage, UnitType } from "./types";

export const STAGE_META: Record<
  Stage,
  { label: string; short: string; color: string; bg: string; badge: string; machineTypes: string[] }
> = {
  spinning: {
    label: "Yarn Spinning & Winding",
    short: "Spinning",
    color: "#0EA5E9",
    bg: "bg-sky-50 dark:bg-sky-950/40",
    badge: "text-sky-700 bg-sky-50 border-sky-200 dark:text-sky-300 dark:bg-sky-950/60 dark:border-sky-800",
    machineTypes: ["Ring Frame", "Open-End Rotor", "Auto Cone Winder", "Two-For-One Twister"],
  },
  weaving: {
    label: "Weaving / Knitting (Grey)",
    short: "Weaving",
    color: "#0F766E",
    bg: "bg-teal-50 dark:bg-teal-950/40",
    badge: "text-teal-700 bg-teal-50 border-teal-200 dark:text-teal-300 dark:bg-teal-950/60 dark:border-teal-800",
    machineTypes: ["Air-Jet Loom", "Rapier Loom", "Circular Knitting", "Warping Creel"],
  },
  dyeing: {
    label: "Dyeing, Printing & Finishing",
    short: "Dyeing & Finish",
    color: "#D97706",
    bg: "bg-amber-50 dark:bg-amber-950/40",
    badge: "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/60 dark:border-amber-800",
    machineTypes: ["HTHP Jet Dyeing", "Stenter Range", "Rotary Screen Printer", "Soft-Flow Vessel"],
  },
  garmenting: {
    label: "Garmenting (CMT) & Embroidery",
    short: "Garmenting",
    color: "#7C3AED",
    bg: "bg-violet-50 dark:bg-violet-950/40",
    badge: "text-violet-700 bg-violet-50 border-violet-200 dark:text-violet-300 dark:bg-violet-950/60 dark:border-violet-800",
    machineTypes: ["Automated Cutter", "Lockstitch Line", "Multi-Head Embroidery", "Steam Press"],
  },
  dispatch: {
    label: "Inspection, Trading & Dispatch",
    short: "Dispatch",
    color: "#059669",
    bg: "bg-emerald-50 dark:bg-emerald-950/40",
    badge: "text-emerald-700 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/60 dark:border-emerald-800",
    machineTypes: ["4-Point Inspection", "Auto Roll Packing", "Bale Press"],
  },
};

export const STAGE_ORDER: Stage[] = ["spinning", "weaving", "dyeing", "garmenting", "dispatch"];

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: "$",
  INR: "₹",
  EUR: "€",
  GBP: "£",
  AED: "د.إ",
  CNY: "¥",
};

export const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  USD: "US Dollar ($)",
  INR: "Indian Rupee (₹)",
  EUR: "Euro (€)",
  GBP: "British Pound (£)",
  AED: "UAE Dirham (د.إ)",
  CNY: "Chinese Yuan (¥)",
};

export function formatMoney(
  amountUsd: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number>,
  compact = false
): string {
  const rate = rates[currency] ?? 1;
  const converted = amountUsd * rate;
  const symbol = CURRENCY_SYMBOLS[currency] ?? "$";
  if (compact) {
    if (Math.abs(converted) >= 1_000_000) return `${symbol}${(converted / 1_000_000).toFixed(2)}M`;
    if (Math.abs(converted) >= 1_000) return `${symbol}${(converted / 1_000).toFixed(1)}k`;
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: converted >= 1000 ? 0 : 2,
  }).format(converted);
}

// Conversion factors anchored to meters (for length/rolls) and kg (for weight)
const METERS_PER_ROLL = 100;
const YARDS_PER_METER = 1.09361;
const LBS_PER_KG = 2.20462;

export function convertQuantity(qty: number, fromUnit: UnitType, toUnit: UnitType): number {
  if (fromUnit === toUnit) return qty;
  // Convert between length units
  const lengthUnits: UnitType[] = ["meters", "yards", "rolls"];
  const weightUnits: UnitType[] = ["kg", "lbs"];

  if (lengthUnits.includes(fromUnit) && lengthUnits.includes(toUnit)) {
    let meters = qty;
    if (fromUnit === "yards") meters = qty / YARDS_PER_METER;
    if (fromUnit === "rolls") meters = qty * METERS_PER_ROLL;

    if (toUnit === "meters") return meters;
    if (toUnit === "yards") return meters * YARDS_PER_METER;
    if (toUnit === "rolls") return meters / METERS_PER_ROLL;
  }

  if (weightUnits.includes(fromUnit) && weightUnits.includes(toUnit)) {
    if (fromUnit === "kg" && toUnit === "lbs") return qty * LBS_PER_KG;
    if (fromUnit === "lbs" && toUnit === "kg") return qty / LBS_PER_KG;
  }

  // Approximate textile bridge (avg 0.22 kg per meter) only when explicitly converted
  return qty;
}

export function formatLength(
  meters: number,
  displayUnit: "meters" | "yards" | "rolls",
  decimals = 0
): string {
  const val = convertQuantity(meters, "meters", displayUnit);
  const label = displayUnit === "meters" ? "m" : displayUnit === "yards" ? "yd" : "rolls";
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: decimals }).format(val)} ${label}`;
}

export function formatWeight(kg: number, displayUnit: "kg" | "lbs", decimals = 0): string {
  const val = convertQuantity(kg, "kg", displayUnit);
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: decimals }).format(val)} ${displayUnit}`;
}

export function formatUnitQty(
  qty: number,
  unit: UnitType,
  settings: Pick<ErpSettings, "defaultLengthUnit" | "defaultWeightUnit">
): string {
  const lengthUnits: UnitType[] = ["meters", "yards", "rolls"];
  if (lengthUnits.includes(unit)) {
    const converted = convertQuantity(qty, unit, settings.defaultLengthUnit);
    const label =
      settings.defaultLengthUnit === "meters"
        ? "m"
        : settings.defaultLengthUnit === "yards"
        ? "yd"
        : "rolls";
    return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(converted)} ${label}`;
  }
  const converted = convertQuantity(qty, unit, settings.defaultWeightUnit);
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(converted)} ${settings.defaultWeightUnit}`;
}

// ASTM D5430 4-Point Fabric Inspection Calculation
export function calculateFourPoint(params: {
  rollLengthYards: number;
  cuttableWidthInches: number;
  pts1: number;
  pts2: number;
  pts3: number;
  pts4: number;
}): {
  totalPoints: number;
  pointsPer100SqYd: number;
  grade: "Pass - Grade A" | "Conditional - Grade B" | "Fail - Reject";
} {
  const totalPoints = params.pts1 * 1 + params.pts2 * 2 + params.pts3 * 3 + params.pts4 * 4;
  const sqYards = Math.max(0.01, (params.rollLengthYards * params.cuttableWidthInches) / 36);
  const pointsPer100SqYd = Number(((totalPoints / sqYards) * 100).toFixed(1));
  let grade: "Pass - Grade A" | "Conditional - Grade B" | "Fail - Reject" = "Pass - Grade A";
  if (pointsPer100SqYd > 40) {
    grade = "Fail - Reject";
  } else if (pointsPer100SqYd > 28) {
    grade = "Conditional - Grade B";
  }
  return { totalPoints, pointsPer100SqYd, grade };
}

export function calculateEmployeePayUsd(emp: {
  payType: "piece_rate" | "hourly" | "monthly";
  baseRateUsd: number;
  outputUnitsMtd: number;
  efficiencyPct: number;
  overtimeHours: number;
  deductionsUsd: number;
}): { grossUsd: number; bonusUsd: number; overtimeUsd: number; netUsd: number } {
  let baseUsd = 0;
  if (emp.payType === "piece_rate") {
    baseUsd = emp.outputUnitsMtd * emp.baseRateUsd;
  } else if (emp.payType === "hourly") {
    baseUsd = emp.outputUnitsMtd * emp.baseRateUsd;
  } else {
    baseUsd = emp.baseRateUsd;
  }
  const bonusUsd = emp.efficiencyPct >= 90 ? baseUsd * 0.08 : emp.efficiencyPct >= 82 ? baseUsd * 0.03 : 0;
  const hourlyFallback = emp.payType === "hourly" ? emp.baseRateUsd : emp.payType === "monthly" ? emp.baseRateUsd / 208 : 6.5;
  const overtimeUsd = emp.overtimeHours * hourlyFallback * 1.5;
  const grossUsd = baseUsd + bonusUsd + overtimeUsd;
  const netUsd = Math.max(0, grossUsd - emp.deductionsUsd);
  return {
    grossUsd: Number(grossUsd.toFixed(2)),
    bonusUsd: Number(bonusUsd.toFixed(2)),
    overtimeUsd: Number(overtimeUsd.toFixed(2)),
    netUsd: Number(netUsd.toFixed(2)),
  };
}
