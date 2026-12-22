import { apiFetch, state, showToast } from '../api.js';
import { formatDateTime, statusBadge, esc, refreshIcons } from '../formatters.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderUsersPage(container) {
  async function load() {
    const { users, roles } = await apiFetch('/api/users');
    const compMap = Object.fromEntries(state.meta.companies.map((c) => [c.id, c.code]));

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Users &amp; Permissions</h1>
          <p class="page-subtitle">Manage role-based access control and company-level data visibility.</p>
        </div>
        <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-invite-user">
          <i data-lucide="user-plus" class="icon-14"></i> Add User
        </button>
      </div>

      <div class="ent-card ent-card-flush">
        <div class="ent-card-header ent-card-header-bordered">
          <div>
            <h3 class="section-title">Workspace Members</h3>
            <div class="ent-card-subtitle">${users.length} users configured</div>
          </div>
        </div>
        <div class="ent-table-scroll">
          <table class="ent-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Company Scope</th>
                <th>Analytics</th>
                <th>Sheets</th>
                <th>Export</th>
                <th>Admin</th>
                <th>Last Active</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${users.map((u) => {
                const scopeText = (u.company_scope || []).includes('ALL')
                  ? 'All Companies'
                  : (u.company_scope || []).map((id) => compMap[id] || id).join(', ') || 'None';
                const p = u.permissions || {};
                return `
                  <tr>
                    <td>
                      <div class="fw-medium">${esc(u.name)}</div>
                      <div style="font-size:11.5px;color:#6B7280;">${esc(u.email)}</div>
                    </td>
                    <td><span class="ent-badge badge-accent">${esc(u.role)}</span></td>
                    <td>${esc(scopeText)}</td>
                    <td>${p.analytics ? '✓' : '—'}</td>
                    <td>${p.sheets ? '✓' : '—'}</td>
                    <td>${p.export ? '✓' : '—'}</td>
                    <td>${p.admin ? '✓' : '—'}</td>
                    <td>${formatDateTime(u.last_active_at)}</td>
                    <td>${statusBadge(u.status)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-invite-user').addEventListener('click', () => {
      openModal({
        title: 'Add Workspace User',
        bodyHtml: `
          <form id="form-new-user" class="row g-3">
            <div class="col-md-6">
              <label class="filter-label">Full Name *</label>
              <input name="name" class="filter-control w-100" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">Email Address *</label>
              <input name="email" type="email" class="filter-control w-100" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">Initial Password *</label>
              <input name="password" type="password" class="filter-control w-100" value="Welcome@123" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">Role</label>
              <select name="roleId" class="filter-control w-100">
                ${roles.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}
              </select>
            </div>
            <div class="col-12">
              <label class="filter-label d-block mb-1">Company Access</label>
              <div class="d-flex flex-wrap gap-2">
                ${state.meta.companies.map((c) => `
                  <label class="d-inline-flex align-items-center gap-1 px-2 py-1 border rounded" style="font-size:12.5px;cursor:pointer;">
                    <input type="checkbox" name="companyIds" value="${esc(c.id)}" checked />
                    <span>${esc(c.name)}</span>
                  </label>
                `).join('')}
              </div>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-new-user" class="btn-enterprise btn-enterprise-primary">Create User</button>
        `
      });

      document.getElementById('form-new-user').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const companyIds = [...e.target.querySelectorAll('input[name="companyIds"]:checked')].map((cb) => cb.value);
        try {
          await apiFetch('/api/users', {
            method: 'POST',
            body: JSON.stringify({
              name: fd.get('name'),
              email: fd.get('email'),
              password: fd.get('password'),
              roleId: fd.get('roleId'),
              companyIds
            })
          });
          closeModal();
          showToast('User created with company-level permissions');
          load();
        } catch (err) {
          showToast(err.message, 'danger');
        }
      });
    });

    refreshIcons(container);
  }

  await load();
}
