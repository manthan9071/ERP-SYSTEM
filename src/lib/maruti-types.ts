export type MgCategory = "sales" | "purchase" | "job" | "production";

export interface MgCompany {
  id: string;
  name: string;
  slug: string;
  parentCompanyId: string | null;
  isMain: boolean;
  sortOrder: number;
  shortCode: string;
  accentColor: string;
}

export interface MgSheetConnection {
  id: string;
  mainCompanyId: string;
  financialYear: string;
  sheetUrl: string;
  sheetId: string;
  tabSales: string;
  tabPurchase: string;
  tabJob: string;
  tabProduction: string;
  lastSyncedAt: string | null;
  lastStatus: "not_connected" | "synced" | "partial" | "error";
  lastMessage: string | null;
  rowCounts: Record<MgCategory, number>;
}

export interface MgSummaryEntry {
  id: string;
  connectionId: string;
  mainCompanyId: string;
  subCompanyName: string;
  financialYear: string;
  category: MgCategory;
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

export interface MgSyncLog {
  id: string;
  connectionId: string | null;
  mainCompanyId: string;
  financialYear: string;
  status: "synced" | "partial" | "error";
  rowsImported: number;
  message: string;
  syncedBy: string | null;
  createdAt: string;
}
