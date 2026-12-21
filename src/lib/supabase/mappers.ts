import type {
  DailyThroughput,
  DispatchRecord,
  Employee,
  ErpSettings,
  InventoryItem,
  Invoice,
  JobChallan,
  Machine,
  PurchaseOrder,
  QcInspection,
  SalesOrder,
  StockTransaction,
  Supplier,
  WorkOrder,
} from "@/lib/types";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: "admin" | "floor_supervisor" | "qc_inspector" | "accounts";
  department: string;
  shift: "A" | "B" | "C";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

export const mapProfile = (r: Row): UserProfile => ({
  id: r.id,
  email: r.email,
  fullName: r.full_name,
  role: r.role,
  department: r.department,
  shift: r.shift,
});

export const mapSettings = (r: Row): ErpSettings => ({
  companyName: r.company_name,
  plantLocation: r.plant_location,
  defaultCurrency: r.default_currency,
  defaultLengthUnit: r.default_length_unit,
  defaultWeightUnit: r.default_weight_unit,
  taxRegime: r.tax_regime,
  exchangeRates: r.exchange_rates,
  taxTemplates: r.tax_templates,
});

export const mapMachine = (r: Row): Machine => ({
  id: r.id,
  code: r.code,
  name: r.name,
  stage: r.stage,
  machineType: r.machine_type,
  status: r.status,
  shift: r.shift,
  operatorName: r.operator_name,
  currentWorkOrderId: r.current_work_order_id ?? undefined,
  rpmOrSpeed: Number(r.rpm_or_speed ?? 0),
  targetOutputMeters: Number(r.target_output_meters ?? 0),
  actualOutputMeters: Number(r.actual_output_meters ?? 0),
  efficiency: Number(r.efficiency ?? 0),
  downtimeReason: r.downtime_reason ?? undefined,
});

export const mapWorkOrder = (r: Row): WorkOrder => ({
  id: r.id,
  orderNo: r.order_no,
  salesOrderRef: r.sales_order_ref ?? undefined,
  stage: r.stage,
  productName: r.product_name,
  specSummary: r.spec_summary,
  yarnCountOrStyle: r.yarn_count_or_style ?? undefined,
  shadeCode: r.shade_code ?? undefined,
  gsm: r.gsm !== null && r.gsm !== undefined ? Number(r.gsm) : undefined,
  widthInches:
    r.width_inches !== null && r.width_inches !== undefined
      ? Number(r.width_inches)
      : undefined,
  plannedQty: Number(r.planned_qty ?? 0),
  completedQty: Number(r.completed_qty ?? 0),
  unit: r.unit,
  assignedMachineCode: r.assigned_machine_code ?? undefined,
  shift: r.shift,
  priority: r.priority,
  status: r.status,
  dueDate: r.due_date,
  supervisor: r.supervisor,
});

export const mapInventory = (r: Row): InventoryItem => ({
  id: r.id,
  lotNo: r.lot_no,
  sku: r.sku,
  name: r.name,
  category: r.category,
  shadeLot: r.shade_lot ?? undefined,
  supplierName: r.supplier_name ?? undefined,
  warehouseBin: r.warehouse_bin,
  quantity: Number(r.quantity ?? 0),
  unit: r.unit,
  weightKg: r.weight_kg !== null && r.weight_kg !== undefined ? Number(r.weight_kg) : undefined,
  gsm: r.gsm !== null && r.gsm !== undefined ? Number(r.gsm) : undefined,
  widthInches:
    r.width_inches !== null && r.width_inches !== undefined
      ? Number(r.width_inches)
      : undefined,
  reorderLevel: Number(r.reorder_level ?? 0),
  unitCostUsd: Number(r.unit_cost_usd ?? 0),
  status: r.status,
  receivedDate: r.received_date,
});

export const mapStockTx = (r: Row): StockTransaction => ({
  id: r.id,
  inventoryItemId: r.inventory_item_id,
  lotNo: r.lot_no,
  txType: r.tx_type,
  quantity: Number(r.quantity ?? 0),
  unit: r.unit,
  reference: r.reference,
  note: r.note ?? undefined,
  createdAt: r.created_at,
});

export const mapSalesOrder = (r: Row): SalesOrder => ({
  id: r.id,
  soNo: r.so_no,
  customerName: r.customer_name,
  customerCountry: r.customer_country,
  productSummary: r.product_summary,
  stage: r.stage,
  quantity: Number(r.quantity ?? 0),
  dispatchedQty: Number(r.dispatched_qty ?? 0),
  unit: r.unit,
  unitPriceUsd: Number(r.unit_price_usd ?? 0),
  currency: r.currency,
  progressPct: Number(r.progress_pct ?? 0),
  deliveryDate: r.delivery_date,
  status: r.status,
});

export const mapJobChallan = (r: Row): JobChallan => ({
  id: r.id,
  challanNo: r.challan_no,
  direction: r.direction,
  partyName: r.party_name,
  processType: r.process_type,
  lotRef: r.lot_ref,
  quantity: Number(r.quantity ?? 0),
  unit: r.unit,
  expectedReturnDate: r.expected_return_date,
  status: r.status,
});

export const mapDispatch = (r: Row): DispatchRecord => ({
  id: r.id,
  packingListNo: r.packing_list_no,
  soNo: r.so_no,
  customerName: r.customer_name,
  rollsCount: Number(r.rolls_count ?? 1),
  netWeightKg: Number(r.net_weight_kg ?? 0),
  grossWeightKg: Number(r.gross_weight_kg ?? 0),
  totalMeters: Number(r.total_meters ?? 0),
  carrier: r.carrier,
  trackingNo: r.tracking_no ?? "",
  dispatchDate: r.dispatch_date,
  status: r.status,
});

export const mapQc = (r: Row): QcInspection => ({
  id: r.id,
  reportNo: r.report_no,
  lotNo: r.lot_no,
  productName: r.product_name,
  stage: r.stage,
  inspector: r.inspector,
  rollLengthYards: Number(r.roll_length_yards ?? 0),
  cuttableWidthInches: Number(r.cuttable_width_inches ?? 0),
  pts1: Number(r.pts_1 ?? 0),
  pts2: Number(r.pts_2 ?? 0),
  pts3: Number(r.pts_3 ?? 0),
  pts4: Number(r.pts_4 ?? 0),
  totalPoints: Number(r.total_points ?? 0),
  pointsPer100SqYd: Number(r.points_per_100_sq_yd ?? 0),
  targetGsm: r.target_gsm !== null && r.target_gsm !== undefined ? Number(r.target_gsm) : undefined,
  actualGsm: r.actual_gsm !== null && r.actual_gsm !== undefined ? Number(r.actual_gsm) : undefined,
  shadeDeltaE:
    r.shade_delta_e !== null && r.shade_delta_e !== undefined
      ? Number(r.shade_delta_e)
      : undefined,
  primaryDefect: r.primary_defect,
  grade: r.grade,
  inspectionDate: r.inspection_date,
  notes: r.notes ?? undefined,
});

export const mapSupplier = (r: Row): Supplier => ({
  id: r.id,
  code: r.code,
  name: r.name,
  category: r.category,
  country: r.country,
  contactEmail: r.contact_email,
  leadTimeDays: Number(r.lead_time_days ?? 0),
  qualityRating: Number(r.quality_rating ?? 0),
  currency: r.currency,
});

export const mapPo = (r: Row): PurchaseOrder => ({
  id: r.id,
  poNo: r.po_no,
  supplierName: r.supplier_name,
  material: r.material,
  quantity: Number(r.quantity ?? 0),
  unit: r.unit,
  totalUsd: Number(r.total_usd ?? 0),
  currency: r.currency,
  expectedDate: r.expected_date,
  status: r.status,
});

export const mapInvoice = (r: Row): Invoice => ({
  id: r.id,
  invoiceNo: r.invoice_no,
  partyName: r.party_name,
  invoiceType: r.invoice_type,
  subtotalUsd: Number(r.subtotal_usd ?? 0),
  taxTemplate: r.tax_template,
  taxRate: Number(r.tax_rate ?? 0),
  taxAmountUsd: Number(r.tax_amount_usd ?? 0),
  totalUsd: Number(r.total_usd ?? 0),
  currency: r.currency,
  issueDate: r.issue_date,
  dueDate: r.due_date,
  status: r.status,
});

export const mapEmployee = (r: Row): Employee => ({
  id: r.id,
  empCode: r.emp_code,
  fullName: r.full_name,
  department: r.department,
  roleTitle: r.role_title,
  shift: r.shift,
  payType: r.pay_type,
  baseRateUsd: Number(r.base_rate_usd ?? 0),
  pieceRateUnit: r.piece_rate_unit ?? undefined,
  attendanceStatus: r.attendance_status,
  outputUnitsMtd: Number(r.output_units_mtd ?? 0),
  efficiencyPct: Number(r.efficiency_pct ?? 0),
  overtimeHours: Number(r.overtime_hours ?? 0),
  deductionsUsd: Number(r.deductions_usd ?? 0),
  payrollStatus: r.payroll_status,
});

export const mapThroughput = (r: Row): DailyThroughput => ({
  day: r.day_label,
  spinning: Number(r.spinning ?? 0),
  weaving: Number(r.weaving ?? 0),
  dyeing: Number(r.dyeing ?? 0),
  garmenting: Number(r.garmenting ?? 0),
  dispatch: Number(r.dispatch ?? 0),
});
