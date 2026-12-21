-- ============================================================================
-- TexCore ERP — Starter Seed Data for PostgreSQL / Supabase
-- Run supabase/schema.sql first, then execute this file in Supabase SQL Editor.
-- ============================================================================

INSERT INTO erp_settings (id, company_name, plant_location, default_currency, default_length_unit, default_weight_unit)
VALUES ('default', 'TexCore Integrated Textiles', 'Unit 01 — Apparel & Fabric Park', 'USD', 'meters', 'kg')
ON CONFLICT (id) DO NOTHING;

INSERT INTO machines (id, code, name, stage, machine_type, status, shift, operator_name, rpm_or_speed, target_output_meters, actual_output_meters, efficiency, downtime_reason)
VALUES
  ('m-1', 'RF-01', 'Ring Frame Line 01', 'spinning', 'Ring Frame', 'running', 'A', 'Ramesh Patel', 18500, 2400, 2210, 92.1, NULL),
  ('m-2', 'CW-04', 'Auto Cone Winder 04', 'spinning', 'Auto Cone Winder', 'running', 'A', 'Sanjay Verma', 1620, 1800, 1640, 91.1, NULL),
  ('m-3', 'AJL-12', 'Air-Jet Loom 12 (Picanol)', 'weaving', 'Air-Jet Loom', 'running', 'A', 'Meera Nair', 920, 1450, 1318, 90.9, NULL),
  ('m-4', 'AJL-15', 'Air-Jet Loom 15 (Toyota)', 'weaving', 'Air-Jet Loom', 'stopped', 'A', 'Vikram Shah', 0, 1450, 620, 42.8, 'Warp end breakage — beam knot in progress'),
  ('m-5', 'CK-03', 'Circular Knitting 03', 'weaving', 'Circular Knitting', 'running', 'B', 'Kiran Desai', 28, 980, 874, 89.2, NULL),
  ('m-6', 'JET-02', 'HTHP Jet Dyeing Vessel 02', 'dyeing', 'HTHP Jet Dyeing', 'running', 'A', 'Arjun Rao', 130, 3200, 2890, 90.3, NULL),
  ('m-7', 'STN-01', '8-Chamber Stenter Range', 'dyeing', 'Stenter Range', 'maintenance', 'A', 'Deepak Joshi', 0, 4200, 1950, 46.4, 'Scheduled burner nozzle calibration'),
  ('m-8', 'EMB-02', '12-Head Embroidery Line', 'garmenting', 'Multi-Head Embroidery', 'running', 'A', 'Ananya Roy', 1050, 640, 595, 93.0, NULL),
  ('m-9', 'CMT-07', 'Lockstitch Assembly Line 07', 'garmenting', 'Lockstitch Line', 'running', 'A', 'Priya Menon', 4200, 850, 742, 87.3, NULL),
  ('m-10', 'INS-01', '4-Point Inspection Table 01', 'dispatch', '4-Point Inspection', 'running', 'A', 'Neha Kulkarni', 42, 3600, 3340, 92.8, NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO suppliers (id, code, name, category, country, contact_email, lead_time_days, quality_rating, currency)
VALUES
  ('sup-1', 'SUP-001', 'Apex Spinning Mills', 'Cotton & Blended Yarns', 'India', 'orders@apexspinning.example', 7, 4.8, 'INR'),
  ('sup-2', 'SUP-002', 'ChromaChem Industrial', 'Dyes, Auxiliaries & Enzymes', 'Germany', 'sales@chromachem.example', 14, 4.9, 'EUR'),
  ('sup-3', 'SUP-003', 'EcoThread Fibers', 'Recycled Polyester & Spandex', 'China', 'export@ecothread.example', 18, 4.5, 'USD')
ON CONFLICT (id) DO NOTHING;
