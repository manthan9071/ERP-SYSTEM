const bcrypt = require('bcryptjs');
const { initPrisma, getDb } = require('../server/config/prisma');
const {
  LOGIN_TYPES,
  getDefaultModulePermissions,
  generateCompanyAccessCode
} = require('../server/config/permissions');

const DEFAULT_ROLES = [
  {
    name: 'MainAdmin',
    description: 'Main Company Creator — creates companies, manages all Owners, Managers & Accountants',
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
    name: 'Owner',
    description: 'Company / Firm Owner — permissions and firm scope controlled by Main Company',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['sheets', 'read'], ['sheets', 'write'], ['sheets', 'sync'],
      ['mapping', 'read'], ['mapping', 'write'],
      ['companies', 'read'], ['companies', 'write'],
      ['reports', 'read'], ['reports', 'write'], ['reports', 'export'],
      ['users', 'read'], ['users', 'admin']
    ]
  },
  {
    name: 'Manager',
    description: 'Company Manager — joins via Company Code with per-function viewer/editor/hide limits',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['companies', 'read'], ['reports', 'read'], ['reports', 'write'], ['reports', 'export'],
      ['sheets', 'read'], ['mapping', 'read']
    ]
  },
  {
    name: 'Accountant',
    description: 'Multi-Company Accountant — joins 3-4+ companies via Company Codes; revocable anytime',
    isSystem: true,
    permissions: [
      ['dashboard', 'read'], ['analytics', 'read'], ['analytics', 'export'],
      ['sheets', 'read'], ['sheets', 'write'], ['sheets', 'sync'],
      ['mapping', 'read'], ['mapping', 'write'],
      ['companies', 'read'],
      ['reports', 'read'], ['reports', 'write'], ['reports', 'export']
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

  // 3. No dummy companies or firms seeded — MainAdmin creates live Groups, Companies, Sub-Companies & Firms.

  // 4. Default Main Company User (MainAdmin)
  const existingAdmin = await db.user.findUnique({ where: { email: 'admin@marutifab.in' } });
  const mainAdminRole = roleMap[LOGIN_TYPES.MAIN_ADMIN];
  if (!existingAdmin || forceAdmin) {
    const hash = await bcrypt.hash('Admin@123', 10);
    const adminUser = existingAdmin
      ? await db.user.update({
          where: { email: 'admin@marutifab.in' },
          data: { passwordHash: hash, loginType: LOGIN_TYPES.MAIN_ADMIN, roleId: mainAdminRole.id }
        })
      : await db.user.create({
          data: {
            name: 'Main Admin',
            email: 'admin@marutifab.in',
            passwordHash: hash,
            loginType: LOGIN_TYPES.MAIN_ADMIN,
            roleId: mainAdminRole.id,
            status: 'Active'
          }
        });

    const allCompanies = await db.company.findMany();
    for (const c of allCompanies) {
      await db.userCompanyAccess.upsert({
        where: { userId_companyId: { userId: adminUser.id, companyId: c.id } },
        create: {
          userId: adminUser.id,
          companyId: c.id,
          access: 'admin',
          firmIds: [],
          modulePermissions: getDefaultModulePermissions(LOGIN_TYPES.MAIN_ADMIN),
          status: 'Active'
        },
        update: {
          access: 'admin',
          status: 'Active',
          modulePermissions: getDefaultModulePermissions(LOGIN_TYPES.MAIN_ADMIN)
        }
      });
    }
  } else if (!existingAdmin.loginType) {
    await db.user.update({
      where: { id: existingAdmin.id },
      data: { loginType: LOGIN_TYPES.MAIN_ADMIN, roleId: mainAdminRole.id }
    });
  }
}

if (require.main === module) {
  initPrisma()
    .then(() => ensureSeeded(true))
    .then(() => {
      console.log('[Seed] MainAdmin, Owner, Manager, Accountant roles, companies & access codes seeded.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}

module.exports = { ensureSeeded };
