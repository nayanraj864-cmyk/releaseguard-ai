const express = require('express');
const router = express.Router();

const checkoutController = require('../controllers/checkoutController');
const simulatorController = require('../controllers/simulatorController');
const analyticsController = require('../controllers/analyticsController');
const governanceController = require('../controllers/governanceController');

// 1. Checkout Routes
router.get('/checkout/variant', (req, res) => checkoutController.getVariant(req, res));
router.post('/checkout/event', (req, res) => checkoutController.recordEvent(req, res));

// 2. Simulator Routes
router.post('/simulator/generate', (req, res) => simulatorController.generateTraffic(req, res));

// 3. Analytics Routes
router.get('/analytics/summary', (req, res) => analyticsController.getSummary(req, res));
router.get('/analytics/events', (req, res) => analyticsController.getEvents(req, res));
router.get('/analytics/export-csv', (req, res) => analyticsController.exportCsv(req, res));
router.post('/analytics/reset', (req, res) => analyticsController.resetEvents(req, res));
router.get('/analytics/audit-logs', (req, res) => analyticsController.getAuditLogs(req, res));

// 4. AI & Governance Routes
router.post('/governance/evaluate', (req, res) => governanceController.evaluateMetrics(req, res));
router.get('/governance/recommendations', (req, res) => governanceController.getRecommendations(req, res));
router.post('/governance/approve', (req, res) => governanceController.approveRecommendation(req, res));
router.get('/governance/incident-report', (req, res) => governanceController.getIncidentReport(req, res));

module.exports = router;
