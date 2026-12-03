// Express application: routes for listing, searching, adding, editing,
// deleting and exporting student records, plus health-check endpoints.
const path = require('path');
const express = require('express');
const views = require('./lib/views');
const { validateStudent } = require('./lib/validate');

function createApp(db, info) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use('/public', express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

  // Basic security headers + which instance served the request (handy in load tests / curl -I).
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:",
      'X-Served-By': `${info.instanceId} (${info.az})`,
    });
    next();
  });

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const parseId = (v) => (/^\d{1,10}$/.test(String(v)) ? Number(v) : null);

  function readFilters(query) {
    const str = (v) => (typeof v === 'string' ? v.trim().slice(0, 100) : '');
    const sort = db.SORTABLE.includes(query.sort) ? query.sort : 'id';
    const dir = query.dir === 'desc' ? 'desc' : 'asc';
    const size = [10, 25, 50].includes(Number(query.size)) ? Number(query.size) : 10;
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    return { q: str(query.q), state: str(query.state), sort, dir, size, page };
  }

  // ---------- Health checks ----------
  // ALB health check target: app process is up (does not depend on the DB,
  // so a DB blip doesn't make the ALB mark every instance unhealthy).
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', instance: info.instanceId, az: info.az, uptimeSec: Math.round(process.uptime()) });
  });
  // Deeper check for troubleshooting: can this instance reach the database?
  app.get('/health/db', async (req, res) => {
    try {
      await db.ping();
      res.json({ status: 'ok', database: 'reachable', instance: info.instanceId });
    } catch (e) {
      res.status(503).json({ status: 'error', database: 'unreachable', error: e.code || e.message });
    }
  });

  // ---------- Summary cache ----------
  // Stats cards + state dropdown change rarely, so each instance caches them for 10 s.
  // This cuts DB queries per page view from 5 to 2 under load. Writes clear the cache.
  const CACHE_MS = Number(process.env.APP_CACHE_MS) || 10000;
  let summary = { at: 0, data: null, pending: null };
  function getSummary() {
    if (summary.data && Date.now() - summary.at < CACHE_MS) return Promise.resolve(summary.data);
    if (!summary.pending) {
      summary.pending = Promise.all([db.stats(), db.states()])
        .then(([stats, states]) => {
          summary = { at: Date.now(), data: { stats, states }, pending: null };
          return summary.data;
        })
        .catch((e) => {
          summary.pending = null;
          throw e;
        });
    }
    return summary.pending;
  }
  const clearSummary = () => {
    summary = { at: 0, data: null, pending: null };
  };

  // ---------- Read: list / search / filter / sort / paginate ----------
  const listHandler = wrap(async (req, res) => {
    const filters = readFilters(req.query);
    let { rows, total } = await db.list(filters);
    const pages = Math.max(1, Math.ceil(total / filters.size));
    if (filters.page > pages) {
      filters.page = pages;
      ({ rows, total } = await db.list(filters));
    }
    const { stats, states } = await getSummary();
    res.send(views.listPage({ rows, total, stats, states, filters, msg: req.query.msg, name: req.query.name, info }));
  });
  app.get('/', listHandler);
  app.get('/students', listHandler);

  // ---------- Export CSV (respects current search/filter/sort) ----------
  app.get(
    '/students/export.csv',
    wrap(async (req, res) => {
      const rows = await db.all(readFilters(req.query));
      const cell = (v) => {
        let s = String(v ?? '');
        if (/^[=@\t\r]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [['id', 'name', 'address', 'city', 'state', 'email', 'phone'].join(',')];
      for (const r of rows) lines.push([r.id, r.name, r.address, r.city, r.state, r.email, r.phone].map(cell).join(','));
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="students-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send('﻿' + lines.join('\r\n'));
    })
  );

  // ---------- Create ----------
  app.get('/students/add', (req, res) => res.send(views.formPage({ mode: 'add', info })));
  app.post(
    '/students/add',
    wrap(async (req, res) => {
      const { data, errors, ok } = validateStudent(req.body);
      if (ok && (await db.emailExists(data.email))) errors.email = 'This email is already used by another student.';
      if (Object.keys(errors).length) {
        return res.status(422).send(views.formPage({ mode: 'add', student: data, errors, info }));
      }
      await db.create(data);
      clearSummary();
      res.redirect(303, `/?msg=added&name=${encodeURIComponent(data.name)}`);
    })
  );

  // ---------- Update ----------
  app.get(
    '/students/:id/edit',
    wrap(async (req, res) => {
      const id = parseId(req.params.id);
      const student = id && (await db.get(id));
      if (!student) return res.redirect(303, '/?msg=notfound');
      res.send(views.formPage({ mode: 'edit', student, info }));
    })
  );
  app.post(
    '/students/:id/edit',
    wrap(async (req, res) => {
      const id = parseId(req.params.id);
      if (!id || !(await db.get(id))) return res.redirect(303, '/?msg=notfound');
      const { data, errors, ok } = validateStudent(req.body);
      if (ok && (await db.emailExists(data.email, id))) errors.email = 'This email is already used by another student.';
      if (Object.keys(errors).length) {
        return res.status(422).send(views.formPage({ mode: 'edit', student: { ...data, id }, errors, info }));
      }
      await db.update(id, data);
      clearSummary();
      res.redirect(303, `/?msg=updated&name=${encodeURIComponent(data.name)}`);
    })
  );

  // ---------- Delete (POST only, after confirmation dialog) ----------
  app.post(
    '/students/:id/delete',
    wrap(async (req, res) => {
      const id = parseId(req.params.id);
      const student = id && (await db.get(id));
      if (!student) return res.redirect(303, '/?msg=notfound');
      await db.remove(id);
      clearSummary();
      // Return to the same page/search the user was on.
      const back = new URLSearchParams(typeof req.body.back === 'string' ? req.body.back : '');
      const keep = new URLSearchParams();
      for (const k of ['q', 'state', 'sort', 'dir', 'size', 'page']) if (back.get(k)) keep.set(k, back.get(k).slice(0, 100));
      keep.set('msg', 'deleted');
      keep.set('name', student.name);
      res.redirect(303, `/?${keep.toString()}`);
    })
  );

  // ---------- 404 + error handling ----------
  app.use((req, res) =>
    res.status(404).send(views.errorPage({ status: 404, title: 'Page not found', message: 'The page you requested does not exist.', info }))
  );
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ->`, err.code || '', err.message);
    res.status(503).send(
      views.errorPage({
        status: 503,
        title: 'Service temporarily unavailable',
        message: 'We could not reach the student database. Please try again in a moment.',
        info,
      })
    );
  });

  return app;
}

module.exports = { createApp };
