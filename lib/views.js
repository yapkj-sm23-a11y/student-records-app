// HTML templates. Every value from the database or the user goes through esc()
// so student data can never inject HTML/JavaScript (XSS protection).
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const MESSAGES = {
  added: ['success', (n) => `Student "${n}" was added successfully.`],
  updated: ['success', (n) => `Student "${n}" was updated successfully.`],
  deleted: ['success', (n) => `Student "${n}" was deleted.`],
  notfound: ['error', () => 'That student record does not exist (it may have been deleted).'],
};

function flash(msg, name) {
  const m = MESSAGES[msg];
  if (!m) return '';
  return `<div class="flash flash-${m[0]}" role="status">${esc(m[1](name || ''))}<button class="flash-close" aria-label="Dismiss">&times;</button></div>`;
}

function layout({ title, body, info, active }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | Student Records</title>
<link rel="stylesheet" href="/public/style.css">
</head>
<body>
<header class="topbar">
  <a class="brand" href="/">Example University <span>Student Records</span></a>
  <nav>
    <a href="/" class="${active === 'list' ? 'active' : ''}">All students</a>
    <a href="/students/add" class="btn btn-primary ${active === 'add' ? 'active' : ''}">+ Add student</a>
  </nav>
</header>
<main class="container">
${body}
</main>
<footer class="footer">
  Served by instance <code>${esc(info.instanceId)}</code> in <code>${esc(info.az)}</code> (${esc(info.privateIp)})
</footer>
<script src="/public/app.js"></script>
</body>
</html>`;
}

function qs(base, changes) {
  const p = new URLSearchParams();
  const merged = { ...base, ...changes };
  for (const [k, v] of Object.entries(merged)) {
    if (v !== undefined && v !== null && v !== '' && !(k === 'page' && Number(v) === 1)) p.set(k, v);
  }
  const s = p.toString();
  return s ? `?${s}` : '';
}

const COLUMNS = [
  ['id', 'ID'],
  ['name', 'Name'],
  ['address', 'Address'],
  ['city', 'City'],
  ['state', 'State'],
  ['email', 'Email'],
  ['phone', 'Phone'],
];

function listPage({ rows, total, stats, states, filters, msg, name, info }) {
  const { q, state, sort, dir, page, size } = filters;
  const pages = Math.max(1, Math.ceil(total / size));
  const base = { q, state, sort, dir, size: size === 10 ? '' : size };
  const from = total ? (page - 1) * size + 1 : 0;
  const to = Math.min(page * size, total);

  const head = COLUMNS.map(([key, label]) => {
    const isSorted = sort === key;
    const nextDir = isSorted && dir === 'asc' ? 'desc' : 'asc';
    const arrow = isSorted ? (dir === 'asc' ? ' ▲' : ' ▼') : '';
    return `<th${isSorted ? ' aria-sort="' + (dir === 'asc' ? 'ascending' : 'descending') + '"' : ''}><a href="/${qs(base, { sort: key, dir: nextDir, page: 1 })}">${label}${arrow}</a></th>`;
  }).join('');

  const backQs = qs(base, { page }).slice(1);
  const body = rows
    .map(
      (r) => `<tr>
  <td data-label="ID">${esc(r.id)}</td>
  <td data-label="Name"><strong>${esc(r.name)}</strong></td>
  <td data-label="Address">${esc(r.address)}</td>
  <td data-label="City">${esc(r.city)}</td>
  <td data-label="State">${esc(r.state)}</td>
  <td data-label="Email"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></td>
  <td data-label="Phone">${esc(r.phone)}</td>
  <td class="actions">
    <a class="btn btn-small" href="/students/${esc(r.id)}/edit">Edit</a>
    <form method="post" action="/students/${esc(r.id)}/delete" class="js-delete" data-name="${esc(r.name)}">
      <input type="hidden" name="back" value="${esc(backQs)}">
      <button type="submit" class="btn btn-small btn-danger">Delete</button>
    </form>
  </td>
</tr>`
    )
    .join('');

  const empty =
    q || state
      ? `<div class="empty"><p>No students match your search.</p><a class="btn" href="/">Clear filters</a></div>`
      : `<div class="empty"><p>No student records yet.</p><a class="btn btn-primary" href="/students/add">Add the first student</a></div>`;

  // Compact page list: 1 … 4 5 [6] 7 8 … 20
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const pager =
    pages > 1
      ? `<nav class="pager" aria-label="Pagination">
  ${page > 1 ? `<a href="/${qs(base, { page: page - 1 })}">‹ Prev</a>` : '<span class="disabled">‹ Prev</span>'}
  ${nums.map((n) => (n === '…' ? '<span class="gap">…</span>' : n === page ? `<span class="current">${n}</span>` : `<a href="/${qs(base, { page: n })}">${n}</a>`)).join('')}
  ${page < pages ? `<a href="/${qs(base, { page: page + 1 })}">Next ›</a>` : '<span class="disabled">Next ›</span>'}
</nav>`
      : '';

  const html = `
${flash(msg, name)}
<section class="stats">
  <div class="stat"><span class="stat-num">${esc(stats.total)}</span><span class="stat-label">Total students</span></div>
  <div class="stat"><span class="stat-num">${esc(stats.states)}</span><span class="stat-label">States</span></div>
  <div class="stat"><span class="stat-num">${esc(stats.cities)}</span><span class="stat-label">Cities</span></div>
  <div class="stat"><span class="stat-num stat-text">${esc(stats.topState)}</span><span class="stat-label">Top state</span></div>
</section>

<form class="toolbar" method="get" action="/">
  <input type="search" name="q" value="${esc(q)}" placeholder="Search name, email, city, phone…" aria-label="Search">
  <select name="state" aria-label="Filter by state">
    <option value="">All states</option>
    ${states.map((s) => `<option value="${esc(s)}"${s === state ? ' selected' : ''}>${esc(s)}</option>`).join('')}
  </select>
  <select name="size" aria-label="Rows per page">
    ${[10, 25, 50].map((n) => `<option value="${n}"${n === size ? ' selected' : ''}>${n} / page</option>`).join('')}
  </select>
  ${sort !== 'id' || dir !== 'asc' ? `<input type="hidden" name="sort" value="${esc(sort)}"><input type="hidden" name="dir" value="${esc(dir)}">` : ''}
  <button class="btn btn-primary" type="submit">Search</button>
  ${q || state ? '<a class="btn" href="/">Clear</a>' : ''}
  <a class="btn" href="/students/export.csv${qs({ q, state, sort, dir }, {})}">Export CSV</a>
</form>

<p class="summary">${total ? `Showing <strong>${from}–${to}</strong> of <strong>${total}</strong> student${total === 1 ? '' : 's'}` : ''}${q ? ` matching “${esc(q)}”` : ''}${state ? ` in ${esc(state)}` : ''}</p>

${
  rows.length
    ? `<div class="table-wrap"><table class="records">
<thead><tr>${head}<th>Actions</th></tr></thead>
<tbody>${body}</tbody>
</table></div>`
    : empty
}
${pager}

<dialog id="confirm-delete">
  <form method="dialog">
    <h2>Delete student?</h2>
    <p>Are you sure you want to delete <strong id="confirm-name"></strong>? This cannot be undone.</p>
    <div class="dialog-actions">
      <button class="btn" value="cancel">Cancel</button>
      <button class="btn btn-danger" value="confirm" id="confirm-yes">Yes, delete</button>
    </div>
  </form>
</dialog>`;
  return layout({ title: 'All students', body: html, info, active: 'list' });
}

function field(name, label, value, error, attrs = '', hint = '') {
  return `<div class="field${error ? ' has-error' : ''}">
  <label for="${name}">${label} <span class="req">*</span></label>
  <input id="${name}" name="${name}" value="${esc(value)}" ${attrs} aria-invalid="${error ? 'true' : 'false'}"${error ? ` aria-describedby="${name}-err"` : ''}>
  ${error ? `<p class="error" id="${name}-err">${esc(error)}</p>` : hint ? `<p class="hint">${hint}</p>` : ''}
</div>`;
}

function formPage({ mode, student, errors = {}, info }) {
  const isEdit = mode === 'edit';
  const s = student || {};
  const errCount = Object.keys(errors).length;
  const html = `
<div class="form-card">
  <a class="back" href="/">‹ Back to all students</a>
  <h1>${isEdit ? `Edit student <span class="muted">#${esc(s.id)}</span>` : 'Add a new student'}</h1>
  ${errCount ? `<div class="flash flash-error" role="alert">Please fix ${errCount} error${errCount > 1 ? 's' : ''} below.</div>` : ''}
  <form method="post" action="${isEdit ? `/students/${esc(s.id)}/edit` : '/students/add'}" novalidate class="js-validate">
    ${field('name', 'Full name', s.name, errors.name, 'required minlength="2" maxlength="100" autocomplete="name"')}
    ${field('address', 'Address', s.address, errors.address, 'required minlength="5" maxlength="255" autocomplete="street-address"')}
    <div class="row">
      ${field('city', 'City', s.city, errors.city, 'required minlength="2" maxlength="100"')}
      ${field('state', 'State', s.state, errors.state, 'required minlength="2" maxlength="100"')}
    </div>
    <div class="row">
      ${field('email', 'Email', s.email, errors.email, 'type="email" required maxlength="255" autocomplete="email"', 'Must be unique')}
      ${field('phone', 'Phone', s.phone, errors.phone, 'type="tel" required maxlength="20" autocomplete="tel"', 'e.g. 012-345 6789 or +6012-3456789')}
    </div>
    <div class="form-actions">
      <a class="btn" href="/">Cancel</a>
      <button class="btn btn-primary" type="submit">${isEdit ? 'Save changes' : 'Add student'}</button>
    </div>
  </form>
</div>`;
  return layout({ title: isEdit ? 'Edit student' : 'Add student', body: html, info, active: isEdit ? '' : 'add' });
}

function errorPage({ status, title, message, info }) {
  const html = `<div class="empty error-page"><h1>${esc(status)} – ${esc(title)}</h1><p>${esc(message)}</p><a class="btn btn-primary" href="/">Back to student list</a></div>`;
  return layout({ title, body: html, info });
}

module.exports = { listPage, formPage, errorPage, esc };
