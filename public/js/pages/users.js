import { apiFetch, state, showToast, canEditModule } from '../api.js';
import { formatDateTime, statusBadge, esc, refreshIcons } from '../formatters.js';
import { openModal, closeModal } from '../components/modal.js';

export async function renderUsersPage(container) {
  async function load() {
    const { users, modules, companies, firms } = await apiFetch('/api/users');
    const canEditUsers = state.auth.isMainAdmin || canEditModule('users');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Users &amp; Permissions</h1>
          <p class="page-subtitle">Manage Main Admin, Owners, Managers &amp; Accountants — configure firms, Viewer/Editor/Hide per module, or revoke access anytime.</p>
        </div>
        ${canEditUsers ? `
          <button type="button" class="btn-enterprise btn-enterprise-primary" id="btn-invite-user">
            <i data-lucide="user-plus" class="icon-14"></i> Add User
          </button>
        ` : ''}
      </div>

      <div class="ent-card ent-card-flush">
        <div class="ent-card-header ent-card-header-bordered">
          <div>
            <h3 class="section-title">Workspace Accounts &amp; Company Access</h3>
            <div class="ent-card-subtitle">${users.length} users · Revoking company access immediately blocks data access</div>
          </div>
        </div>
        <div class="ent-table-scroll">
          <table class="ent-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Login Type</th>
                <th>Linked Companies, Firms &amp; Module Access</th>
                <th>Last Active</th>
                <th>Status</th>
                ${canEditUsers ? '<th class="text-num">Actions</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${users.map((u) => {
                const accessList = u.companyAccessList || [];
                const accessHtml = u.loginType === 'MainAdmin'
                  ? '<span class="ent-badge badge-accent">All Companies · Full Control</span>'
                  : accessList.length === 0
                    ? '<span class="text-secondary" style="font-size:12px;">No company linked yet (awaiting Join Code)</span>'
                    : accessList.map((acc) => {
                        const fCount = (acc.firmIds || []).length;
                        const firmLabel = fCount === 0 ? 'All Firms' : `${fCount} Firm(s)`;
                        const mp = acc.modulePermissions || {};
                        const edCount = Object.values(mp).filter((v) => v === 'editor').length;
                        const vwCount = Object.values(mp).filter((v) => v === 'viewer').length;
                        const hdCount = Object.values(mp).filter((v) => v === 'hide').length;
                        return `
                          <div class="d-flex align-items-center justify-content-between gap-2 py-1 border-bottom" style="font-size:12px;">
                            <div>
                              <strong>${esc(acc.companyName)}</strong>
                              <span class="text-secondary"> · ${esc(firmLabel)} · ${edCount} Edit, ${vwCount} View, ${hdCount} Hide</span>
                            </div>
                            ${canEditUsers ? `
                              <div class="d-inline-flex gap-1">
                                <button type="button" class="btn-enterprise btn-enterprise-sm btn-config-access"
                                  data-uid="${esc(u.id)}" data-cid="${esc(acc.companyId)}">Permissions</button>
                                <button type="button" class="btn-enterprise btn-enterprise-sm text-danger btn-revoke-access"
                                  data-aid="${esc(acc.id)}" data-uname="${esc(u.name)}" data-cname="${esc(acc.companyName)}">Revoke</button>
                              </div>
                            ` : ''}
                          </div>
                        `;
                      }).join('');

                return `
                  <tr>
                    <td>
                      <div class="fw-medium">${esc(u.name)}</div>
                      <div style="font-size:11.5px;color:#6B7280;">${esc(u.email)}</div>
                    </td>
                    <td><span class="ent-badge badge-accent">${esc(u.loginType)}</span></td>
                    <td style="min-width:340px;white-space:normal;">${accessHtml}</td>
                    <td>${formatDateTime(u.last_active_at)}</td>
                    <td>${statusBadge(u.status)}</td>
                    ${canEditUsers ? `
                      <td class="text-num">
                        ${u.loginType !== 'MainAdmin' ? `
                          <button type="button" class="btn-enterprise btn-enterprise-sm btn-grant-company" data-uid="${esc(u.id)}">+ Grant Company</button>
                        ` : '—'}
                      </td>
                    ` : ''}
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    function openAccessEditor(userObj, companyId, existingAccess = null) {
      const comp = companies.find((c) => c.id === companyId);
      const compFirms = firms.filter((f) => f.companyId === companyId);
      const selectedFirms = new Set(existingAccess?.firmIds || []);
      const mp = { ...(existingAccess?.modulePermissions || {}) };

      openModal({
        title: `Access Control — ${userObj.name} (${comp?.name || ''})`,
        size: 'modal-lg',
        bodyHtml: `
          <form id="form-access-matrix">
            <div class="mb-3">
              <label class="filter-label d-block mb-1">Firm Scope (${userObj.loginType === 'Owner' ? 'Firms Owned' : 'Allowed Firms'})</label>
              <div class="d-flex flex-wrap gap-2">
                <label class="d-inline-flex align-items-center gap-1 px-2 py-1 border rounded" style="font-size:12.5px;cursor:pointer;background:#F8FAFC;">
                  <input type="checkbox" id="acc-all-firms" ${selectedFirms.size === 0 ? 'checked' : ''} />
                  <strong>All Firms</strong>
                </label>
                ${compFirms.map((f) => `
                  <label class="d-inline-flex align-items-center gap-1 px-2 py-1 border rounded" style="font-size:12.5px;cursor:pointer;">
                    <input type="checkbox" class="acc-firm-cb" value="${esc(f.id)}" ${selectedFirms.has(f.id) ? 'checked' : ''} />
                    <span>${esc(f.name)} (${esc(f.firmType)})</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="d-flex justify-content-between align-items-center mb-2">
              <label class="filter-label m-0">Function-wise Access (Editor / Viewer / Hide)</label>
              <div class="d-flex gap-1">
                <button type="button" class="btn-enterprise btn-enterprise-sm acc-preset" data-lvl="editor">All Editor</button>
                <button type="button" class="btn-enterprise btn-enterprise-sm acc-preset" data-lvl="viewer">All Viewer</button>
                <button type="button" class="btn-enterprise btn-enterprise-sm acc-preset" data-lvl="hide">All Hide</button>
              </div>
            </div>

            <div class="ent-table-scroll border rounded" style="max-height:320px;">
              <table class="ent-table">
                <thead>
                  <tr><th>Function / Module</th><th>Access Level</th></tr>
                </thead>
                <tbody>
                  ${modules.map((m) => {
                    const curr = mp[m.key] || 'viewer';
                    return `
                      <tr>
                        <td class="fw-medium">${esc(m.label)}</td>
                        <td>
                          <select class="filter-control acc-mod-sel" data-mkey="${esc(m.key)}" style="height:30px;min-width:150px;">
                            <option value="editor" ${curr === 'editor' ? 'selected' : ''}>Editor (Full Access)</option>
                            <option value="viewer" ${curr === 'viewer' ? 'selected' : ''}>Viewer (Read Only)</option>
                            <option value="hide" ${curr === 'hide' ? 'selected' : ''}>Hide (Blocked)</option>
                          </select>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </form>
        `,
        footerHtml: `
          <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
          <button type="submit" form="form-access-matrix" class="btn-enterprise btn-enterprise-primary">Save Permissions</button>
        `
      });

      const allFirmsCb = document.getElementById('acc-all-firms');
      const firmCbs = [...document.querySelectorAll('.acc-firm-cb')];
      allFirmsCb.addEventListener('change', () => {
        if (allFirmsCb.checked) firmCbs.forEach((c) => { c.checked = false; });
      });
      firmCbs.forEach((c) => {
        c.addEventListener('change', () => {
          if (c.checked) allFirmsCb.checked = false;
          if (!firmCbs.some((x) => x.checked)) allFirmsCb.checked = true;
        });
      });

      document.querySelectorAll('.acc-preset').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.acc-mod-sel').forEach((s) => { s.value = btn.dataset.lvl; });
        });
      });

      document.getElementById('form-access-matrix').addEventListener('submit', async (e) => {
        e.preventDefault();
        const chosenFirms = allFirmsCb.checked ? [] : firmCbs.filter((c) => c.checked).map((c) => c.value);
        const nextMp = {};
        document.querySelectorAll('.acc-mod-sel').forEach((s) => { nextMp[s.dataset.mkey] = s.value; });

        await apiFetch(`/api/users/${userObj.id}/company-access`, {
          method: 'PUT',
          body: JSON.stringify({ companyId, firmIds: chosenFirms, modulePermissions: nextMp, status: 'Active' })
        });
        closeModal();
        showToast('Company & module permissions saved');
        load();
      });
    }

    container.querySelectorAll('.btn-config-access').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.id === btn.dataset.uid);
        const acc = u?.companyAccessList?.find((a) => a.companyId === btn.dataset.cid);
        if (u) openAccessEditor(u, btn.dataset.cid, acc);
      });
    });

    container.querySelectorAll('.btn-grant-company').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = users.find((x) => x.id === btn.dataset.uid);
        if (!u || companies.length === 0) return;
        const already = new Set((u.companyAccessList || []).map((a) => a.companyId));
        const available = companies.filter((c) => !already.has(c.id));
        const target = available[0] || companies[0];

        openModal({
          title: `Grant Company Access to ${u.name}`,
          bodyHtml: `
            <div class="mb-2">
              <label class="filter-label">Select Company</label>
              <select id="grant-comp-sel" class="filter-control w-100">
                ${companies.map((c) => `<option value="${esc(c.id)}" ${c.id === target.id ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}
              </select>
            </div>
          `,
          footerHtml: `
            <button type="button" class="btn-enterprise" data-bs-dismiss="modal">Cancel</button>
            <button type="button" id="grant-next-btn" class="btn-enterprise btn-enterprise-primary">Configure Firms &amp; Permissions</button>
          `
        });
        document.getElementById('grant-next-btn').addEventListener('click', () => {
          const cid = document.getElementById('grant-comp-sel').value;
          const acc = u.companyAccessList?.find((a) => a.companyId === cid);
          openAccessEditor(u, cid, acc || null);
        });
      });
    });

    container.querySelectorAll('.btn-revoke-access').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(`Immediately revoke ${btn.dataset.uname}'s access to ${btn.dataset.cname}?`)) return;
        await apiFetch(`/api/users/company-access/${btn.dataset.aid}`, { method: 'DELETE' });
        showToast('Company access revoked immediately', 'warning');
        load();
      });
    });

    document.getElementById('btn-invite-user')?.addEventListener('click', () => {
      openModal({
        title: 'Add Owner / Manager / Accountant',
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
              <label class="filter-label">Password *</label>
              <input name="password" type="password" class="filter-control w-100" value="Welcome@123" required />
            </div>
            <div class="col-md-6">
              <label class="filter-label">Login Type *</label>
              <select name="loginType" class="filter-control w-100">
                <option value="Owner">Owner</option>
                <option value="Manager">Manager</option>
                <option value="Accountant">Accountant</option>
                ${state.auth.isMainAdmin ? '<option value="MainAdmin">MainAdmin</option>' : ''}
              </select>
            </div>
            <div class="col-12">
              <label class="filter-label d-block mb-1">Grant Access to Companies</label>
              <div class="d-flex flex-wrap gap-2">
                ${companies.map((c) => `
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
              loginType: fd.get('loginType'),
              companyIds
            })
          });
          closeModal();
          showToast('User created — click Permissions to customize firms or Viewer/Editor/Hide');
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
