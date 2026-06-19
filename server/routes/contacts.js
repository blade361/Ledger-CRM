const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/', (req, res) => {
  const { q, status } = req.query;
  res.json(db.listContacts({ q, status }));
});

router.get('/:id', (req, res) => {
  const contact = db.getContact(req.params.id);
  if (!contact) return res.status(404).json({ error: 'Contact not found' });
  const activities = db.listActivitiesForContact(req.params.id);
  res.json({ ...contact, activities });
});

router.post('/', (req, res) => {
  const { name, email, phone, company, status } = req.body;
  if (!name && !email) return res.status(400).json({ error: 'name or email required' });
  if (email && db.findContactByEmail(email)) {
    return res.status(409).json({ error: 'A contact with that email already exists' });
  }
  const contact = db.createContact({ name, email, phone, company, status });
  res.status(201).json(contact);
});

router.put('/:id', (req, res) => {
  const contact = db.updateContact(req.params.id, req.body);
  if (!contact) return res.status(404).json({ error: 'Contact not found' });
  res.json(contact);
});

router.delete('/:id', (req, res) => {
  if (!db.getContact(req.params.id)) return res.status(404).json({ error: 'Contact not found' });
  db.deleteContact(req.params.id);
  res.status(204).end();
});

router.post('/:id/activities', (req, res) => {
  const contact = db.getContact(req.params.id);
  if (!contact) return res.status(404).json({ error: 'Contact not found' });
  const { type, subject, body } = req.body;
  if (!body) return res.status(400).json({ error: 'body is required' });
  const activity = db.addActivity({
    contact_id: contact.id,
    type: type || 'note',
    subject,
    body,
    occurred_at: new Date().toISOString()
  });
  res.status(201).json(activity);
});

module.exports = router;
