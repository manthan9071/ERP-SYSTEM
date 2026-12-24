const express = require('express');
const router = express.Router();
const { requireAuth, requireModuleAccess } = require('../../middleware/auth');
const analytics = require('./analyticsService');

router.get('/overview', requireAuth, requireModuleAccess('dashboard', 'viewer'), async (req, res) => {
  res.json(await analytics.getOverviewData(req.query, req.auth));
});

router.get('/purchase', requireAuth, requireModuleAccess('purchase', 'viewer'), async (req, res) => {
  res.json(await analytics.getPurchaseOrSalesData(req.query, req.auth, 'Purchase'));
});

router.get('/sales', requireAuth, requireModuleAccess('sales', 'viewer'), async (req, res) => {
  res.json(await analytics.getPurchaseOrSalesData(req.query, req.auth, 'Sales'));
});

router.get('/outstanding', requireAuth, requireModuleAccess('outstanding', 'viewer'), async (req, res) => {
  res.json(await analytics.getOutstandingData(req.query, req.auth));
});

router.get('/production', requireAuth, requireModuleAccess('production', 'viewer'), async (req, res) => {
  res.json(await analytics.getProductionData(req.query, req.auth));
});

router.get('/financials', requireAuth, requireModuleAccess('financials', 'viewer'), async (req, res) => {
  res.json(await analytics.getFinancialReportsData(req.query, req.auth));
});

router.get('/payroll', requireAuth, requireModuleAccess('payroll', 'viewer'), async (req, res) => {
  res.json(await analytics.getPayrollData(req.query, req.auth));
});

router.get('/comparison', requireAuth, requireModuleAccess('comparison', 'viewer'), async (req, res) => {
  res.json(await analytics.getComparisonData(req.query, req.auth));
});

module.exports = router;
