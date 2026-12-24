-- Migration: Group / Company / Sub-Company Hierarchy

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "company_type" VARCHAR(24) NOT NULL DEFAULT 'Company';
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "parent_company_id" UUID REFERENCES "companies"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "companies_parent_company_id_idx" ON "companies"("parent_company_id");
