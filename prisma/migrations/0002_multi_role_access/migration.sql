-- Migration: Multi-Role Access (MainAdmin, Owner, Manager, Accountant), Company Join Codes, Firm Scoping & Module Permissions

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "access_code" VARCHAR(32);
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "owner_id" UUID;
CREATE UNIQUE INDEX IF NOT EXISTS "companies_access_code_key" ON "companies"("access_code");

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "login_type" VARCHAR(30) NOT NULL DEFAULT 'MainAdmin';

ALTER TABLE "user_company_access" ADD COLUMN IF NOT EXISTS "firm_ids" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "user_company_access" ADD COLUMN IF NOT EXISTS "module_permissions" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "user_company_access" ADD COLUMN IF NOT EXISTS "status" VARCHAR(20) NOT NULL DEFAULT 'Active';
ALTER TABLE "user_company_access" ADD COLUMN IF NOT EXISTS "granted_by_user_id" UUID;
ALTER TABLE "user_company_access" ADD COLUMN IF NOT EXISTS "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
