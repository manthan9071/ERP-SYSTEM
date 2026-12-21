export type Stage = "spinning" | "weaving" | "dyeing" | "garmenting" | "dispatch";
export type CurrencyCode = "USD" | "INR" | "EUR" | "GBP" | "AED" | "CNY";
export type UnitType = "meters" | "yards" | "kg" | "lbs" | "rolls";
export type ShiftCode = "A" | "B" | "C";

export interface TaxTemplate {
  id: string;
  name: string;
  rate: number;
  split: boolean; // e.g. CGST + SGST split for GST
}

export interface ErpSettings {
  companyName: string;
  plantLocation: string;
  defaultCurrency: CurrencyCode;
  defaultLengthUnit: "meters" | "yards" | "rolls";
  defaultWeightUnit: "kg" | "lbs";
  taxRegime: string;
  exchangeRates: Record<CurrencyCode, number>;
  taxTemplates: TaxTemplate[];
}

export interface Machine {
  id: string;
  code: string;
  name: string;
  stage: Stage;
  machineType: string;
  status: "running" | "idle" | "maintenance" | "stopped";
  shift: ShiftCode;
  operatorName: string;
  currentWorkOrderId?: string;
  rpmOrSpeed: number;
  targetOutputMeters: number;
  actualOutputMeters: number;
  efficiency: number;
  downtimeReason?: string;
}

export interface WorkOrder {
  id: string;
  orderNo: string;
  salesOrderRef?: string;
  stage: Stage;
  productName: string;
  specSummary: string;
  yarnCountOrStyle?: string;
  shadeCode?: string;
  gsm?: number;
  widthInches?: number;
  plannedQty: number;
  completedQty: number;
  unit: UnitType;
  assignedMachineCode?: string;
  shift: ShiftCode;
  priority: "low" | "normal" | "high" | "urgent";
  status: "planned" | "in_progress" | "qc_hold" | "completed";
  dueDate: string;
  supervisor: string;
}

export type InventoryCategory = "yarn" | "dyes" | "grey_fabric" | "finished_fabric" | "garments";

export interface InventoryItem {
  id: string;
  lotNo: string;
  sku: string;
  name: string;
  category: InventoryCategory;
  shadeLot?: string;
  supplierName?: string;
  warehouseBin: string;
  quantity: number;
  unit: UnitType;
  weightKg?: number;
  gsm?: number;
  widthInches?: number;
  reorderLevel: number;
  unitCostUsd: number;
  status: "available" | "reserved" | "in_qc" | "quarantine";
  receivedDate: string;
}

export interface StockTransaction {
  id: string;
  inventoryItemId: string;
  lotNo: string;
  txType: "in" | "out" | "transfer" | "adjust";
  quantity: number;
  unit: UnitType;
  reference: string;
  note?: string;
  createdAt: string;
}

export interface SalesOrder {
  id: string;
  soNo: string;
  customerName: string;
  customerCountry: string;
  productSummary: string;
  stage: Stage;
  quantity: number;
  dispatchedQty: number;
  unit: UnitType;
  unitPriceUsd: number;
  currency: CurrencyCode;
  progressPct: number;
  deliveryDate: string;
  status: "confirmed" | "in_production" | "ready" | "partially_dispatched" | "dispatched";
}

export interface JobChallan {
  id: string;
  challanNo: string;
  direction: "outward" | "inward";
  partyName: string;
  processType: string;
  lotRef: string;
  quantity: number;
  unit: UnitType;
  expectedReturnDate: string;
  status: "issued" | "in_process" | "returned" | "closed";
}

export interface DispatchRecord {
  id: string;
  packingListNo: string;
  soNo: string;
  customerName: string;
  rollsCount: number;
  netWeightKg: number;
  grossWeightKg: number;
  totalMeters: number;
  carrier: string;
  trackingNo: string;
  dispatchDate: string;
  status: "packing" | "in_transit" | "delivered";
}

export interface QcInspection {
  id: string;
  reportNo: string;
  lotNo: string;
  productName: string;
  stage: Stage;
  inspector: string;
  rollLengthYards: number;
  cuttableWidthInches: number;
  pts1: number;
  pts2: number;
  pts3: number;
  pts4: number;
  totalPoints: number;
  pointsPer100SqYd: number;
  targetGsm?: number;
  actualGsm?: number;
  shadeDeltaE?: number;
  primaryDefect: string;
  grade: "Pass - Grade A" | "Conditional - Grade B" | "Fail - Reject";
  inspectionDate: string;
  notes?: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  country: string;
  contactEmail: string;
  leadTimeDays: number;
  qualityRating: number;
  currency: CurrencyCode;
}

export interface PurchaseOrder {
  id: string;
  poNo: string;
  supplierName: string;
  material: string;
  quantity: number;
  unit: UnitType;
  totalUsd: number;
  currency: CurrencyCode;
  expectedDate: string;
  status: "draft" | "sent" | "partial" | "received";
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  partyName: string;
  invoiceType: "sales" | "purchase" | "job_work";
  subtotalUsd: number;
  taxTemplate: string;
  taxRate: number;
  taxAmountUsd: number;
  totalUsd: number;
  currency: CurrencyCode;
  issueDate: string;
  dueDate: string;
  status: "unpaid" | "partial" | "paid" | "overdue";
}

export interface Employee {
  id: string;
  empCode: string;
  fullName: string;
  department: Stage | "qc" | "admin";
  roleTitle: string;
  shift: ShiftCode;
  payType: "piece_rate" | "hourly" | "monthly";
  baseRateUsd: number;
  pieceRateUnit?: string;
  attendanceStatus: "present" | "late" | "absent" | "leave";
  outputUnitsMtd: number;
  efficiencyPct: number;
  overtimeHours: number;
  deductionsUsd: number;
  payrollStatus: "draft" | "approved" | "paid";
}

export interface DailyThroughput {
  day: string;
  spinning: number;
  weaving: number;
  dyeing: number;
  garmenting: number;
  dispatch: number;
}

export interface ErpDatabase {
  settings: ErpSettings;
  machines: Machine[];
  workOrders: WorkOrder[];
  inventory: InventoryItem[];
  stockTransactions: StockTransaction[];
  salesOrders: SalesOrder[];
  jobChallans: JobChallan[];
  dispatches: DispatchRecord[];
  qcInspections: QcInspection[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  invoices: Invoice[];
  employees: Employee[];
  dailyThroughput: DailyThroughput[];
}
