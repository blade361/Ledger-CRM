const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'db.json');

function ensureDb() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const initial = { contacts: [], activities: [], nextContactId: 1, nextActivityId: 1 };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
  }
}

function load() {
  ensureDb();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
}

function save(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function nowIso() {
  return new Date().toISOString();
}

// ---------- Contacts ----------

function listContacts({ q, status } = {}) {
  const data = load();
  let contacts = data.contacts;
  if (q) {
    const lower = q.toLowerCase();
    contacts = contacts.filter(c =>
      c.name.toLowerCase().includes(lower) ||
      (c.email || '').toLowerCase().includes(lower) ||
      (c.company || '').toLowerCase().includes(lower)
    );
  }
  if (status) {
    contacts = contacts.filter(c => c.status === status);
  }
  return contacts.sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
}

function getContact(id) {
  const data = load();
  return data.contacts.find(c => c.id === Number(id));
}

function findContactByEmail(email) {
  const data = load();
  return data.contacts.find(c => (c.email || '').toLowerCase() === email.toLowerCase());
}

function createContact({ name, email, phone, company, status }) {
  const data = load();
  const ts = nowIso();
  const contact = {
    id: data.nextContactId++,
    name: name || email || 'Unknown',
    email: email || null,
    phone: phone || null,
    company: company || null,
    status: status || 'Lead',
    created_at: ts,
    updated_at: ts
  };
  data.contacts.push(contact);
  save(data);
  return contact;
}

function updateContact(id, updates) {
  const data = load();
  const contact = data.contacts.find(c => c.id === Number(id));
  if (!contact) return null;
  const allowed = ['name', 'email', 'phone', 'company', 'status'];
  for (const key of allowed) {
    if (updates[key] !== undefined) contact[key] = updates[key];
  }
  contact.updated_at = nowIso();
  save(data);
  return contact;
}

function deleteContact(id) {
  const data = load();
  data.contacts = data.contacts.filter(c => c.id !== Number(id));
  data.activities = data.activities.filter(a => a.contact_id !== Number(id));
  save(data);
}

// ---------- Activities ----------

function listActivitiesForContact(contactId) {
  const data = load();
  return data.activities
    .filter(a => a.contact_id === Number(contactId))
    .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at));
}

function listRecentActivities(limit = 25) {
  const data = load();
  return data.activities
    .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at))
    .slice(0, limit)
    .map(a => {
      const contact = data.contacts.find(c => c.id === a.contact_id);
      return { ...a, contact_name: contact ? contact.name : 'Unknown', contact_email: contact ? contact.email : null };
    });
}

function activityExists(messageId) {
  if (!messageId) return false;
  const data = load();
  return data.activities.some(a => a.message_id === messageId);
}

function addActivity({ contact_id, type, direction, subject, body, message_id, occurred_at }) {
  const data = load();
  const activity = {
    id: data.nextActivityId++,
    contact_id: Number(contact_id),
    type,
    direction: direction || null,
    subject: subject || null,
    body: body || '',
    message_id: message_id || null,
    occurred_at: occurred_at || nowIso(),
    created_at: nowIso()
  };
  data.activities.push(activity);
  save(data);
  return activity;
}

function stats() {
  const data = load();
  const today = new Date().toDateString();
  const emailsToday = data.activities.filter(a => a.type === 'email' && new Date(a.occurred_at).toDateString() === today).length;
  return {
    totalContacts: data.contacts.length,
    totalActivities: data.activities.length,
    emailsToday
  };
}

module.exports = {
  listContacts, getContact, findContactByEmail, createContact, updateContact, deleteContact,
  listActivitiesForContact, listRecentActivities, activityExists, addActivity, stats
};
