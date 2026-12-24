-- Migration: Company Registered Address Field

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "address" TEXT;
