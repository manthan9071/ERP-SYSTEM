import { apiFetch, getQueryString } from '../api.js';
import { formatINR, statusBadge, esc, refreshIcons } from '../formatters.js';
import { renderFilterBar } from '../components/filterBar.js';
import { renderKpiCard } from '../components/kpiCard.js';
import { mountChart } from '../components/chartWrapper.js';
import { renderDataTable } from '../components/dataTable.js';

export async function renderPayrollPage(container, { onFilterApplied }) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Employee &amp; Payroll</h1>
        <p class="page-subtitle">Department-wise salary distribution, disbursements, and pending payroll.</p>
      </div>
    </div>
    <div id="pay-filter-bar"></div>
    <div id="pay-kpis" class="kpi-grid"></div>
    <div class="charts-grid-2">
      <div class="ent-card">
        <div class="ent-card-header">
          <div>
            <h3 class="section-title">Department-wise Payroll</h3>
            <div class="ent-card-subtitle">Net monthly salary allocation</div>
          </div>
        </div>
        <div id="chart-pay-dept" class="chart-box"></div>
      </div>
      <div id="pay-dept-table"></div>
    </div>
    <div id="pay-records-table"></div>
  `;

  async function loadData() {
    renderFilterBar(document.getElementById('pay-filter-bar'), {
      onApply: () => { onFilterApplied(); loadData(); }
    });

    const data = await apiFetch(`/api/analytics/payroll?${getQueryString()}`);

    document.getElementById('pay-kpis').innerHTML = [
      renderKpiCard({ label: 'Total Employees', value: String(data.kpis.totalEmployees), subtext: 'Active plant & office staff' }),
      renderKpiCard({ label: `Monthly Payroll (${data.latestMonth})`, value: formatINR(data.kpis.monthlyPayroll, true), subtext: formatINR(data.kpis.monthlyPayroll) }),
      renderKpiCard({ label: 'Salary Paid', value: formatINR(data.kpis.salaryPaid, true), subtext: formatINR(data.kpis.salaryPaid) }),
      renderKpiCard({ label: 'Salary Pending', value: formatINR(data.kpis.salaryPending, true), subtext: formatINR(data.kpis.salaryPending) })
    ].join('');

    mountChart('chart-pay-dept', {
      grid: { left: 10, right: 18, top: 12, bottom: 10, containLabel: true },
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#6B7280', fontSize: 11, formatter: (v) => `${(v / 1000).toFixed(0)}k` } },
      yAxis: { type: 'category', data: data.departmentWise.map((d) => d.department), axisLine: { lineStyle: { color: '#E5E7EB' } }, axisTick: { show: false }, axisLabel: { color: '#111827', fontSize: 12 } },
      series: [{ name: 'Net Payroll', type: 'bar', barMaxWidth: 16, itemStyle: { color: '#5B7FFF', borderRadius: [0, 4, 4, 0] }, data: data.departmentWise.map((d) => d.net_salary) }]
    });

    renderDataTable(document.getElementById('pay-dept-table'), {
      title: `Department Summary (${data.latestMonth})`,
      rows: data.departmentWise,
      pageSize: 8,
      searchable: false,
      columns: [
        { key: 'department', label: 'Department' },
        { key: 'headcount', label: 'Staff', align: 'right' },
        { key: 'net_salary', label: 'Net Payroll', align: 'right', render: (r) => formatINR(r.net_salary) },
        { key: 'paid_amount', label: 'Paid', align: 'right', render: (r) => formatINR(r.paid_amount) },
        { key: 'pending_amount', label: 'Pending', align: 'right', render: (r) => formatINR(r.pending_amount) }
      ]
    });

    renderDataTable(document.getElementById('pay-records-table'), {
      title: 'Employee Salary Reports',
      rows: data.salaryReports,
      pageSize: 10,
      columns: [
        { key: 'emp_code', label: 'Emp Code' },
        { key: 'employee_name', label: 'Employee Name' },
        { key: 'company_name', label: 'Company' },
        { key: 'department', label: 'Department' },
        { key: 'payroll_month', label: 'Month' },
        { key: 'gross_salary', label: 'Gross', align: 'right', render: (r) => formatINR(r.gross_salary) },
        { key: 'net_salary', label: 'Net', align: 'right', render: (r) => formatINR(r.net_salary) },
        { key: 'pending_amount', label: 'Pending', align: 'right', render: (r) => formatINR(r.pending_amount) },
        { key: 'status', label: 'Status', render: (r) => statusBadge(r.status) }
      ]
    });

    refreshIcons(container);
  }

  await loadData();
}
