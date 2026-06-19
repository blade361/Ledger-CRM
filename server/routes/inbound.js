const express = require('express');
const router = express.Router();
const { ingestEmail } = require('../email-ingest');

// Generic inbound-email webhook. Not used by default (the IMAP poller handles
// a personal inbox on its own) but here so you can switch to a provider like
// SendGrid Inbound Parse or Mailgun Routes later without rebuilding anything —
// just point that provider's webhook at POST /api/inbound.
router.post('/', (req, res) => {
  const secret = req.headers['x-webhook-secret'];
  if (process.env.WEBHOOK_SECRET && secret !== process.env.WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { from, fromName, subject, text, messageId, date } = req.body;
  const result = ingestEmail({ fromEmail: from, fromName, subject, text, messageId, date });
  res.json(result || { skipped: true });
});

module.exports = router;
