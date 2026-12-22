const bcrypt = require('bcryptjs');
const { initPrisma, getDb } = require('../server/config/prisma');

const DEFAULT_ROLES = [
  {
    name: 'Super Admin',
    description: 'Full access across all companies, data sources, users, and settings',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['sheets', 'read'], ['sheets', 'write'], ['sheets', 'sync'],
      ['mapping', 'read'], ['mapping', 'write'],
      ['companies', 'read'], ['companies', 'write'],
      ['reports', 'read'], ['reports', 'write'], ['reports', 'export'],
      ['users', 'read'], ['users', 'admin'],
      ['settings', 'read'], ['settings', 'admin']
    ]
  },
  {
    name: 'Finance Manager',
    description: 'View analytics, manage Google Sheets/Excel mappings, and export reports',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['sheets', 'read'], ['sheets', 'write'], ['sheets', 'sync'],
      ['mapping', 'read'], ['mapping', 'write'],
      ['companies', 'read'],
      ['reports', 'read'], ['reports', 'write'], ['reports', 'export']
    ]
  },
  {
    name: 'Plant Analyst',
    description: 'Analyze production, purchases, and sales for assigned companies',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['companies', 'read'], ['reports', 'read'], ['reports', 'export']
    ]
  },
  {
    name: 'Viewer',
    description: 'Read-only access to assigned company dashboards',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['companies', 'read'], ['reports', 'read']
    ]
  }
];

async function ensureSeeded(forceAdmin = false) {
  const db = getDb();

  // 1. Roles & Permissions
  const roleMap = {};
  for (const rDef of DEFAULT_ROLES) {
    let role = await db.role.findUnique({ where: { name: rDef.name } });
    if (!role) {
      role = await db.role.create({
        data: { name: rDef.name, description: rDef.description, isSystem: rDef.isSystem }
      });
    }
    roleMap[rDef.name] = role;
    for (const [resource, action] of rDef.permissions) {
      await db.permission.upsert({
        where: { roleId_resource_action: { roleId: role.id, resource, action } },
        create: { roleId: role.id, resource, action },
        update: {}
      });
    }
  }

  // 2. Financial Years
  const fyDefs = [
    { code: '2026-27', label: 'FY 2026-27', startDate: new Date('2026-04-01T00:00:00Z'), endDate: new Date('2027-03-31T23:59:59Z'), isDefault: true, status: 'Active' },
    { code: '2025-26', label: 'FY 2025-26', startDate: new Date('2025-04-01T00:00:00Z'), endDate: new Date('2026-03-31T23:59:59Z'), isDefault: false, status: 'Active' },
    { code: '2024-25', label: 'FY 2024-25', startDate: new Date('2024-04-01T00:00:00Z'), endDate: new Date('2025-03-31T23:59:59Z'), isDefault: false, status: 'Closed' }
  ];
  for (const fy of fyDefs) {
    await db.financialYear.upsert({
      where: { code: fy.code },
      create: fy,
      update: {}
    });
  }

  // 3. Companies & Firms (only seed initial structure if empty)
  const existingCompanies = await db.company.findMany();
  if (existingCompanies.length === 0) {
    const compDefs = [
      { code: 'MFP', name: 'Maruti Fab Pvt. Ltd.', gstin: '24AABCM4821K1Z5', pan: 'AABCM4821K', city: 'Surat', state: 'Gujarat' },
      { code: 'SGDP', name: 'Shree Ganesh Dyeing & Prints', gstin: '24AAECS9104M1Z8', pan: 'AAECS9104M', city: 'Palsana, Surat', state: 'Gujarat' },
      { code: 'NTF', name: 'Navkar Tex Fab LLP', gstin: '27AADFN3319P1Z2', pan: 'AADFN3319P', city: 'Bhiwandi', state: 'Maharashtra' },
      { code: 'KSL', name: 'Kaveri Synthetics Ltd.', gstin: '24AAACK7742B1Z9', pan: 'AAACK7742B', city: 'Ahmedabad', state: 'Gujarat' }
    ];
    for (const c of compDefs) {
      const comp = await db.company.create({ data: c });
      await db.firm.create({
        data: {
          companyId: comp.id,
          code: `${c.code}-U1`,
          name: `${c.name.split(' ')[0]} Unit 1`,
          firmType: c.code === 'SGDP' ? 'Dyeing' : c.code === 'KSL' ? 'Spinning' : 'Weaving',
          gstin: c.gstin,
          location: c.city
        }
      });
    }
  }

  // 4. Default Admin User (for initial setup)
  const existingAdmin = await db.user.findUnique({ where: { email: 'admin@marutifab.in' } });
  if (!existingAdmin || forceAdmin) {
    const hash = await bcrypt.hash('Admin@123', 10);
    const adminUser = existingAdmin
      ? await db.user.update({ where: { email: 'admin@marutifab.in' }, data: { passwordHash: hash } })
      : await db.user.create({
          data: {
            name: 'Rohan Patel',
            email: 'admin@marutifab.in',
            passwordHash: hash,
            roleId: roleMap['Super Admin'].id,
            status: 'Active'
          }
        });

    const allCompanies = await db.company.findMany();
    for (const c of allCompanies) {
      await db.userCompanyAccess.upsert({
        where: { userId_companyId: { userId: adminUser.id, companyId: c.id } },
        create: { userId: adminUser.id, companyId: c.id, access: 'admin' },
        update: { access: 'admin' }
      });
    }
  }
}

if (require.main === module) {
  initPrisma()
    .then(() => ensureSeeded(true))
    .then(() => {
      console.log('[Seed] Roles, permissions, financial years, companies, and admin user seeded.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}

module.exports = { ensureSeeded };
