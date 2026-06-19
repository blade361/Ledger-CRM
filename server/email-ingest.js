const db = require('./db');

/**
 * Turn a parsed email into a CRM record.
 * - Matches the sender to an existing contact by email, or creates one.
 * - Logs the email as an inbound activity on that contact's timeline.
 * - De-duplicates by message ID so re-polling never double-logs.
 */
function ingestEmail({ fromEmail, fromName, subject, text, messageId, date }) {
  if (!fromEmail) return null;
  fromEmail = fromEmail.toLowerCase().trim();

  if (db.activityExists(messageId)) {
    return { skipped: true, reason: 'duplicate' };
  }

  let contact = db.findContactByEmail(fromEmail);
  if (!contact) {
    contact = db.createContact({ name: fromName || fromEmail, email: fromEmail, status: 'Lead' });
  }

  const activity = db.addActivity({
    contact_id: contact.id,
    type: 'email',
    direction: 'inbound',
    subject: subject || '(no subject)',
    body: text || '',
    message_id: messageId,
    occurred_at: date || new Date().toISOString()
  });

  return { contact, activity };
}

module.exports = { ingestEmail };
