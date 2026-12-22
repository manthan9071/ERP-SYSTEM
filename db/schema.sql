-- Multi-Company Textile Business Analytics PostgreSQL Schema
-- Compatible with PostgreSQL 14+

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Companies & Firms
CREATE TABLE IF NOT EXISTS companies (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    code VARCHAR(24) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    gstin VARCHAR(20),
    pan VARCHAR(15),
    city VARCHAR(80),
    state VARCHAR(80),
    base_currency VARCHAR(8) DEFAULT 'INR',
    status VARCHAR(20) DEFAULT 'Active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS firms (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    code VARCHAR(24) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    firm_type VARCHAR(50) NOT NULL, -- Weaving, Dyeing, Trading, Spinning, Processing
    gstin VARCHAR(20),
    location VARCHAR(120),
    status VARCHAR(20) DEFAULT 'Active',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Parties (Suppliers & Buyers)
CREATE TABLE IF NOT EXISTS parties (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    name VARCHAR(160) NOT NULL,
    party_type VARCHAR(30) NOT NULL, -- Customer, Supplier, Both
    gstin VARCHAR(20),
    city VARCHAR(80),
    credit_days INTEGER DEFAULT 45,
    interest_rate NUMERIC(5, 2) DEFAULT 15.00,
    contact_phone VARCHAR(30),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 3. Transactions (Purchase & Sales Bills)
CREATE TABLE IF NOT EXISTS transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    bill_number VARCHAR(60) NOT NULL,
    transaction_date DATE NOT NULL,
    financial_year VARCHAR(16) NOT NULL, -- e.g. 2026-27
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    firm_id UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
    party_id UUID REFERENCES parties(id) ON DELETE SET NULL,
    party_name VARCHAR(160) NOT NULL,
    transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('Purchase', 'Sales')),
    quality_name VARCHAR(120) NOT NULL,
    quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
    unit VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
    rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
    taxable_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    gst_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    paid_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    pending_amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    due_date DATE,
    status VARCHAR(24) NOT NULL DEFAULT 'Pending', -- Paid, Partial, Pending, Overdue
    source_sheet_id UUID,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transactions_company_fy ON transactions(company_id, financial_year);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(transaction_type);

-- 4. Production Logs
CREATE TABLE IF NOT EXISTS production_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    log_date DATE NOT NULL,
    financial_year VARCHAR(16) NOT NULL,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    firm_id UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
    machine_code VARCHAR(40) NOT NULL,
    machine_type VARCHAR(60) NOT NULL, -- Airjet Loom, Rapier Loom, Waterjet, Stenter, Sizing
    quality_name VARCHAR(120) NOT NULL,
    target_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
    actual_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
    unit VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
    efficiency_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
    shift VARCHAR(20) DEFAULT 'Day/Night',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 5. Financial Ledger Entries (Expenses, Cash Flow, Interest)
CREATE TABLE IF NOT EXISTS financial_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_date DATE NOT NULL,
    financial_year VARCHAR(16) NOT NULL,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    firm_id UUID REFERENCES firms(id) ON DELETE SET NULL,
    category VARCHAR(60) NOT NULL, -- Revenue, Raw Material, Power & Fuel, Dyeing Chemical, Wages, Logistics, Interest Income, Interest Expense, Admin
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('Income', 'Expense')),
    description TEXT,
    amount NUMERIC(15, 2) NOT NULL DEFAULT 0,
    payment_mode VARCHAR(30) DEFAULT 'Bank Transfer',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Employees & Payroll
CREATE TABLE IF NOT EXISTS employees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    emp_code VARCHAR(30) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    firm_id UUID REFERENCES firms(id) ON DELETE SET NULL,
    department VARCHAR(60) NOT NULL, -- Weaving, Dyeing, Finishing, Quality Control, Accounts, Sales, Admin
    designation VARCHAR(80),
    base_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status VARCHAR(20) DEFAULT 'Active',
    joined_date DATE
);

CREATE TABLE IF NOT EXISTS payroll_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    payroll_month VARCHAR(20) NOT NULL, -- e.g. 2026-11
    financial_year VARCHAR(16) NOT NULL,
    gross_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
    paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    pending_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'Pending' -- Paid, Partial, Pending
);

-- 7. Google Sheets Integration
CREATE TABLE IF NOT EXISTS sheet_connections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    firm_id UUID REFERENCES firms(id) ON DELETE SET NULL,
    google_account VARCHAR(160) NOT NULL,
    spreadsheet_id VARCHAR(120) NOT NULL,
    spreadsheet_name VARCHAR(200) NOT NULL,
    spreadsheet_url TEXT NOT NULL,
    data_category VARCHAR(40) NOT NULL, -- Purchase, Sales, Production, Outstanding, Payroll, Financials
    worksheets JSONB NOT NULL DEFAULT '[]'::jsonb,
    selected_worksheet VARCHAR(120),
    column_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
    sync_schedule VARCHAR(30) DEFAULT 'Hourly', -- Manual, 15m, Hourly, Daily
    auto_sync BOOLEAN DEFAULT TRUE,
    status VARCHAR(24) DEFAULT 'Connected', -- Connected, Syncing, Failed, Paused
    last_sync_at TIMESTAMP WITH TIME ZONE,
    next_sync_at TIMESTAMP WITH TIME ZONE,
    total_records INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sync_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    connection_id UUID REFERENCES sheet_connections(id) ON DELETE CASCADE,
    company_id UUID REFERENCES companies(id) ON DELETE SET NULL,
    spreadsheet_name VARCHAR(200),
    worksheet_name VARCHAR(120),
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    completed_at TIMESTAMP WITH TIME ZONE,
    duration_ms INTEGER DEFAULT 0,
    records_imported INTEGER DEFAULT 0,
    records_updated INTEGER DEFAULT 0,
    failed_rows INTEGER DEFAULT 0,
    triggered_by VARCHAR(60) DEFAULT 'Scheduler',
    status VARCHAR(24) NOT NULL, -- Success, Partial, Failed, Syncing
    error_message TEXT
);

-- 8. Custom Reports
CREATE TABLE IF NOT EXISTS custom_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(150) NOT NULL,
    dataset VARCHAR(40) NOT NULL,
    config JSONB NOT NULL,
    created_by VARCHAR(100) DEFAULT 'Admin',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 9. Users, Permissions & Audit Logs
CREATE TABLE IF NOT EXISTS app_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    role VARCHAR(40) NOT NULL, -- Super Admin, Finance Manager, Plant Analyst, Viewer
    company_scope JSONB DEFAULT '["ALL"]'::jsonb,
    permissions JSONB DEFAULT '{}'::jsonb,
    status VARCHAR(20) DEFAULT 'Active',
    last_active_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    user_email VARCHAR(160) NOT NULL,
    action VARCHAR(80) NOT NULL,
    resource VARCHAR(80) NOT NULL,
    company_name VARCHAR(150),
    details TEXT,
    ip_address VARCHAR(45)
);
