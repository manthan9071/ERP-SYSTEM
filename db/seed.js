const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const uuid = () => crypto.randomUUID();

function buildSeedData() {
  const companies = [
    {
      id: 'comp-mfp',
      code: 'MFP',
      name: 'Maruti Fab Pvt. Ltd.',
      gstin: '24AABCM4821K1Z5',
      pan: 'AABCM4821K',
      city: 'Surat',
      state: 'Gujarat',
      base_currency: 'INR',
      status: 'Active',
      created_at: '2024-04-01T09:00:00Z'
    },
    {
      id: 'comp-sgdp',
      code: 'SGDP',
      name: 'Shree Ganesh Dyeing & Prints',
      gstin: '24AAECS9104M1Z8',
      pan: 'AAECS9104M',
      city: 'Palsana, Surat',
      state: 'Gujarat',
      base_currency: 'INR',
      status: 'Active',
      created_at: '2024-04-01T09:00:00Z'
    },
    {
      id: 'comp-ntf',
      code: 'NTF',
      name: 'Navkar Tex Fab LLP',
      gstin: '27AADFN3319P1Z2',
      pan: 'AADFN3319P',
      city: 'Bhiwandi',
      state: 'Maharashtra',
      base_currency: 'INR',
      status: 'Active',
      created_at: '2024-04-01T09:00:00Z'
    },
    {
      id: 'comp-ksl',
      code: 'KSL',
      name: 'Kaveri Synthetics Ltd.',
      gstin: '24AAACK7742B1Z9',
      pan: 'AAACK7742B',
      city: 'Ahmedabad',
      state: 'Gujarat',
      base_currency: 'INR',
      status: 'Active',
      created_at: '2024-04-01T09:00:00Z'
    }
  ];

  const firms = [
    { id: 'firm-mfp-1', company_id: 'comp-mfp', code: 'MFP-WV1', name: 'Maruti Weaving Unit 1', firm_type: 'Weaving', gstin: '24AABCM4821K1Z5', location: 'Sachin GIDC, Surat', status: 'Active' },
    { id: 'firm-mfp-2', company_id: 'comp-mfp', code: 'MFP-TRD', name: 'Maruti Grey Trading', firm_type: 'Trading', gstin: '24AABCM4821K2Z4', location: 'Ring Road, Surat', status: 'Active' },
    { id: 'firm-sgdp-1', company_id: 'comp-sgdp', code: 'SGDP-DY', name: 'Ganesh Dyeing House', firm_type: 'Dyeing', gstin: '24AAECS9104M1Z8', location: 'Palsana GIDC, Surat', status: 'Active' },
    { id: 'firm-sgdp-2', company_id: 'comp-sgdp', code: 'SGDP-PR', name: 'Ganesh Digital Prints', firm_type: 'Processing', gstin: '24AAECS9104M1Z8', location: 'Kadodara, Surat', status: 'Active' },
    { id: 'firm-ntf-1', company_id: 'comp-ntf', code: 'NTF-SUT', name: 'Navkar Suiting Division', firm_type: 'Weaving', gstin: '27AADFN3319P1Z2', location: 'Bhiwandi, Thane', status: 'Active' },
    { id: 'firm-ntf-2', company_id: 'comp-ntf', code: 'NTF-YRN', name: 'Navkar Yarn Hub', firm_type: 'Trading', gstin: '27AADFN3319P1Z2', location: 'Kalbadevi, Mumbai', status: 'Active' },
    { id: 'firm-ksl-1', company_id: 'comp-ksl', code: 'KSL-SPN', name: 'Kaveri Spinning Mill', firm_type: 'Spinning', gstin: '24AAACK7742B1Z9', location: 'Naroda GIDC, Ahmedabad', status: 'Active' },
    { id: 'firm-ksl-2', company_id: 'comp-ksl', code: 'KSL-EXP', name: 'Kaveri Export House', firm_type: 'Trading', gstin: '24AAACK7742B1Z9', location: 'CG Road, Ahmedabad', status: 'Active' }
  ];

  const parties = [
    { id: 'pty-1', company_id: 'comp-mfp', name: 'Vardhman Threads Ltd.', party_type: 'Supplier', gstin: '03AAACV1234A1Z1', city: 'Ludhiana', credit_days: 30, interest_rate: 15, contact_phone: '+91 98250 11201' },
    { id: 'pty-2', company_id: 'comp-mfp', name: 'Mahalaxmi Yarn Agency', party_type: 'Supplier', gstin: '24AABCM8821D1Z3', city: 'Surat', credit_days: 45, interest_rate: 15, contact_phone: '+91 98251 22410' },
    { id: 'pty-3', company_id: 'comp-sgdp', name: 'ColorChem Dyes & Auxiliaries', party_type: 'Supplier', gstin: '24AAACC5541E1Z7', city: 'Ankleshwar', credit_days: 45, interest_rate: 18, contact_phone: '+91 98980 45123' },
    { id: 'pty-4', company_id: 'comp-ntf', name: 'Alok Polyesters Ltd.', party_type: 'Supplier', gstin: '24AAACA6612G1Z2', city: 'Silvassa', credit_days: 30, interest_rate: 15, contact_phone: '+91 98201 77412' },
    { id: 'pty-5', company_id: 'comp-ksl', name: 'Gujarat Cotton Ginners', party_type: 'Supplier', gstin: '24AABCG3129H1Z6', city: 'Rajkot', credit_days: 30, interest_rate: 12, contact_phone: '+91 98791 33409' },
    { id: 'pty-6', company_id: 'comp-mfp', name: 'Siddharth Apparels Pvt. Ltd.', party_type: 'Customer', gstin: '27AAACS4421J1Z4', city: 'Mumbai', credit_days: 45, interest_rate: 15, contact_phone: '+91 98204 51200' },
    { id: 'pty-7', company_id: 'comp-sgdp', name: 'Panchvati Sarees & Dress', party_type: 'Customer', gstin: '24AABCP9012K1Z8', city: 'Surat', credit_days: 60, interest_rate: 18, contact_phone: '+91 98253 90011' },
    { id: 'pty-8', company_id: 'comp-ntf', name: 'Kothari Menswear Co.', party_type: 'Customer', gstin: '27AAACK7731L1Z5', city: 'Pune', credit_days: 45, interest_rate: 15, contact_phone: '+91 98220 81344' },
    { id: 'pty-9', company_id: 'comp-ksl', name: 'Arvind Fashion Sourcing', party_type: 'Customer', gstin: '24AAACA2289M1Z1', city: 'Ahmedabad', credit_days: 30, interest_rate: 12, contact_phone: '+91 98240 61290' },
    { id: 'pty-10', company_id: 'comp-mfp', name: 'Ambika Silk & Synthetics', party_type: 'Both', gstin: '24AABCA6190N1Z3', city: 'Surat', credit_days: 45, interest_rate: 15, contact_phone: '+91 98252 44120' },
    { id: 'pty-11', company_id: 'comp-sgdp', name: 'Jainam Ethnic Exports', party_type: 'Customer', gstin: '07AAACJ8192P1Z9', city: 'New Delhi', credit_days: 60, interest_rate: 18, contact_phone: '+91 98111 72019' },
    { id: 'pty-12', company_id: 'comp-ntf', name: 'Mehta Suiting Emporium', party_type: 'Customer', gstin: '27AABCM1029Q1Z7', city: 'Nagpur', credit_days: 45, interest_rate: 15, contact_phone: '+91 98230 98211' }
  ];

  // Deterministic pseudo-random generator for consistent, realistic data
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (min, max) => Math.round(min + rand() * (max - min));

  const qualitiesByCompany = {
    'comp-mfp': ['60x60 Cotton Cambric', 'PC Poplin 44"', 'Dobby Shirting 58"', '40s Combed Grey'],
    'comp-sgdp': ['Polyester Georgette 44"', 'Rayon 14kg Dyed', 'Viscose Crepe Print', 'Chiffon Digital'],
    'comp-ntf': ['TR Suiting Twill', 'PV Blazer Check', 'Lyocell Twill 58"', '30s Polyester Yarn'],
    'comp-ksl': ['30s Combed Cotton Yarn', '40s PC Blended Yarn', '20s Carded Open End', 'Micro Filament FDY']
  };

  const suppliers = parties.filter((p) => p.party_type === 'Supplier' || p.party_type === 'Both');
  const customers = parties.filter((p) => p.party_type === 'Customer' || p.party_type === 'Both');

  // Generate Transactions for FY 2026-27 (Apr 2026 - Dec 2026) and FY 2025-26 (Apr 2025 - Mar 2026)
  const transactions = [];
  const fyConfigs = [
    {
      fy: '2026-27',
      months: [
        { ym: '2026-04', days: 30, factor: 0.92 },
        { ym: '2026-05', days: 31, factor: 0.96 },
        { ym: '2026-06', days: 30, factor: 1.02 },
        { ym: '2026-07', days: 31, factor: 0.98 },
        { ym: '2026-08', days: 31, factor: 1.08 },
        { ym: '2026-09', days: 30, factor: 1.15 },
        { ym: '2026-10', days: 31, factor: 1.24 }, // Diwali festival demand
        { ym: '2026-11', days: 30, factor: 1.12 },
        { ym: '2026-12', days: 6, factor: 0.45 } // Current month up to Dec 6, 2026
      ]
    },
    {
      fy: '2025-26',
      months: [
        { ym: '2025-04', days: 30, factor: 0.82 },
        { ym: '2025-05', days: 31, factor: 0.85 },
        { ym: '2025-06', days: 30, factor: 0.88 },
        { ym: '2025-07', days: 31, factor: 0.84 },
        { ym: '2025-08', days: 31, factor: 0.93 },
        { ym: '2025-09', days: 30, factor: 0.99 },
        { ym: '2025-10', days: 31, factor: 1.07 },
        { ym: '2025-11', days: 30, factor: 0.97 },
        { ym: '2025-12', days: 31, factor: 1.01 },
        { ym: '2026-01', days: 31, factor: 0.95 },
        { ym: '2026-02', days: 28, factor: 0.91 },
        { ym: '2026-03', days: 31, factor: 1.05 }
      ]
    }
  ];

  const todayRef = new Date('2026-12-06T00:00:00Z');
  let billCounter = 1001;

  for (const fyCfg of fyConfigs) {
    for (const m of fyCfg.months) {
      for (const comp of companies) {
        const compFirms = firms.filter((f) => f.company_id === comp.id);
        // 1-2 Purchase bills and 1-2 Sales bills per company per month
        const entriesPerMonth = m.ym === '2026-12' ? ['Purchase', 'Sales'] : ['Purchase', 'Purchase', 'Sales', 'Sales'];

        for (const txType of entriesPerMonth) {
          const firm = pick(compFirms);
          const party = txType === 'Purchase' ? pick(suppliers) : pick(customers);
          const quality = pick(qualitiesByCompany[comp.id]);
          const day = String(between(1, m.days)).padStart(2, '0');
          const txDateStr = `${m.ym}-${day}`;
          const txDate = new Date(`${txDateStr}T00:00:00Z`);
          const dueDate = new Date(txDate.getTime() + (party.credit_days || 45) * 86400000);
          const dueDateStr = dueDate.toISOString().slice(0, 10);

          const isYarn = quality.includes('Yarn') || quality.includes('FDY');
          const unit = isYarn ? 'Kgs' : 'Mtrs';
          const qty = isYarn ? between(1800, 6500) : between(3500, 16000);
          const baseRate = isYarn ? between(185, 295) : between(68, 165);
          const markup = txType === 'Sales' ? 1.18 : 1.0;
          const rate = Math.round(baseRate * markup);
          const taxable = Math.round(qty * rate * m.factor);
          const gst = Math.round(taxable * 0.05); // 5% GST on textiles
          const total = taxable + gst;

          // Payment progression based on age relative to 2026-12-06
          const ageDays = Math.floor((todayRef - txDate) / 86400000);
          let paid = total;
          let status = 'Paid';

          if (fyCfg.fy === '2026-27') {
            if (ageDays <= 25) {
              const r = rand();
              if (r < 0.45) {
                paid = 0;
                status = 'Pending';
              } else if (r < 0.8) {
                paid = Math.round(total * (0.3 + rand() * 0.4));
                status = 'Partial';
              } else {
                paid = total;
                status = 'Paid';
              }
            } else if (ageDays <= 75) {
              const r = rand();
              if (r < 0.25) {
                paid = 0;
                status = dueDate < todayRef ? 'Overdue' : 'Pending';
              } else if (r < 0.65) {
                paid = Math.round(total * (0.4 + rand() * 0.45));
                status = dueDate < todayRef ? 'Overdue' : 'Partial';
              } else {
                paid = total;
                status = 'Paid';
              }
            } else {
              const r = rand();
              if (r < 0.14) {
                paid = Math.round(total * 0.4);
                status = 'Overdue';
              } else if (r < 0.22) {
                paid = 0;
                status = 'Overdue';
              } else {
                paid = total;
                status = 'Paid';
              }
            }
          } else {
            // FY 2025-26 mostly settled, tiny 5% overdue carryforward
            if (rand() < 0.05) {
              paid = Math.round(total * 0.6);
              status = 'Overdue';
            }
          }

          const pending = Math.max(0, total - paid);
          const prefix = txType === 'Purchase' ? 'PUR' : 'INV';
          const billNumber = `${comp.code}-${prefix}-${fyCfg.fy.slice(2, 4)}${fyCfg.fy.slice(5, 7)}-${billCounter++}`;

          transactions.push({
            id: uuid(),
            bill_number: billNumber,
            transaction_date: txDateStr,
            financial_year: fyCfg.fy,
            company_id: comp.id,
            firm_id: firm.id,
            party_id: party.id,
            party_name: party.name,
            transaction_type: txType,
            quality_name: quality,
            quantity: qty,
            unit,
            rate,
            taxable_amount: taxable,
            gst_amount: gst,
            total_amount: total,
            paid_amount: paid,
            pending_amount: pending,
            due_date: dueDateStr,
            status
          });
        }
      }
    }
  }

  // Production Logs
  const machines = [
    { company_id: 'comp-mfp', firm_id: 'firm-mfp-1', code: 'AJ-01', type: 'Airjet Loom', unit: 'Mtrs', target: 42000 },
    { company_id: 'comp-mfp', firm_id: 'firm-mfp-1', code: 'AJ-02', type: 'Airjet Loom', unit: 'Mtrs', target: 44000 },
    { company_id: 'comp-mfp', firm_id: 'firm-mfp-1', code: 'RP-01', type: 'Rapier Loom', unit: 'Mtrs', target: 28000 },
    { company_id: 'comp-sgdp', firm_id: 'firm-sgdp-1', code: 'ST-01', type: 'Stenter Machine', unit: 'Mtrs', target: 68000 },
    { company_id: 'comp-sgdp', firm_id: 'firm-sgdp-2', code: 'DP-01', type: 'Digital Printer', unit: 'Mtrs', target: 32000 },
    { company_id: 'comp-ntf', firm_id: 'firm-ntf-1', code: 'RP-04', type: 'Rapier Loom', unit: 'Mtrs', target: 36000 },
    { company_id: 'comp-ntf', firm_id: 'firm-ntf-1', code: 'WJ-01', type: 'Waterjet Loom', unit: 'Mtrs', target: 48000 },
    { company_id: 'comp-ksl', firm_id: 'firm-ksl-1', code: 'RF-01', type: 'Ring Frame', unit: 'Kgs', target: 26000 },
    { company_id: 'comp-ksl', firm_id: 'firm-ksl-1', code: 'OE-02', type: 'Open End Rotor', unit: 'Kgs', target: 31000 }
  ];

  const production_logs = [];
  for (const fyCfg of fyConfigs) {
    for (const m of fyCfg.months) {
      const mFactor = m.ym === '2026-12' ? 0.25 : 1.0;
      for (const mach of machines) {
        const eff = Number((82 + rand() * 14).toFixed(1));
        const target = Math.round(mach.target * mFactor);
        const actual = Math.round(target * (eff / 100));
        production_logs.push({
          id: uuid(),
          log_date: `${m.ym}-15`,
          financial_year: fyCfg.fy,
          company_id: mach.company_id,
          firm_id: mach.firm_id,
          machine_code: mach.code,
          machine_type: mach.type,
          quality_name: pick(qualitiesByCompany[mach.company_id]),
          target_qty: target,
          actual_qty: actual,
          unit: mach.unit,
          efficiency_pct: eff,
          shift: 'Day/Night'
        });
      }
    }
  }

  // Financial Ledger Entries (Operating expenses, interest, direct revenue/other income)
  const financial_entries = [];
  const expenseCategories = [
    { cat: 'Power & Fuel', base: 340000 },
    { cat: 'Dyeing & Sizing Chemicals', base: 290000 },
    { cat: 'Factory Wages & Jobwork', base: 420000 },
    { cat: 'Logistics & Freight', base: 145000 },
    { cat: 'Interest Expense', base: 95000 },
    { cat: 'Admin & Overheads', base: 165000 }
  ];

  for (const fyCfg of fyConfigs) {
    for (const m of fyCfg.months) {
      const mFactor = m.ym === '2026-12' ? 0.35 : m.factor;
      for (const comp of companies) {
        for (const exp of expenseCategories) {
          financial_entries.push({
            id: uuid(),
            entry_date: `${m.ym}-20`,
            financial_year: fyCfg.fy,
            company_id: comp.id,
            firm_id: firms.find((f) => f.company_id === comp.id).id,
            category: exp.cat,
            entry_type: 'Expense',
            description: `${exp.cat} for ${m.ym}`,
            amount: Math.round(exp.base * mFactor * (0.85 + rand() * 0.3)),
            payment_mode: 'Bank Transfer'
          });
        }
        // Interest Income / Jobwork Income
        financial_entries.push({
          id: uuid(),
          entry_date: `${m.ym}-25`,
          financial_year: fyCfg.fy,
          company_id: comp.id,
          firm_id: firms.find((f) => f.company_id === comp.id).id,
          category: 'Jobwork & Interest Income',
          entry_type: 'Income',
          description: `Processing jobwork & overdue interest recovery (${m.ym})`,
          amount: Math.round(180000 * mFactor * (0.85 + rand() * 0.35)),
          payment_mode: 'NEFT/RTGS'
        });
      }
    }
  }

  // Employees & Payroll
  const empTemplates = [
    { name: 'Rajeshbhai Patel', dept: 'Weaving', desig: 'Master Weaver', sal: 42000, comp: 'comp-mfp' },
    { name: 'Suresh Kumar Sharma', dept: 'Weaving', desig: 'Loom Supervisor', sal: 32000, comp: 'comp-mfp' },
    { name: 'Kiran Desai', dept: 'Accounts', desig: 'Senior Accountant', sal: 38000, comp: 'comp-mfp' },
    { name: 'Mahesh Prajapati', dept: 'Quality Control', desig: 'Grey Checker', sal: 24000, comp: 'comp-mfp' },
    { name: 'Nitin Chauhan', dept: 'Dyeing', desig: 'Dyeing Master', sal: 52000, comp: 'comp-sgdp' },
    { name: 'Prakash Solanki', dept: 'Finishing', desig: 'Stenter Operator', sal: 28000, comp: 'comp-sgdp' },
    { name: 'Bhavesh Tailor', dept: 'Quality Control', desig: 'Shade Matching Lead', sal: 34000, comp: 'comp-sgdp' },
    { name: 'Anita Verma', dept: 'Accounts', desig: 'GST & Billing Exec', sal: 29000, comp: 'comp-sgdp' },
    { name: 'Vikram Joshi', dept: 'Sales', desig: 'Regional Sales Head', sal: 58000, comp: 'comp-ntf' },
    { name: 'Dinesh Yadav', dept: 'Weaving', desig: 'Shift Incharge', sal: 31000, comp: 'comp-ntf' },
    { name: 'Ramesh Nair', dept: 'Admin', desig: 'Plant Admin', sal: 35000, comp: 'comp-ntf' },
    { name: 'Harshad Mehta', dept: 'Accounts', desig: 'Finance Controller', sal: 62000, comp: 'comp-ntf' },
    { name: 'Ashok Parmar', dept: 'Spinning', desig: 'Spinning Master', sal: 48000, comp: 'comp-ksl' },
    { name: 'Sanjay Rathod', dept: 'Finishing', desig: 'Winding Supervisor', sal: 27000, comp: 'comp-ksl' },
    { name: 'Meenal Shah', dept: 'Sales', desig: 'Export Coordinator', sal: 44000, comp: 'comp-ksl' },
    { name: 'Paresh Gohil', dept: 'Quality Control', desig: 'Yarn Lab Analyst', sal: 33000, comp: 'comp-ksl' }
  ];

  const employees = empTemplates.map((e, i) => ({
    id: `emp-${i + 1}`,
    emp_code: `EMP-${101 + i}`,
    name: e.name,
    company_id: e.comp,
    firm_id: firms.find((f) => f.company_id === e.comp).id,
    department: e.dept,
    designation: e.desig,
    base_salary: e.sal,
    status: 'Active',
    joined_date: '2023-06-15'
  }));

  const payroll_records = [];
  const payrollMonths = [
    { fy: '2026-27', ym: '2026-09', status: 'Paid' },
    { fy: '2026-27', ym: '2026-10', status: 'Paid' },
    { fy: '2026-27', ym: '2026-11', status: 'Mixed' },
    { fy: '2025-26', ym: '2026-03', status: 'Paid' }
  ];

  for (const pm of payrollMonths) {
    for (const emp of employees) {
      const deductions = Math.round(emp.base_salary * 0.06); // PF/PT
      const net = emp.base_salary - deductions;
      let paid = net;
      let status = 'Paid';
      if (pm.status === 'Mixed') {
        const r = rand();
        if (r < 0.2) {
          paid = 0;
          status = 'Pending';
        } else if (r < 0.35) {
          paid = Math.round(net * 0.5);
          status = 'Partial';
        }
      }
      payroll_records.push({
        id: uuid(),
        employee_id: emp.id,
        employee_name: emp.name,
        emp_code: emp.emp_code,
        department: emp.dept,
        company_id: emp.company_id,
        payroll_month: pm.ym,
        financial_year: pm.fy,
        gross_salary: emp.base_salary,
        deductions,
        net_salary: net,
        paid_amount: paid,
        pending_amount: net - paid,
        status
      });
    }
  }

  // Google Sheets Connections
  const sheet_connections = [
    {
      id: 'sheet-1',
      company_id: 'comp-mfp',
      firm_id: 'firm-mfp-1',
      google_account: 'finance@marutifab.in',
      spreadsheet_id: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
      spreadsheet_name: 'MFP_Sales_Purchase_FY26_27',
      spreadsheet_url: 'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit',
      data_category: 'Sales',
      worksheets: ['Sales_Register', 'Purchase_Register', 'Party_Master'],
      selected_worksheet: 'Sales_Register',
      column_mapping: {
        'Bill No': 'bill_number',
        'Bill Date': 'transaction_date',
        'Buyer Name': 'party_name',
        'Quality': 'quality_name',
        'Meters': 'quantity',
        'Rate': 'rate',
        'Total Bill': 'total_amount',
        'Received': 'paid_amount'
      },
      sync_schedule: 'Hourly',
      auto_sync: true,
      status: 'Connected',
      last_sync_at: '2026-12-06T10:45:00Z',
      next_sync_at: '2026-12-06T11:45:00Z',
      total_records: 1420
    },
    {
      id: 'sheet-2',
      company_id: 'comp-sgdp',
      firm_id: 'firm-sgdp-1',
      google_account: 'accounts@shreeganeshprints.com',
      spreadsheet_id: '19xKmLqP2vT8wR3yN7zM4kL0qW5eRtYuIoPaSdFgHjKl',
      spreadsheet_name: 'SGDP_Dyeing_Production_Logs',
      spreadsheet_url: 'https://docs.google.com/spreadsheets/d/19xKmLqP2vT8wR3yN7zM4kL0qW5eRtYuIoPaSdFgHjKl/edit',
      data_category: 'Production',
      worksheets: ['Daily_Stenter', 'Digital_Print_Output', 'Efficiency'],
      selected_worksheet: 'Daily_Stenter',
      column_mapping: {
        'Date': 'log_date',
        'Machine ID': 'machine_code',
        'Fabric Quality': 'quality_name',
        'Target Mtrs': 'target_qty',
        'Actual Mtrs': 'actual_qty',
        'Efficiency %': 'efficiency_pct'
      },
      sync_schedule: '15m',
      auto_sync: true,
      status: 'Connected',
      last_sync_at: '2026-12-06T11:15:00Z',
      next_sync_at: '2026-12-06T11:30:00Z',
      total_records: 860
    },
    {
      id: 'sheet-3',
      company_id: 'comp-ntf',
      firm_id: 'firm-ntf-1',
      google_account: 'ops@navkartexfab.in',
      spreadsheet_id: '14zQpWxC9vB2nM7kL5jH8gF3dS6aQwErTyUiOpAsDfGh',
      spreadsheet_name: 'Navkar_Purchase_Yarn_Ledger',
      spreadsheet_url: 'https://docs.google.com/spreadsheets/d/14zQpWxC9vB2nM7kL5jH8gF3dS6aQwErTyUiOpAsDfGh/edit',
      data_category: 'Purchase',
      worksheets: ['Yarn_Inward', 'Bill_Payments'],
      selected_worksheet: 'Yarn_Inward',
      column_mapping: {
        'Invoice #': 'bill_number',
        'Inv Date': 'transaction_date',
        'Supplier': 'party_name',
        'Yarn Count': 'quality_name',
        'Weight Kg': 'quantity',
        'Net Amount': 'total_amount',
        'Paid': 'paid_amount'
      },
      sync_schedule: 'Hourly',
      auto_sync: true,
      status: 'Syncing',
      last_sync_at: '2026-12-06T10:30:00Z',
      next_sync_at: '2026-12-06T11:30:00Z',
      total_records: 645
    },
    {
      id: 'sheet-4',
      company_id: 'comp-ksl',
      firm_id: 'firm-ksl-1',
      google_account: 'erp@kaverisynthetics.com',
      spreadsheet_id: '17mNbVcXzAsDfGhJkLqWeRtYuIoP1234567890AbCdEf',
      spreadsheet_name: 'Kaveri_Outstanding_Receivables',
      spreadsheet_url: 'https://docs.google.com/spreadsheets/d/17mNbVcXzAsDfGhJkLqWeRtYuIoP1234567890AbCdEf/edit',
      data_category: 'Outstanding',
      worksheets: ['Receivables_Aging', 'Overdue_Followup'],
      selected_worksheet: 'Receivables_Aging',
      column_mapping: {
        'Bill Number': 'bill_number',
        'Date': 'transaction_date',
        'Party': 'party_name',
        'Due Date': 'due_date',
        'Bill Amt': 'total_amount',
        'Balance': 'pending_amount'
      },
      sync_schedule: 'Daily',
      auto_sync: true,
      status: 'Failed',
      last_sync_at: '2026-12-05T18:00:00Z',
      next_sync_at: '2026-12-06T18:00:00Z',
      total_records: 412
    },
    {
      id: 'sheet-5',
      company_id: 'comp-mfp',
      firm_id: 'firm-mfp-2',
      google_account: 'finance@marutifab.in',
      spreadsheet_id: '12aSdFgHjKlQwErTyUiOpZxCvBnM0987654321PqRsTu',
      spreadsheet_name: 'Group_Payroll_Master_Sheet',
      spreadsheet_url: 'https://docs.google.com/spreadsheets/d/12aSdFgHjKlQwErTyUiOpZxCvBnM0987654321PqRsTu/edit',
      data_category: 'Payroll',
      worksheets: ['Nov_2026_Payroll', 'Oct_2026_Payroll'],
      selected_worksheet: 'Nov_2026_Payroll',
      column_mapping: {
        'Emp Code': 'emp_code',
        'Employee Name': 'employee_name',
        'Department': 'department',
        'Gross': 'gross_salary',
        'Net Payable': 'net_salary',
        'Paid': 'paid_amount'
      },
      sync_schedule: 'Daily',
      auto_sync: true,
      status: 'Connected',
      last_sync_at: '2026-12-06T08:00:00Z',
      next_sync_at: '2026-12-07T08:00:00Z',
      total_records: 310
    }
  ];

  const sync_history = [
    { id: uuid(), connection_id: 'sheet-2', company_id: 'comp-sgdp', spreadsheet_name: 'SGDP_Dyeing_Production_Logs', worksheet_name: 'Daily_Stenter', started_at: '2026-12-06T11:15:00Z', completed_at: '2026-12-06T11:15:04Z', duration_ms: 4120, records_imported: 24, records_updated: 8, failed_rows: 0, triggered_by: 'Scheduler', status: 'Success', error_message: null },
    { id: uuid(), connection_id: 'sheet-1', company_id: 'comp-mfp', spreadsheet_name: 'MFP_Sales_Purchase_FY26_27', worksheet_name: 'Sales_Register', started_at: '2026-12-06T10:45:00Z', completed_at: '2026-12-06T10:45:06Z', duration_ms: 5890, records_imported: 42, records_updated: 15, failed_rows: 0, triggered_by: 'Scheduler', status: 'Success', error_message: null },
    { id: uuid(), connection_id: 'sheet-3', company_id: 'comp-ntf', spreadsheet_name: 'Navkar_Purchase_Yarn_Ledger', worksheet_name: 'Yarn_Inward', started_at: '2026-12-06T10:30:00Z', completed_at: '2026-12-06T10:30:03Z', duration_ms: 3210, records_imported: 18, records_updated: 4, failed_rows: 0, triggered_by: 'Manual (R. Patel)', status: 'Success', error_message: null },
    { id: uuid(), connection_id: 'sheet-5', company_id: 'comp-mfp', spreadsheet_name: 'Group_Payroll_Master_Sheet', worksheet_name: 'Nov_2026_Payroll', started_at: '2026-12-06T08:00:00Z', completed_at: '2026-12-06T08:00:05Z', duration_ms: 4950, records_imported: 16, records_updated: 16, failed_rows: 0, triggered_by: 'Scheduler', status: 'Success', error_message: null },
    { id: uuid(), connection_id: 'sheet-4', company_id: 'comp-ksl', spreadsheet_name: 'Kaveri_Outstanding_Receivables', worksheet_name: 'Receivables_Aging', started_at: '2026-12-05T18:00:00Z', completed_at: '2026-12-05T18:00:02Z', duration_ms: 1940, records_imported: 0, records_updated: 0, failed_rows: 3, triggered_by: 'Scheduler', status: 'Failed', error_message: 'Column "Due Date" contained invalid date format on rows 14, 29, 31 (expected YYYY-MM-DD).' },
    { id: uuid(), connection_id: 'sheet-1', company_id: 'comp-mfp', spreadsheet_name: 'MFP_Sales_Purchase_FY26_27', worksheet_name: 'Purchase_Register', started_at: '2026-12-05T14:45:00Z', completed_at: '2026-12-05T14:45:05Z', duration_ms: 5120, records_imported: 31, records_updated: 6, failed_rows: 0, triggered_by: 'Scheduler', status: 'Success', error_message: null }
  ];

  const custom_reports = [
    {
      id: 'rep-1',
      name: 'Company-wise Quarterly Sales & Collection',
      dataset: 'transactions',
      config: {
        columns: ['company_name', 'transaction_type', 'total_amount', 'paid_amount', 'pending_amount'],
        groupBy: 'company_name',
        filterType: 'Sales',
        sortBy: 'total_amount',
        sortDir: 'desc',
        aggregation: 'SUM'
      },
      created_by: 'Rohan Patel',
      created_at: '2026-11-18T11:20:00Z'
    },
    {
      id: 'rep-2',
      name: 'Quality-wise Production Efficiency Summary',
      dataset: 'production',
      config: {
        columns: ['quality_name', 'target_qty', 'actual_qty', 'efficiency_pct'],
        groupBy: 'quality_name',
        filterType: 'ALL',
        sortBy: 'actual_qty',
        sortDir: 'desc',
        aggregation: 'AVG'
      },
      created_by: 'Neha Shah',
      created_at: '2026-11-24T15:10:00Z'
    }
  ];

  const app_users = [
    { id: 'usr-1', name: 'Rohan Patel', email: 'rohan@marutifab.in', role: 'Super Admin', company_scope: ['ALL'], permissions: { dashboard: true, analytics: true, sheets: true, admin: true, export: true }, status: 'Active', last_active_at: '2026-12-06T11:25:00Z' },
    { id: 'usr-2', name: 'Neha Shah', email: 'neha.shah@marutifab.in', role: 'Finance Manager', company_scope: ['comp-mfp', 'comp-sgdp'], permissions: { dashboard: true, analytics: true, sheets: true, admin: false, export: true }, status: 'Active', last_active_at: '2026-12-06T10:12:00Z' },
    { id: 'usr-3', name: 'Amit Kulkarni', email: 'amit@navkartexfab.in', role: 'Plant Analyst', company_scope: ['comp-ntf'], permissions: { dashboard: true, analytics: true, sheets: false, admin: false, export: true }, status: 'Active', last_active_at: '2026-12-05T17:40:00Z' },
    { id: 'usr-4', name: 'Priya Desai', email: 'priya@kaverisynthetics.com', role: 'Viewer', company_scope: ['comp-ksl'], permissions: { dashboard: true, analytics: true, sheets: false, admin: false, export: false }, status: 'Active', last_active_at: '2026-12-04T09:15:00Z' }
  ];

  const audit_logs = [
    { id: uuid(), timestamp: '2026-12-06T11:15:04Z', user_email: 'system@scheduler', action: 'SYNC_COMPLETED', resource: 'SGDP_Dyeing_Production_Logs', company_name: 'Shree Ganesh Dyeing & Prints', details: 'Imported 24 new rows, updated 8 rows in Daily_Stenter', ip_address: '10.0.1.14' },
    { id: uuid(), timestamp: '2026-12-06T10:32:18Z', user_email: 'rohan@marutifab.in', action: 'UPDATED_MAPPING', resource: 'MFP_Sales_Purchase_FY26_27', company_name: 'Maruti Fab Pvt. Ltd.', details: 'Mapped "Received" -> paid_amount on Sales_Register', ip_address: '103.24.88.19' },
    { id: uuid(), timestamp: '2026-12-06T09:45:00Z', user_email: 'neha.shah@marutifab.in', action: 'EXPORTED_EXCEL', resource: 'Party Outstanding Aging', company_name: 'All Companies', details: 'Downloaded outstanding_aging_fy2026_27.xlsx', ip_address: '103.24.88.42' },
    { id: uuid(), timestamp: '2026-12-05T18:00:02Z', user_email: 'system@scheduler', action: 'SYNC_FAILED', resource: 'Kaveri_Outstanding_Receivables', company_name: 'Kaveri Synthetics Ltd.', details: 'Date parsing error in column "Due Date" (3 rows)', ip_address: '10.0.1.14' },
    { id: uuid(), timestamp: '2026-12-05T16:10:41Z', user_email: 'rohan@marutifab.in', action: 'CREATED_REPORT', resource: 'Quality-wise Production Efficiency Summary', company_name: 'All Companies', details: 'Saved custom report definition', ip_address: '103.24.88.19' }
  ];

  const settings = {
    organization_name: 'Maruti Fab Textile Group',
    default_fy: '2026-27',
    currency: 'INR',
    number_format: 'indian', // Lakhs / Crores
    default_interest_rate: 15.0,
    default_credit_days: 45,
    auto_sync_enabled: true,
    sync_retry_limit: 3,
    google_oauth_connected: true,
    google_connected_email: 'finance@marutifab.in',
    fiscal_year_start_month: 4 // April
  };

  return {
    companies,
    firms,
    parties,
    transactions,
    production_logs,
    financial_entries,
    employees,
    payroll_records,
    sheet_connections,
    sync_history,
    custom_reports,
    app_users,
    audit_logs,
    settings
  };
}

if (require.main === module) {
  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const storePath = path.join(dataDir, 'store.json');
  const data = buildSeedData();
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2), 'utf8');
  console.log(`Seeded ${data.transactions.length} transactions, ${data.production_logs.length} production logs, ${data.sheet_connections.length} sheet connections into ${storePath}`);
}

module.exports = { buildSeedData };
