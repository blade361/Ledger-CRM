require('dotenv').config();
const express = require('express');
const path = require('path');

const contactsRouter = require('./routes/contacts');
const activitiesRouter = require('./routes/activities');
const inboundRouter = require('./routes/inbound');
const poller = require('./email-poller');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use('/api/contacts', contactsRouter);
app.use('/api/activities', activitiesRouter);
app.use('/api/inbound', inboundRouter);

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Internal CRM running on http://localhost:${PORT}`);
  poller.start();
});
