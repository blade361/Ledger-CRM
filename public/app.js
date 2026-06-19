const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');

// ---------- helpers ----------

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeAgo(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}

function postmarkTime(iso) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return { day, time };
}

function tagClass(status) {
  return {
    Lead: 'tag-lead',
    Active: 'tag-active',
    Customer: 'tag-customer',
    Inactive: 'tag-inactive'
  }[status] || 'tag-lead';
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  toastRoot.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || 'Request failed');
  }
  if (res.status === 204) return null;
  return res.json();
}

// ---------- router ----------

function setActiveNav(route) {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', route.startsWith(btn.dataset.route) && btn.dataset.route !== '#/' || route === btn.dataset.route);
  });
}

async function router() {
  const hash = location.hash || '#/';
  modalRoot.innerHTML = '';

  if (hash === '#/' || hash === '') {
    setActiveNav('#/');
    await renderDashboard();
  } else if (hash === '#/contacts') {
    setActiveNav('#/contacts');
    await renderContacts();
  } else if (hash.startsWith('#/contacts/')) {
    setActiveNav('#/contacts');
    const id = hash.split('/')[2];
    await renderContactDetail(id);
  } else {
    app.innerHTML = '<p>Not found.</p>';
  }
}

window.addEventListener('hashchange', router);
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => { location.hash = btn.dataset.route; });
});

// ---------- dashboard ----------

async function renderDashboard() {
  app.innerHTML = '<p class="page-sub">Loading…</p>';
  const [stats, recent] = await Promise.all([
    api('/activities/stats'),
    api('/activities/recent?limit=20')
  ]);

  app.innerHTML = `
    <h1 class="page-title">Dashboard</h1>
    <p class="page-sub">Everything that's landed in the system, newest first.</p>

    <div class="stat-row">
      <div class="stat">
        <div class="stat-value">${stats.totalContacts}</div>
        <div class="stat-label">Contacts</div>
      </div>
      <div class="stat">
        <div class="stat-value">${stats.totalActivities}</div>
        <div class="stat-label">Logged activities</div>
      </div>
      <div class="stat">
        <div class="stat-value">${stats.emailsToday}</div>
        <div class="stat-label">Emails captured today</div>
      </div>
    </div>

    <div class="section-head"><h2>Recent activity</h2></div>
    <div class="timeline" id="recent-timeline"></div>
  `;

  const tl = document.getElementById('recent-timeline');
  if (recent.length === 0) {
    tl.innerHTML = `<div class="empty-state">Nothing logged yet. Once mail starts arriving, or you add a note to a contact, it'll show up here.</div>`;
    return;
  }
  tl.innerHTML = recent.map(a => timelineEntry(a, true)).join('');
}

function timelineEntry(a, showContactName) {
  const { day, time } = postmarkTime(a.occurred_at);
  const isEmail = a.type === 'email';
  const subject = escapeHtml(a.subject || '(no subject)');
  const snippet = escapeHtml((a.body || '').slice(0, 220));
  const nameBit = showContactName
    ? `<span class="tl-name-link" onclick="location.hash='#/contacts/${a.contact_id}'">${escapeHtml(a.contact_name)}</span>`
    : '';
  const fromBit = isEmail
    ? `<div class="tl-from">${nameBit}${showContactName && a.contact_email ? ' · ' : ''}${escapeHtml(a.contact_email || '')}</div>`
    : (showContactName ? `<div class="tl-from">${nameBit} · note</div>` : '');

  return `
    <div class="tl-entry">
      <div class="postmark ${isEmail ? '' : 'note'}">
        <div>${day}</div>
        <div>${time}</div>
      </div>
      <div class="tl-body">
        <div class="tl-top">
          <div class="tl-subject">${subject}</div>
          <div class="tl-time">${timeAgo(a.occurred_at)}</div>
        </div>
        ${fromBit}
        <div class="tl-snippet">${snippet}</div>
      </div>
    </div>
  `;
}

// ---------- contacts list ----------

let contactsSearchTimer = null;

async function renderContacts() {
  app.innerHTML = `
    <h1 class="page-title">Contacts</h1>
    <p class="page-sub">Auto-created from incoming mail, or added by hand.</p>
    <div class="toolbar">
      <input class="search-input" id="search-input" type="text" placeholder="Search name, email, or company…" />
      <button class="btn btn-primary" id="new-contact-btn">+ New contact</button>
    </div>
    <table class="ledger" id="contacts-table">
      <thead>
        <tr><th>Name</th><th>Email</th><th>Company</th><th>Status</th><th>Last activity</th></tr>
      </thead>
      <tbody id="contacts-body"></tbody>
    </table>
    <div id="contacts-empty"></div>
  `;

  document.getElementById('new-contact-btn').addEventListener('click', openNewContactModal);
  document.getElementById('search-input').addEventListener('input', (e) => {
    clearTimeout(contactsSearchTimer);
    contactsSearchTimer = setTimeout(() => loadContacts(e.target.value), 220);
  });

  await loadContacts('');
}

async function loadContacts(q) {
  const contacts = await api('/contacts' + (q ? `?q=${encodeURIComponent(q)}` : ''));
  const body = document.getElementById('contacts-body');
  const empty = document.getElementById('contacts-empty');

  if (contacts.length === 0) {
    document.getElementById('contacts-table').style.display = 'none';
    empty.innerHTML = `<div class="empty-state">No contacts yet. They'll appear automatically the first time someone emails the watched inbox — or add one now.</div>`;
    return;
  }
  document.getElementById('contacts-table').style.display = '';
  empty.innerHTML = '';

  body.innerHTML = contacts.map(c => `
    <tr onclick="location.hash='#/contacts/${c.id}'">
      <td class="cell-name">${escapeHtml(c.name)}</td>
      <td class="cell-email">${escapeHtml(c.email || '—')}</td>
      <td>${escapeHtml(c.company || '—')}</td>
      <td><span class="tag ${tagClass(c.status)}">${escapeHtml(c.status)}</span></td>
      <td class="tl-time">${timeAgo(c.updated_at)}</td>
    </tr>
  `).join('');
}

function openNewContactModal() {
  modalRoot.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal">
        <h3>New contact</h3>
        <div class="field"><label>Name</label><input type="text" id="f-name" /></div>
        <div class="field"><label>Email</label><input type="email" id="f-email" /></div>
        <div class="field"><label>Company</label><input type="text" id="f-company" /></div>
        <div class="field"><label>Phone</label><input type="tel" id="f-phone" /></div>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="modal-cancel">Cancel</button>
          <button class="btn btn-primary" id="modal-save">Save contact</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modal-backdrop') modalRoot.innerHTML = '';
  });
  document.getElementById('modal-cancel').addEventListener('click', () => modalRoot.innerHTML = '');
  document.getElementById('modal-save').addEventListener('click', async () => {
    const name = document.getElementById('f-name').value.trim();
    const email = document.getElementById('f-email').value.trim();
    const company = document.getElementById('f-company').value.trim();
    const phone = document.getElementById('f-phone').value.trim();
    if (!name && !email) { toast('Enter at least a name or email.'); return; }
    try {
      await api('/contacts', { method: 'POST', body: JSON.stringify({ name, email, company, phone }) });
      modalRoot.innerHTML = '';
      toast('Contact saved.');
      loadContacts('');
    } catch (err) {
      toast(err.message);
    }
  });
}

// ---------- contact detail ----------

async function renderContactDetail(id) {
  app.innerHTML = '<p class="page-sub">Loading…</p>';
  let contact;
  try {
    contact = await api(`/contacts/${id}`);
  } catch (err) {
    app.innerHTML = `<a class="back-link" href="#/contacts">&larr; Back to contacts</a><div class="empty-state">${escapeHtml(err.message)}</div>`;
    return;
  }

  app.innerHTML = `
    <a class="back-link" href="#/contacts">&larr; Back to contacts</a>
    <div class="detail-head">
      <div>
        <h1 class="page-title">${escapeHtml(contact.name)}</h1>
        <p class="page-sub">${escapeHtml(contact.email || 'No email on file')}</p>
      </div>
      <button class="btn btn-danger" id="delete-btn">Delete contact</button>
    </div>

    <div class="detail-grid">
      <div class="field"><label>Name</label><input type="text" id="f-name" value="${escapeHtml(contact.name)}" /></div>
      <div class="field"><label>Email</label><input type="email" id="f-email" value="${escapeHtml(contact.email || '')}" /></div>
      <div class="field"><label>Company</label><input type="text" id="f-company" value="${escapeHtml(contact.company || '')}" /></div>
      <div class="field"><label>Phone</label><input type="tel" id="f-phone" value="${escapeHtml(contact.phone || '')}" /></div>
      <div class="field">
        <label>Status</label>
        <select id="f-status">
          ${['Lead', 'Active', 'Customer', 'Inactive'].map(s => `<option ${s === contact.status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </div>
      <div class="field" style="display:flex; align-items:flex-end;">
        <button class="btn btn-primary" id="save-btn">Save changes</button>
      </div>
    </div>

    <div class="section-head"><h2>Add a note</h2></div>
    <div class="note-form">
      <textarea id="note-input" placeholder="Log a call, meeting, or note about this contact…"></textarea>
      <button class="btn btn-primary" id="note-save-btn" style="align-self:flex-start;">Add note</button>
    </div>

    <div class="section-head"><h2>Timeline</h2></div>
    <div class="timeline" id="contact-timeline"></div>
  `;

  const timelineEl = document.getElementById('contact-timeline');
  if (contact.activities.length === 0) {
    timelineEl.innerHTML = `<div class="empty-state">No activity yet. Emails from ${escapeHtml(contact.email || 'this contact')} will appear here automatically.</div>`;
  } else {
    timelineEl.innerHTML = contact.activities.map(a => timelineEntry({ ...a, contact_name: contact.name }, false)).join('');
  }

  document.getElementById('save-btn').addEventListener('click', async () => {
    const updates = {
      name: document.getElementById('f-name').value.trim(),
      email: document.getElementById('f-email').value.trim(),
      company: document.getElementById('f-company').value.trim(),
      phone: document.getElementById('f-phone').value.trim(),
      status: document.getElementById('f-status').value
    };
    try {
      await api(`/contacts/${id}`, { method: 'PUT', body: JSON.stringify(updates) });
      toast('Saved.');
      renderContactDetail(id);
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('delete-btn').addEventListener('click', async () => {
    if (!confirm(`Delete ${contact.name}? This removes their full activity history.`)) return;
    await api(`/contacts/${id}`, { method: 'DELETE' });
    toast('Contact deleted.');
    location.hash = '#/contacts';
  });

  document.getElementById('note-save-btn').addEventListener('click', async () => {
    const body = document.getElementById('note-input').value.trim();
    if (!body) return;
    try {
      await api(`/contacts/${id}/activities`, { method: 'POST', body: JSON.stringify({ type: 'note', body }) });
      toast('Note added.');
      renderContactDetail(id);
    } catch (err) {
      toast(err.message);
    }
  });
}

router();
