-- ============================================================================
-- TexCore ERP — Complete PostgreSQL / Supabase Schema
-- Covers all 5 Textile Manufacturing Stages & all 6 Core ERP Modules
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organization & Multi-Currency / Unit Settings
CREATE TABLE IF NOT EXISTS erp_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  company_name TEXT NOT NULL DEFAULT 'TexCore Textiles Pvt. Ltd.',
  plant_location TEXT NOT NULL DEFAULT 'Unit 01 — Integrated Textile Park',
  default_currency TEXT NOT NULL DEFAULT 'USD',
  default_length_unit TEXT NOT NULL DEFAULT 'meters',
  default_weight_unit TEXT NOT NULL DEFAULT 'kg',
  tax_regime TEXT NOT NULL DEFAULT 'GST',
  exchange_rates JSONB NOT NULL DEFAULT '{"USD":1,"INR":84.2,"EUR":0.92,"GBP":0.79,"AED":3.67,"CNY":7.24}'::jsonb,
  tax_templates JSONB NOT NULL DEFAULT '[{"id":"gst5","name":"GST 5% (Textiles)","rate":5,"split":true},{"id":"gst12","name":"GST 12% (Apparel)","rate":12,"split":true},{"id":"gst18","name":"GST 18% (Services/Dyes)","rate":18,"split":true},{"id":"vat5","name":"VAT 5%","rate":5,"split":false},{"id":"export0","name":"Zero-Rated Export","rate":0,"split":false}]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Machines / Looms / Production Lines (All 5 stages)
CREATE TABLE IF NOT EXISTS machines (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('spinning','weaving','dyeing','garmenting','dispatch')),
  machine_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','idle','maintenance','stopped')),
  shift TEXT NOT NULL CHECK (shift IN ('A','B','C')),
  operator_name TEXT NOT NULL,
  current_work_order_id TEXT,
  rpm_or_speed NUMERIC NOT NULL DEFAULT 0,
  target_output_meters NUMERIC NOT NULL DEFAULT 0,
  actual_output_meters NUMERIC NOT NULL DEFAULT 0,
  efficiency NUMERIC NOT NULL DEFAULT 0,
  downtime_reason TEXT,
  last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Production Work Orders
CREATE TABLE IF NOT EXISTS work_orders (
  id TEXT PRIMARY KEY,
  order_no TEXT UNIQUE NOT NULL,
  sales_order_ref TEXT,
  stage TEXT NOT NULL CHECK (stage IN ('spinning','weaving','dyeing','garmenting','dispatch')),
  product_name TEXT NOT NULL,
  spec_summary TEXT NOT NULL,
  yarn_count_or_style TEXT,
  shade_code TEXT,
  gsm NUMERIC,
  width_inches NUMERIC,
  planned_qty NUMERIC NOT NULL,
  completed_qty NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL CHECK (unit IN ('meters','yards','kg','lbs','rolls')),
  assigned_machine_code TEXT,
  shift TEXT NOT NULL CHECK (shift IN ('A','B','C')),
  priority TEXT NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
  status TEXT NOT NULL CHECK (status IN ('planned','in_progress','qc_hold','completed')),
  due_date DATE NOT NULL,
  supervisor TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Inventory Lots, Rolls & Raw Materials
CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  lot_no TEXT UNIQUE NOT NULL,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('yarn','dyes','grey_fabric','finished_fabric','garments')),
  shade_lot TEXT,
  supplier_name TEXT,
  warehouse_bin TEXT NOT NULL,
  quantity NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL CHECK (unit IN ('meters','yards','kg','lbs','rolls')),
  weight_kg NUMERIC,
  gsm NUMERIC,
  width_inches NUMERIC,
  reorder_level NUMERIC NOT NULL DEFAULT 0,
  unit_cost_usd NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('available','reserved','in_qc','quarantine')),
  received_date DATE NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stock_transactions (
  id TEXT PRIMARY KEY,
  inventory_item_id TEXT REFERENCES inventory_items(id) ON DELETE CASCADE,
  lot_no TEXT NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('in','out','transfer','adjust')),
  quantity NUMERIC NOT NULL,
  unit TEXT NOT NULL,
  reference TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Sales Orders, Job Work Challans & Dispatch
CREATE TABLE IF NOT EXISTS sales_orders (
  id TEXT PRIMARY KEY,
  so_no TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  customer_country TEXT NOT NULL,
  product_summary TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('spinning','weaving','dyeing','garmenting','dispatch')),
  quantity NUMERIC NOT NULL,
  dispatched_qty NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL CHECK (unit IN ('meters','yards','kg','lbs','rolls')),
  unit_price_usd NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  progress_pct NUMERIC NOT NULL DEFAULT 0,
  delivery_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('confirmed','in_production','ready','partially_dispatched','dispatched')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_challans (
  id TEXT PRIMARY KEY,
  challan_no TEXT UNIQUE NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('outward','inward')),
  party_name TEXT NOT NULL,
  process_type TEXT NOT NULL,
  lot_ref TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  unit TEXT NOT NULL,
  expected_return_date DATE,
  status TEXT NOT NULL CHECK (status IN ('issued','in_process','returned','closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY,
  packing_list_no TEXT UNIQUE NOT NULL,
  so_no TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  rolls_count INTEGER NOT NULL DEFAULT 1,
  net_weight_kg NUMERIC NOT NULL DEFAULT 0,
  gross_weight_kg NUMERIC NOT NULL DEFAULT 0,
  total_meters NUMERIC NOT NULL DEFAULT 0,
  carrier TEXT NOT NULL,
  tracking_no TEXT,
  dispatch_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('packing','in_transit','delivered'))
);

-- 6. Quality Control (ASTM D5430 4-Point Inspection, GSM & Shade Logs)
CREATE TABLE IF NOT EXISTS qc_inspections (
  id TEXT PRIMARY KEY,
  report_no TEXT UNIQUE NOT NULL,
  lot_no TEXT NOT NULL,
  product_name TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('spinning','weaving','dyeing','garmenting','dispatch')),
  inspector TEXT NOT NULL,
  roll_length_yards NUMERIC NOT NULL,
  cuttable_width_inches NUMERIC NOT NULL,
  pts_1 INTEGER NOT NULL DEFAULT 0,
  pts_2 INTEGER NOT NULL DEFAULT 0,
  pts_3 INTEGER NOT NULL DEFAULT 0,
  pts_4 INTEGER NOT NULL DEFAULT 0,
  total_points INTEGER NOT NULL,
  points_per_100_sq_yd NUMERIC NOT NULL,
  target_gsm NUMERIC,
  actual_gsm NUMERIC,
  shade_delta_e NUMERIC,
  primary_defect TEXT NOT NULL,
  grade TEXT NOT NULL CHECK (grade IN ('Pass - Grade A','Conditional - Grade B','Fail - Reject')),
  inspection_date DATE NOT NULL,
  notes TEXT
);

-- 7. Suppliers, Purchase Orders & Invoices (Tax/GST)
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  country TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  lead_time_days INTEGER NOT NULL,
  quality_rating NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD'
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id TEXT PRIMARY KEY,
  po_no TEXT UNIQUE NOT NULL,
  supplier_name TEXT NOT NULL,
  material TEXT NOT NULL,
  quantity NUMERIC NOT NULL,
  unit TEXT NOT NULL,
  total_usd NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  expected_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','sent','partial','received'))
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoice_no TEXT UNIQUE NOT NULL,
  party_name TEXT NOT NULL,
  invoice_type TEXT NOT NULL CHECK (invoice_type IN ('sales','purchase','job_work')),
  subtotal_usd NUMERIC NOT NULL,
  tax_template TEXT NOT NULL,
  tax_rate NUMERIC NOT NULL,
  tax_amount_usd NUMERIC NOT NULL,
  total_usd NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('unpaid','partial','paid','overdue'))
);

-- 8. HR, Shift Attendance & Piece-Rate Payroll
CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  emp_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL CHECK (department IN ('spinning','weaving','dyeing','garmenting','dispatch','qc','admin')),
  role_title TEXT NOT NULL,
  shift TEXT NOT NULL CHECK (shift IN ('A','B','C')),
  pay_type TEXT NOT NULL CHECK (pay_type IN ('piece_rate','hourly','monthly')),
  base_rate_usd NUMERIC NOT NULL,
  piece_rate_unit TEXT,
  attendance_status TEXT NOT NULL CHECK (attendance_status IN ('present','late','absent','leave')),
  output_units_mtd NUMERIC NOT NULL DEFAULT 0,
  efficiency_pct NUMERIC NOT NULL DEFAULT 0,
  overtime_hours NUMERIC NOT NULL DEFAULT 0,
  deductions_usd NUMERIC NOT NULL DEFAULT 0,
  payroll_status TEXT NOT NULL CHECK (payroll_status IN ('draft','approved','paid'))
);

-- Useful Indexes
CREATE INDEX IF NOT EXISTS idx_work_orders_stage ON work_orders(stage);
CREATE INDEX IF NOT EXISTS idx_work_orders_status ON work_orders(status);
CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory_items(category);
CREATE INDEX IF NOT EXISTS idx_machines_stage ON machines(stage);
CREATE INDEX IF NOT EXISTS idx_qc_lot ON qc_inspections(lot_no);
CREATE INDEX IF NOT EXISTS idx_sales_status ON sales_orders(status);

-- Row Level Security (enable and configure authenticated policies in Supabase)
ALTER TABLE erp_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE machines ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_challans ENABLE ROW LEVEL SECURITY;
ALTER TABLE dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE qc_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;

-- Example open-access policies for initial authenticated workspace setup
CREATE POLICY "Authenticated full access" ON machines FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON work_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON inventory_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON sales_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON qc_inspections FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON suppliers FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON purchase_orders FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated full access" ON employees FOR ALL TO authenticated USING (true) WITH CHECK (true);
