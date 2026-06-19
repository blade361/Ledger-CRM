const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/recent', (req, res) => {
  const limit = Number(req.query.limit) || 25;
  res.json(db.listRecentActivities(limit));
});

router.get('/stats', (req, res) => {
  res.json(db.stats());
});

module.exports = router;
