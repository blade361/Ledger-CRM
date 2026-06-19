# Ledger — Internal CRM with email capture

A small internal system: contacts, a timeline per contact, and a personal inbox
that gets watched in the background — every new email is matched to a contact
(or creates one) and logged automatically.

## How it works

```
Your personal inbox  →  IMAP poller (checks every N seconds)
                              │
                              ▼
                     server/email-ingest.js
                     (find-or-create contact,
                      log email as an activity)
                              │
                              ▼
                        data/db.json
                              │
                              ▼
                    Web UI (public/) ── Express API (server/)
```

No custom domain, no mailbox provider setup, no inbound-parsing service needed.
The app logs into your existing personal email over IMAP — the same protocol
your phone's mail app uses — and checks for new mail on a timer. Everything
runs as one small Node.js app you host yourself.

There's also an optional `/api/inbound` webhook included for later: if you
ever get a custom domain and want true real-time delivery instead of polling,
see **Upgrade path** below.

## 1. Set up an app password for your email

IMAP polling needs a password the app can use — not your real login password.

**Gmail**
1. Turn on 2-Step Verification: myaccount.google.com/security
2. Go to myaccount.google.com/apppasswords
3. Create an app password (name it "Ledger CRM"), copy the 16-character code

**Outlook / Microsoft personal account**
1. account.microsoft.com/security → Advanced security options
2. Turn on two-step verification if it isn't already on
3. Create an "app password" under that same page

**Yahoo**
1. Account security → Generate app password

If your provider doesn't support app passwords, IMAP access usually has to be
enabled separately in account settings (Gmail: Settings → Forwarding and
POP/IMAP → Enable IMAP).

### Recommended: don't watch your whole inbox

Create a filter/rule in your email client that labels or moves the mail you
actually want tracked (e.g. anything sent to a "+crm" address alias, or mail
matching certain senders) into its own label/folder, and point `EMAIL_FOLDER`
at that instead of `INBOX`. That keeps this tool from touching personal mail
you don't want logged, and Gmail's `name+anything@gmail.com` trick is a free
way to give the CRM its own effective address without buying a domain — e.g.
forward anything sent to `you+crm@gmail.com` into a "CRM" label.

## 2. Run it locally

Requires Node.js 18+.

```bash
cd internal-crm
npm install
cp .env.example .env
# edit .env: fill in EMAIL_USER / EMAIL_PASS / EMAIL_HOST
npm start
```

Open http://localhost:3000. The poller starts automatically and logs to the
console every time it checks the inbox.

## 3. Deploy it for real

Any Node host works. Render's free/low-cost web service tier is the easiest
path if you don't already have a server:

1. Push this folder to a GitHub repo (private is fine)
2. On render.com: New → Web Service → connect the repo
3. Build command: `npm install`  ·  Start command: `npm start`
4. Add the same variables from `.env` under Environment
5. Deploy — Render gives you a public URL for the web UI

Because contacts are stored in a single `data/db.json` file, make sure your
host's disk persists between deploys (Render's free tier disk is ephemeral on
redeploy — for anything beyond a quick trial, attach a persistent disk, or
swap `server/db.js` for a real database later; the rest of the app doesn't
need to change since everything talks to `db.js`'s functions).

## 4. Day-to-day use

- **Dashboard** — everything logged recently, across all contacts
- **Contacts** — searchable list, add people manually with "+ New contact"
- **Contact page** — edit details, add a manual note, see the full timeline

Every inbound email becomes a postmark-style entry on the sender's timeline.
If the sender isn't a contact yet, one is created automatically using their
email address and the name from the email header.

## Security notes

- `.env` holds real credentials — never commit it (a `.gitignore` isn't
  included by default; add one with `.env` and `node_modules` in it)
- The app has no login screen. It's built for trusted, internal use on a
  private URL. If you deploy it somewhere reachable from the open internet,
  put it behind something like Render's basic auth, a VPN, or add your own
  login before relying on it for anything sensitive
- `/api/inbound` checks an `x-webhook-secret` header against `WEBHOOK_SECRET`
  — set a real random value before exposing it publicly

## Upgrade path: real-time instead of polling

IMAP polling checks every `EMAIL_POLL_SECONDS` (default 60s) — fine for
internal use, but not instant. If you later register a domain, you can switch
to a provider with true inbound webhooks (SendGrid Inbound Parse, Mailgun
Routes, Postmark Inbound) so mail hits the app the moment it arrives:

1. Point that provider's MX record at the domain you'll receive mail on
2. Configure the provider to POST parsed emails to
   `https://your-deployed-app.com/api/inbound`
   with header `x-webhook-secret: <your WEBHOOK_SECRET>`
   and JSON body `{ from, fromName, subject, text, messageId, date }`
3. You can leave the IMAP poller running too, or remove the `poller.start()`
   call in `server/index.js` if you no longer need it

Nothing else in the app changes — both paths call the same
`server/email-ingest.js` logic.

## Project structure

```
internal-crm/
├── server/
│   ├── index.js          Express app entrypoint
│   ├── db.js              File-backed data layer (contacts + activities)
│   ├── email-ingest.js    Shared "turn an email into a CRM record" logic
│   ├── email-poller.js    IMAP polling loop
│   └── routes/
│       ├── contacts.js
│       ├── activities.js
│       └── inbound.js     Optional webhook (see Upgrade path)
├── public/                Frontend (no build step — plain HTML/CSS/JS)
├── data/db.json           Created automatically on first run
└── .env.example
```

## Limitations

- Single JSON file for storage — fine for one team's contact volume, not
  built for high concurrency or thousands of contacts. Swap `server/db.js`
  for Postgres/SQLite later without touching routes or the frontend if you
  outgrow it
- No authentication — see Security notes
- Plain-text email bodies only (HTML emails are stripped to text)
- One mailbox at a time per deployment
