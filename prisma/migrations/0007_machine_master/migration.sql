CREATE TABLE IF NOT EXISTS machines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  firm_id UUID REFERENCES firms(id) ON DELETE SET NULL,
  machine_no VARCHAR(40) NOT NULL,
  machine_name VARCHAR(120),
  machine_type VARCHAR(60) NOT NULL DEFAULT 'Airjet Loom',
  target_qty DECIMAL(12,2) NOT NULL DEFAULT 0,
  unit VARCHAR(20) NOT NULL DEFAULT 'Mtrs',
  status VARCHAR(20) NOT NULL DEFAULT 'Active',
  remark TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, machine_no)
);
CREATE INDEX IF NOT EXISTS idx_machines_company_id ON machines(company_id);
