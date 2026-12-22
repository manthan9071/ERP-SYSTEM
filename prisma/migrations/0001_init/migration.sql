-- Prisma PostgreSQL Initial Migration (22 Tables, UUID Primary Keys)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS "companies" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "code" VARCHAR(24) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "gstin" VARCHAR(20),
  "pan" VARCHAR(15),
  "city" VARCHAR(80),
  "state" VARCHAR(80),
  "base_currency" VARCHAR(8) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "companies_code_key" ON "companies"("code");

CREATE TABLE IF NOT EXISTS "firms" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "code" VARCHAR(24) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "firm_type" VARCHAR(50) NOT NULL,
  "gstin" VARCHAR(20),
  "location" VARCHAR(120),
  "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "firms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "firms_code_key" ON "firms"("code");
CREATE INDEX IF NOT EXISTS "firms_company_id_idx" ON "firms"("company_id");

CREATE TABLE IF NOT EXISTS "financial_years" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "code" VARCHAR(16) NOT NULL,
  "label" VARCHAR(40) NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  CONSTRAINT "financial_years_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "financial_years_code_key" ON "financial_years"("code");

CREATE TABLE IF NOT EXISTS "roles" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "name" VARCHAR(60) NOT NULL,
  "description" VARCHAR(255),
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "roles_name_key" ON "roles"("name");

CREATE TABLE IF NOT EXISTS "permissions" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "role_id" UUID NOT NULL REFERENCES "roles"("id") ON DELETE CASCADE,
  "resource" VARCHAR(60) NOT NULL,
  "action" VARCHAR(30) NOT NULL,
  CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "permissions_role_id_resource_action_key" ON "permissions"("role_id","resource","action");

CREATE TABLE IF NOT EXISTS "users" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "name" VARCHAR(120) NOT NULL,
  "email" VARCHAR(160) NOT NULL,
  "password_hash" VARCHAR(255) NOT NULL,
  "role_id" UUID NOT NULL REFERENCES "roles"("id"),
  "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  "last_active_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email");

CREATE TABLE IF NOT EXISTS "user_company_access" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "access" VARCHAR(20) NOT NULL DEFAULT 'read',
  CONSTRAINT "user_company_access_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_company_access_user_id_company_id_key" ON "user_company_access"("user_id","company_id");

CREATE TABLE IF NOT EXISTS "google_data_sources" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "firm_id" UUID REFERENCES "firms"("id") ON DELETE SET NULL,
  "google_account" VARCHAR(160) NOT NULL,
  "auth_method" VARCHAR(30) NOT NULL DEFAULT 'service_account',
  "encrypted_credentials" TEXT,
  "spreadsheet_id" VARCHAR(120) NOT NULL,
  "spreadsheet_name" VARCHAR(200) NOT NULL,
  "spreadsheet_url" TEXT NOT NULL,
  "data_category" VARCHAR(40) NOT NULL,
  "sync_interval_minutes" INTEGER NOT NULL DEFAULT 10,
  "auto_sync" BOOLEAN NOT NULL DEFAULT true,
  "status" VARCHAR(24) NOT NULL DEFAULT 'Connected',
  "last_sync_at" TIMESTAMP(3),
  "next_sync_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "google_data_sources_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "google_data_sources_company_id_idx" ON "google_data_sources"("company_id");

CREATE TABLE IF NOT EXISTS "worksheets" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "data_source_id" UUID NOT NULL REFERENCES "google_data_sources"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "sheet_gid" VARCHAR(40),
  "name" VARCHAR(140) NOT NULL,
  "data_category" VARCHAR(40) NOT NULL,
  "is_selected" BOOLEAN NOT NULL DEFAULT true,
  "header_row_index" INTEGER NOT NULL DEFAULT 1,
  "detected_columns" JSONB NOT NULL DEFAULT '[]',
  "composite_key_cols" JSONB NOT NULL DEFAULT '[]',
  "row_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "worksheets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "worksheets_data_source_id_name_key" ON "worksheets"("data_source_id","name");

CREATE TABLE IF NOT EXISTS "column_mappings" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "worksheet_id" UUID NOT NULL REFERENCES "worksheets"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "source_column" VARCHAR(160) NOT NULL,
  "target_field" VARCHAR(80),
  "data_type" VARCHAR(30) NOT NULL DEFAULT 'string',
  "is_ignored" BOOLEAN NOT NULL DEFAULT false,
  "is_required" BOOLEAN NOT NULL DEFAULT false,
  "transform" VARCHAR(60),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "column_mappings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "column_mappings_worksheet_id_source_column_key" ON "column_mappings"("worksheet_id","source_column");

CREATE TABLE IF NOT EXISTS "sync_jobs" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "data_source_id" UUID NOT NULL REFERENCES "google_data_sources"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "bull_job_id" VARCHAR(120),
  "job_type" VARCHAR(30) NOT NULL DEFAULT 'incremental',
  "status" VARCHAR(24) NOT NULL DEFAULT 'Queued',
  "attempt" INTEGER NOT NULL DEFAULT 1,
  "max_attempts" INTEGER NOT NULL DEFAULT 3,
  "triggered_by" VARCHAR(80) NOT NULL DEFAULT 'Scheduler',
  "records_total" INTEGER NOT NULL DEFAULT 0,
  "records_new" INTEGER NOT NULL DEFAULT 0,
  "records_updated" INTEGER NOT NULL DEFAULT 0,
  "records_deleted" INTEGER NOT NULL DEFAULT 0,
  "records_failed" INTEGER NOT NULL DEFAULT 0,
  "started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "error_message" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "sync_jobs_company_id_status_idx" ON "sync_jobs"("company_id","status");

CREATE TABLE IF NOT EXISTS "sync_logs" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "sync_job_id" UUID NOT NULL REFERENCES "sync_jobs"("id") ON DELETE CASCADE,
  "data_source_id" UUID NOT NULL REFERENCES "google_data_sources"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "level" VARCHAR(16) NOT NULL DEFAULT 'INFO',
  "row_number" INTEGER,
  "source_key" VARCHAR(160),
  "message" TEXT NOT NULL,
  "raw_payload" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sync_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "source_records" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "data_source_id" UUID NOT NULL REFERENCES "google_data_sources"("id") ON DELETE CASCADE,
  "worksheet_id" UUID NOT NULL REFERENCES "worksheets"("id") ON DELETE CASCADE,
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "source_row_id" VARCHAR(180) NOT NULL,
  "row_number" INTEGER NOT NULL,
  "row_hash" VARCHAR(64) NOT NULL,
  "raw_data" JSONB NOT NULL,
  "target_table" VARCHAR(40) NOT NULL,
  "target_record_id" UUID,
  "status" VARCHAR(20) NOT NULL DEFAULT 'active',
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "source_records_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "source_records_worksheet_id_source_row_id_key" ON "source_records"("worksheet_id","source_row_id");

CREATE TABLE IF NOT EXISTS "parties" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "name" VARCHAR(160) NOT NULL,
  "party_type" VARCHAR(30) NOT NULL DEFAULT 'Both',
  "gstin" VARCHAR(20),
  "city" VARCHAR(80),
  "credit_days" INTEGER NOT NULL DEFAULT 45,
  "interest_rate" DECIMAL(5,2) NOT NULL DEFAULT 15.0,
  "contact_phone" VARCHAR(30),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "parties_company_id_name_key" ON "parties"("company_id","name");

CREATE TABLE IF NOT EXISTS "purchase_bills" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "firm_id" UUID REFERENCES "firms"("id") ON DELETE SET NULL,
  "financial_year_id" UUID REFERENCES "financial_years"("id") ON DELETE SET NULL,
  "party_id" UUID REFERENCES "parties"("id") ON DELETE SET NULL,
  "bill_number" VARCHAR(80) NOT NULL,
  "bill_date" DATE NOT NULL,
  "due_date" DATE,
  "party_name" VARCHAR(160) NOT NULL,
  "quality_name" VARCHAR(140) NOT NULL DEFAULT 'Standard Yarn/Grey',
  "quantity" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "unit" VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
  "rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "gst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "paid_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "pending_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "status" VARCHAR(24) NOT NULL DEFAULT 'Pending',
  "source_row_key" VARCHAR(180),
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "purchase_bills_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "sales_bills" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "firm_id" UUID REFERENCES "firms"("id") ON DELETE SET NULL,
  "financial_year_id" UUID REFERENCES "financial_years"("id") ON DELETE SET NULL,
  "party_id" UUID REFERENCES "parties"("id") ON DELETE SET NULL,
  "bill_number" VARCHAR(80) NOT NULL,
  "bill_date" DATE NOT NULL,
  "due_date" DATE,
  "party_name" VARCHAR(160) NOT NULL,
  "quality_name" VARCHAR(140) NOT NULL DEFAULT 'Standard Fabric',
  "quantity" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "unit" VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
  "rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "taxable_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "gst_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "received_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "pending_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  "status" VARCHAR(24) NOT NULL DEFAULT 'Pending',
  "source_row_key" VARCHAR(180),
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sales_bills_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "payments" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "party_id" UUID REFERENCES "parties"("id") ON DELETE SET NULL,
  "purchase_bill_id" UUID REFERENCES "purchase_bills"("id") ON DELETE SET NULL,
  "sales_bill_id" UUID REFERENCES "sales_bills"("id") ON DELETE SET NULL,
  "payment_date" DATE NOT NULL,
  "payment_type" VARCHAR(20) NOT NULL,
  "amount" DECIMAL(15,2) NOT NULL,
  "payment_mode" VARCHAR(40) NOT NULL DEFAULT 'NEFT/RTGS',
  "reference_no" VARCHAR(80),
  "source_row_key" VARCHAR(180),
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "production_entries" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "firm_id" UUID REFERENCES "firms"("id") ON DELETE SET NULL,
  "financial_year_id" UUID REFERENCES "financial_years"("id") ON DELETE SET NULL,
  "log_date" DATE NOT NULL,
  "machine_code" VARCHAR(40) NOT NULL,
  "machine_type" VARCHAR(60) NOT NULL DEFAULT 'Loom',
  "quality_name" VARCHAR(140) NOT NULL,
  "target_qty" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "actual_qty" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "unit" VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
  "efficiency_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "shift" VARCHAR(20) NOT NULL DEFAULT 'Day/Night',
  "source_row_key" VARCHAR(180),
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "production_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "employees" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "firm_id" UUID REFERENCES "firms"("id") ON DELETE SET NULL,
  "emp_code" VARCHAR(30) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "department" VARCHAR(60) NOT NULL,
  "designation" VARCHAR(80),
  "base_salary" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Active',
  "joined_date" DATE,
  CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "employees_company_id_emp_code_key" ON "employees"("company_id","emp_code");

CREATE TABLE IF NOT EXISTS "payroll_entries" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "employee_id" UUID NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "financial_year_id" UUID REFERENCES "financial_years"("id") ON DELETE SET NULL,
  "payroll_month" VARCHAR(16) NOT NULL,
  "gross_salary" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "deductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "net_salary" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paid_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "pending_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "status" VARCHAR(20) NOT NULL DEFAULT 'Pending',
  "source_row_key" VARCHAR(180),
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "payroll_entries_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "saved_reports" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "name" VARCHAR(150) NOT NULL,
  "dataset" VARCHAR(40) NOT NULL,
  "config" JSONB NOT NULL,
  "created_by" VARCHAR(100) NOT NULL DEFAULT 'Admin',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "saved_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "audit_logs" (
  "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
  "company_id" UUID REFERENCES "companies"("id") ON DELETE SET NULL,
  "user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
  "user_email" VARCHAR(160) NOT NULL,
  "action" VARCHAR(80) NOT NULL,
  "resource" VARCHAR(120) NOT NULL,
  "company_name" VARCHAR(160),
  "details" TEXT,
  "ip_address" VARCHAR(45),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
