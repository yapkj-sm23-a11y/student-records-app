// Database layer.
// Credentials come from environment variables (Phase 2, local MySQL)
// or from AWS Secrets Manager (Phase 3+, Amazon RDS) - never hardcoded.
const mysql = require('mysql2/promise');

const SORTABLE = ['id', 'name', 'address', 'city', 'state', 'email', 'phone'];

let poolPromise = null;

async function loadConfig() {
  if (process.env.APP_DB_HOST) {
    return {
      host: process.env.APP_DB_HOST,
      user: process.env.APP_DB_USER,
      password: process.env.APP_DB_PASSWORD,
      database: process.env.APP_DB_NAME || 'STUDENTS',
      source: 'environment variables',
    };
  }
  // Uses the instance's IAM role (LabInstanceProfile -> LabRole) to read the secret.
  const AWS = require('aws-sdk');
  const client = new AWS.SecretsManager({ region: process.env.AWS_REGION || 'us-east-1' });
  const secretId = process.env.APP_SECRET_NAME || 'Mydbsecret';
  const data = await client.getSecretValue({ SecretId: secretId }).promise();
  const s = JSON.parse(data.SecretString);
  return {
    host: s.host,
    user: s.user || s.username,
    password: s.password,
    database: s.db || s.dbname || 'STUDENTS',
    source: `Secrets Manager (${secretId})`,
  };
}

function getPool() {
  if (!poolPromise) {
    poolPromise = loadConfig()
      .then((cfg) => {
        console.log(`DB config loaded from ${cfg.source}, host=${cfg.host}`);
        return mysql.createPool({
          host: cfg.host,
          user: cfg.user,
          password: cfg.password,
          database: cfg.database,
          waitForConnections: true,
          // 15 per instance x max 4 instances = 60, safely under db.t3.micro's max_connections
          connectionLimit: Number(process.env.APP_DB_POOL_SIZE) || 15,
          // Fail fast with a 503 instead of letting requests hang when overloaded
          queueLimit: Number(process.env.APP_DB_QUEUE_LIMIT) || 200,
          connectTimeout: 5000,
          enableKeepAlive: true,
        });
      })
      .catch((err) => {
        poolPromise = null; // retry on the next request
        throw err;
      });
  }
  return poolPromise;
}

async function query(sql, params = []) {
  const pool = await getPool();
  const [rows] = await pool.query(sql, params);
  return rows;
}

function buildWhere({ q, state }) {
  const clauses = [];
  const params = [];
  if (q) {
    const like = `%${q}%`;
    clauses.push('(name LIKE ? OR email LIKE ? OR city LIKE ? OR state LIKE ? OR phone LIKE ? OR address LIKE ?)');
    params.push(like, like, like, like, like, like);
  }
  if (state) {
    clauses.push('state = ?');
    params.push(state);
  }
  return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

function orderBy(sort, dir) {
  const col = SORTABLE.includes(sort) ? sort : 'id';
  const d = dir === 'desc' ? 'DESC' : 'ASC';
  return `ORDER BY ${col} ${d}`;
}

module.exports = {
  SORTABLE,

  async list({ q, state, sort, dir, page, size }) {
    const { where, params } = buildWhere({ q, state });
    const offset = (page - 1) * size;
    // Run the count and the page query in parallel to cut response time
    const [[{ total }], rows] = await Promise.all([
      query(`SELECT COUNT(*) AS total FROM students ${where}`, params),
      query(`SELECT * FROM students ${where} ${orderBy(sort, dir)} LIMIT ? OFFSET ?`, [...params, size, offset]),
    ]);
    return { rows, total };
  },

  async all({ q, state, sort, dir }) {
    const { where, params } = buildWhere({ q, state });
    return query(`SELECT * FROM students ${where} ${orderBy(sort, dir)}`, params);
  },

  async stats() {
    const [s] = await query(
      'SELECT COUNT(*) AS total, COUNT(DISTINCT state) AS states, COUNT(DISTINCT city) AS cities FROM students'
    );
    const top = await query(
      'SELECT state, COUNT(*) AS n FROM students GROUP BY state ORDER BY n DESC, state ASC LIMIT 1'
    );
    return { ...s, topState: top[0] ? `${top[0].state} (${top[0].n})` : '-' };
  },

  async states() {
    const rows = await query('SELECT DISTINCT state FROM students ORDER BY state');
    return rows.map((r) => r.state);
  },

  async get(id) {
    const rows = await query('SELECT * FROM students WHERE id = ?', [id]);
    return rows[0] || null;
  },

  async emailExists(email, excludeId = 0) {
    const rows = await query('SELECT id FROM students WHERE LOWER(email) = LOWER(?) AND id <> ? LIMIT 1', [
      email,
      excludeId,
    ]);
    return rows.length > 0;
  },

  async create(s) {
    const r = await query(
      'INSERT INTO students (name, address, city, state, email, phone) VALUES (?, ?, ?, ?, ?, ?)',
      [s.name, s.address, s.city, s.state, s.email, s.phone]
    );
    return r.insertId;
  },

  async update(id, s) {
    const r = await query(
      'UPDATE students SET name = ?, address = ?, city = ?, state = ?, email = ?, phone = ? WHERE id = ?',
      [s.name, s.address, s.city, s.state, s.email, s.phone, id]
    );
    return r.affectedRows > 0;
  },

  async remove(id) {
    const r = await query('DELETE FROM students WHERE id = ?', [id]);
    return r.affectedRows > 0;
  },

  async ping() {
    await query('SELECT 1');
  },

  async close() {
    if (poolPromise) {
      try {
        (await poolPromise).end();
      } catch (_) {
        /* ignore */
      }
    }
  },
};
