const express = require('express');
const router = express.Router();
const { requireAuth, requirePermission } = require('../../middleware/auth');
const analytics = require('./analyticsService');

router.get('/overview', requireAuth, requirePermission('dashboard', 'read'), async (req, res) => {
  res.json(await analytics.getOverviewData(req.query, req.auth));
});

router.get('/purchase', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getPurchaseOrSalesData(req.query, req.auth, 'Purchase'));
});

router.get('/sales', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getPurchaseOrSalesData(req.query, req.auth, 'Sales'));
});

router.get('/outstanding', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getOutstandingData(req.query, req.auth));
});

router.get('/production', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getProductionData(req.query, req.auth));
});

router.get('/financials', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getFinancialReportsData(req.query, req.auth));
});

router.get('/payroll', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getPayrollData(req.query, req.auth));
});

router.get('/comparison', requireAuth, requirePermission('analytics', 'read'), async (req, res) => {
  res.json(await analytics.getComparisonData(req.query, req.auth));
});

module.exports = router;
