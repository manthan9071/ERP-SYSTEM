# Maruti Group ERP — Google Sheets Summary Hub

A cross-platform **Next.js + React Progressive Web App (PWA)** for **Windows, Mac, Android, and iOS** backed by **Supabase PostgreSQL (`ap-south-1`, Mumbai)** and **year-wise Google Sheets sync**.

No billing or production entry is done inside this software — all **Sales, Purchase, Job Work, and Production** data is pulled from your Google Sheets and displayed as executive summaries with Indian numbering (`₹ Cr` / `₹ L` / `en-IN`).

## Maruti Group Hierarchy
- **Maruti Fab** (4 sub-companies inside its sheet via the `Sub Company` column)
  - Maruti Fab
  - Anjani Fab
  - Anjani Tex
  - Shyam Polycoat
- **Maruti Royal Fabric**
- **Maruti Tex Fab**
- **Maruti Creation**

## Year-Wise Google Sheets Format
Each Main Company has **1 Google Sheet per Financial Year** (e.g. `FY 2024-25`, `FY 2025-26`, `FY 2026-27`) with 4 tabs (names customizable in `/sheets`):
- `Sales`
- `Purchase`
- `Job`
- `Production`

Share each Google Sheet as **"Anyone with the link can view"**, paste its URL into **`/sheets`**, and click **Sync Now**. Download ready-made sample CSV templates directly from the `/sheets` page.

## Pages
- **Group Summary (`/`)** — Consolidated KPIs, 4-company comparison chart, Maruti Fab 4-sub-company breakdown, Indian FY (`Apr`–`Mar`) monthly trend.
- **Sales Summary (`/sales`)** — Read-only synced sales totals, top parties, monthly trend, CSV export.
- **Purchase Summary (`/purchase`)** — Read-only yarn/raw material purchases & suppliers.
- **Job Work Summary (`/job`)** — Read-only job work expenses & processors.
- **Production Summary (`/production`)** — Read-only loom, coating & garment output totals.
- **Google Sheets Sync (`/sheets`)** — Paste year-wise URLs, customize tab names, add financial years, Sync Now / Sync All, sample CSV downloads, sync logs.
- **Companies & Roles (`/settings`)** — Group hierarchy view, Supabase Auth RBAC role management, PWA install instructions.

## Run Locally
```bash
npm install
npm run dev
```
Live server runs with `.env.local` connected to Supabase PostgreSQL (`tzdekpkfaockrydfoxgh`).
