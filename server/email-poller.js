const Imap = require('node-imap');
const { simpleParser } = require('mailparser');
const { ingestEmail } = require('./email-ingest');

function checkMailbox() {
  const { EMAIL_USER, EMAIL_PASS, EMAIL_HOST, EMAIL_PORT, EMAIL_FOLDER } = process.env;

  if (!EMAIL_USER || !EMAIL_PASS || !EMAIL_HOST) {
    console.warn('[email-poller] EMAIL_USER / EMAIL_PASS / EMAIL_HOST not set, skipping check.');
    return;
  }

  const imap = new Imap({
    user: EMAIL_USER,
    password: EMAIL_PASS,
    host: EMAIL_HOST,
    port: Number(EMAIL_PORT) || 993,
    tls: true,
    tlsOptions: { rejectUnauthorized: false }
  });

  imap.once('ready', () => {
    imap.openBox(EMAIL_FOLDER || 'INBOX', false, (err) => {
      if (err) {
        console.error('[email-poller] could not open mailbox:', err.message);
        imap.end();
        return;
      }

      imap.search(['UNSEEN'], (err, results) => {
        if (err) {
          console.error('[email-poller] search failed:', err.message);
          imap.end();
          return;
        }
        if (!results || results.length === 0) {
          imap.end();
          return;
        }

        // markSeen so we never reprocess the same message.
        const fetch = imap.fetch(results, { bodies: '', markSeen: true });

        fetch.on('message', (msg) => {
          msg.on('body', (stream) => {
            simpleParser(stream, (err, parsed) => {
              if (err) {
                console.error('[email-poller] could not parse message:', err.message);
                return;
              }
              const fromEntry = parsed.from && parsed.from.value && parsed.from.value[0];
              const result = ingestEmail({
                fromEmail: fromEntry ? fromEntry.address : null,
                fromName: fromEntry ? fromEntry.name : null,
                subject: parsed.subject,
                text: parsed.text,
                messageId: parsed.messageId,
                date: parsed.date ? parsed.date.toISOString() : null
              });
              if (result && !result.skipped) {
                console.log(`[email-poller] logged email from ${fromEntry ? fromEntry.address : 'unknown'}: "${parsed.subject}"`);
              }
            });
          });
        });

        fetch.once('error', (err) => console.error('[email-poller] fetch error:', err.message));
        fetch.once('end', () => imap.end());
      });
    });
  });

  imap.once('error', (err) => console.error('[email-poller] connection error:', err.message));
  imap.connect();
}

function start() {
  const intervalMs = (Number(process.env.EMAIL_POLL_SECONDS) || 60) * 1000;
  checkMailbox();
  setInterval(checkMailbox, intervalMs);
  console.log(`[email-poller] watching ${process.env.EMAIL_FOLDER || 'INBOX'} every ${intervalMs / 1000}s`);
}

module.exports = { start, checkMailbox };
