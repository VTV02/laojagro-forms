import { createClient } from '@libsql/client';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');

export const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').trim();
export const TURSO_TOKEN = (process.env.TURSO_AUTH_TOKEN || '').trim();
export const isTurso = Boolean(TURSO_URL);

if (!isTurso) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'compost_log.sqlite');

export const client = isTurso
  ? createClient({
      url: TURSO_URL,
      authToken: TURSO_TOKEN || undefined,
    })
  : createClient({
      url: `file:${DB_PATH}`,
    });

// JWT / HMAC token signing secret
let JWT_SECRET = process.env.JWT_SECRET ? String(process.env.JWT_SECRET).trim() : '';
if (!JWT_SECRET) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const SECRET_FILE = path.join(DATA_DIR, '.jwt_secret');
  if (fs.existsSync(SECRET_FILE)) {
    JWT_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    JWT_SECRET = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, JWT_SECRET, { mode: 0o600 });
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

export function signToken(payload) {
  const data = {
    ...payload,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

// Convert libSQL Row (which has both numeric & named keys) to a clean plain JS object
function rowToObj(columns, row) {
  if (!row) return null;
  const obj = {};
  for (let i = 0; i < columns.length; i++) {
    const v = row[i];
    obj[columns[i]] = typeof v === 'bigint' ? Number(v) : v;
  }
  return obj;
}

export async function dbAll(sql, args = []) {
  const rs = await client.execute({ sql, args });
  return rs.rows.map((r) => rowToObj(rs.columns, r));
}

export async function dbGet(sql, args = []) {
  const rs = await client.execute({ sql, args });
  if (!rs.rows.length) return null;
  return rowToObj(rs.columns, rs.rows[0]);
}

export async function dbRun(sql, args = []) {
  return client.execute({ sql, args });
}

export async function dbExec(sql) {
  return client.executeMultiple(sql);
}

export async function dbBatch(statements) {
  return client.batch(statements, 'write');
}

export async function closeDb() {
  try {
    if (!isTurso) {
      await client.execute('PRAGMA wal_checkpoint(TRUNCATE);');
    }
    client.close();
  } catch {
    // ignore close errors during shutdown
  }
}

async function hasColumn(tableName, colName) {
  const cols = await dbAll(`PRAGMA table_info(${tableName})`);
  return cols.some((c) => c.name === colName);
}

function trimTrailingNulls(arr) {
  const out = [...arr];
  while (out.length > 0 && (out[out.length - 1] === null || out[out.length - 1] === undefined)) {
    out.pop();
  }
  return out;
}

export async function initDb() {
  if (!isTurso) {
    await dbRun('PRAGMA journal_mode = WAL;');
    await dbRun('PRAGMA busy_timeout = 5000;');
  }
  await dbRun('PRAGMA foreign_keys = ON;');

  await dbExec(`
    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name_vi TEXT NOT NULL,
      name_lo TEXT NOT NULL,
      description_vi TEXT DEFAULT '',
      description_lo TEXT DEFAULT '',
      accent TEXT DEFAULT 'emerald',
      sort_order INTEGER NOT NULL DEFAULT 10,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS form_definitions (
      id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL,
      form_code TEXT UNIQUE NOT NULL,
      title_vi TEXT NOT NULL,
      title_lo TEXT NOT NULL,
      description_vi TEXT DEFAULT '',
      description_lo TEXT DEFAULT '',
      effective_date TEXT DEFAULT '14/02/2024',
      module_key TEXT NOT NULL DEFAULT 'generic',
      status TEXT NOT NULL DEFAULT 'active',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'worker',
      department_id TEXT,
      preferred_lang TEXT NOT NULL DEFAULT 'both',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS compost_batches (
      id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL DEFAULT 'dept-tc',
      form_code TEXT NOT NULL DEFAULT 'G-LJ-TC-08-F1',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      batch_code TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      year INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      t0_d1 REAL,
      t0_d2 REAL,
      t0_d3 REAL,
      t0_d4 REAL,
      t0_d5 REAL,
      t0_d6 REAL,
      t0_temps TEXT NOT NULL DEFAULT '[]',
      turn1_date TEXT,
      t1_d1 REAL,
      t1_d2 REAL,
      t1_d3 REAL,
      t1_d4 REAL,
      t1_d5 REAL,
      t1_d6 REAL,
      t1_temps TEXT NOT NULL DEFAULT '[]',
      white_mold TEXT,
      turn2_date TEXT,
      t2_d1 REAL,
      t2_d2 REAL,
      t2_d3 REAL,
      t2_d4 REAL,
      t2_d5 REAL,
      t2_temps TEXT NOT NULL DEFAULT '[]',
      turn3_date TEXT,
      estimated_output TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      field_meta TEXT NOT NULL DEFAULT '{}',
      created_by TEXT,
      updated_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_batches_year_start ON compost_batches(year, start_date);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT,
      action TEXT NOT NULL,
      username TEXT,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing SQLite databases
  const migrations = [
    ['users', 'department_id', `ALTER TABLE users ADD COLUMN department_id TEXT;`],
    ['compost_batches', 'department_id', `ALTER TABLE compost_batches ADD COLUMN department_id TEXT NOT NULL DEFAULT 'dept-tc';`],
    ['compost_batches', 'form_code', `ALTER TABLE compost_batches ADD COLUMN form_code TEXT NOT NULL DEFAULT 'G-LJ-TC-08-F1';`],
    ['compost_batches', 'is_pinned', `ALTER TABLE compost_batches ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;`],
    ['compost_batches', 't0_temps', `ALTER TABLE compost_batches ADD COLUMN t0_temps TEXT NOT NULL DEFAULT '[]';`],
    ['compost_batches', 't1_temps', `ALTER TABLE compost_batches ADD COLUMN t1_temps TEXT NOT NULL DEFAULT '[]';`],
    ['compost_batches', 't2_temps', `ALTER TABLE compost_batches ADD COLUMN t2_temps TEXT NOT NULL DEFAULT '[]';`],
    ['compost_batches', 'field_meta', `ALTER TABLE compost_batches ADD COLUMN field_meta TEXT NOT NULL DEFAULT '{}';`],
  ];
  for (const [table, col, ddl] of migrations) {
    if (!(await hasColumn(table, col))) {
      await dbRun(ddl);
    }
  }

  // Backfill t0_temps/t1_temps/t2_temps from legacy fixed columns
  const allRowsForMigration = await dbAll('SELECT * FROM compost_batches');
  for (const row of allRowsForMigration) {
    let changed = false;
    let t0 = [];
    let t1 = [];
    let t2 = [];
    try { t0 = JSON.parse(row.t0_temps || '[]'); } catch { t0 = []; }
    try { t1 = JSON.parse(row.t1_temps || '[]'); } catch { t1 = []; }
    try { t2 = JSON.parse(row.t2_temps || '[]'); } catch { t2 = []; }

    if (t0.length === 0) {
      const legacy = trimTrailingNulls([row.t0_d1, row.t0_d2, row.t0_d3, row.t0_d4, row.t0_d5, row.t0_d6]);
      if (legacy.length > 0) { t0 = legacy; changed = true; }
    }
    if (t1.length === 0) {
      const legacy = trimTrailingNulls([row.t1_d1, row.t1_d2, row.t1_d3, row.t1_d4, row.t1_d5, row.t1_d6]);
      if (legacy.length > 0) { t1 = legacy; changed = true; }
    }
    if (t2.length === 0) {
      const legacy = trimTrailingNulls([row.t2_d1, row.t2_d2, row.t2_d3, row.t2_d4, row.t2_d5]);
      if (legacy.length > 0) { t2 = legacy; changed = true; }
    }
    if (changed) {
      await dbRun(
        'UPDATE compost_batches SET t0_temps = ?, t1_temps = ?, t2_temps = ? WHERE id = ?',
        [JSON.stringify(t0), JSON.stringify(t1), JSON.stringify(t2), row.id]
      );
    }
  }

  // Seed Departments if empty
  const deptCount = (await dbGet('SELECT COUNT(*) AS cnt FROM departments'))?.cnt || 0;
  if (deptCount === 0) {
    const sql = `
      INSERT INTO departments (id, code, name_vi, name_lo, description_vi, description_lo, accent, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await dbBatch([
      { sql, args: ['dept-tc', 'TC', 'Ban Kỹ Thuật', 'ພະແນກເຕັກນິກ', 'Quản lý quy trình kỹ thuật, ủ phân hữu cơ & tiêu chuẩn nông trại', 'ຄຸ້ມຄອງຂະບວນການເຕັກນິກ', 'emerald', 1] },
      { sql, args: ['dept-lp', 'LP', 'Ban Chăn Nuôi', 'ພະແນກລ້ຽງສັດ', 'Nhật ký đàn gia súc, khẩu phần ăn & theo dõi thú y', 'ບັນທຶກການລ້ຽງສັດ', 'amber', 2] },
      { sql, args: ['dept-wh', 'WH', 'Phòng Kho Vận', 'ພະແນກສາງ ແລະ ຂົນສົ່ງ', 'Phiếu nhập xuất kho phân bón, vật tư & nguyên liệu', 'ໃບຮັບ-ຈ່າຍສາງຝຸ່ນ', 'sky', 3] },
      { sql, args: ['dept-qc', 'QC', 'Phòng Kiểm Soát Chất Lượng', 'ພະແນກກວດກາຄຸນນະພາບ', 'Biểu mẫu kiểm định chất lượng đầu vào & thành phẩm', 'ແບບຟອມກວດກາຄຸນນະພາບ', 'violet', 4] },
    ]);
  }

  // Seed Form Registry if empty
  const formCount = (await dbGet('SELECT COUNT(*) AS cnt FROM form_definitions'))?.cnt || 0;
  if (formCount === 0) {
    await dbRun(
      `INSERT INTO form_definitions (
        id, department_id, form_code, title_vi, title_lo,
        description_vi, description_lo, effective_date, module_key, status, is_pinned
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'form-tc-08-f1', 'dept-tc', 'G-LJ-TC-08-F1',
        'Nhật ký ủ phân', 'ບັນທຶກການໝັກຝຸ່ນ',
        'Theo dõi nhiệt độ 3 giai đoạn đảo phân, kiểm tra mốc trắng & sản lượng nhập kho ước tính',
        'ຕິດຕາມອຸນຫະພູມ 3 ໄລຍະການຄົນຝຸ່ນ, ກວດເຫັດຂາວ ແລະ ຄາດຄະເນປະລິມານຝຸ່ນເຂົ້າສາງ',
        '14/02/2024', 'compost_f1', 'active', 1,
      ]
    );
  }

  // Seed default users if empty
  const userCount = (await dbGet('SELECT COUNT(*) AS cnt FROM users'))?.cnt || 0;
  if (userCount === 0) {
    const sql = `
      INSERT INTO users (id, username, password_hash, full_name, role, department_id, preferred_lang)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    await dbBatch([
      { sql, args: [crypto.randomUUID(), 'admin', hashPassword('admin123'), 'Ban Giám Đốc / ຜູ້ບໍລິຫານລະບົບ', 'admin', null, 'both'] },
      { sql, args: [crypto.randomUUID(), 'quanly', hashPassword('123456'), 'Trưởng Ban Kỹ Thuật / ຫົວໜ້າພະແນກເຕັກນິກ', 'manager', 'dept-tc', 'vi'] },
      { sql, args: [crypto.randomUUID(), 'congnhan', hashPassword('123456'), 'Nhân viên Kỹ thuật ủ phân / ພະນັກງານເຕັກນິກ', 'worker', 'dept-tc', 'lo'] },
    ]);
  } else {
    await dbRun(`UPDATE users SET department_id = 'dept-tc' WHERE username IN ('quanly', 'congnhan') AND department_id IS NULL`);
  }

  // Seed sample batches if empty (disabled on production with SEED_SAMPLE_DATA=false)
  const batchCount = (await dbGet('SELECT COUNT(*) AS cnt FROM compost_batches'))?.cnt || 0;
  if (batchCount === 0 && process.env.SEED_SAMPLE_DATA !== 'false') {
    const sql = `
      INSERT INTO compost_batches (
        id, department_id, form_code, is_pinned, batch_code, location, year, start_date,
        t0_d1, t0_d2, t0_d3, t0_d4, t0_d5, t0_d6, t0_temps,
        turn1_date, t1_d1, t1_d2, t1_d3, t1_d4, t1_d5, t1_d6, t1_temps,
        white_mold, turn2_date, t2_d1, t2_d2, t2_d3, t2_d4, t2_d5, t2_temps,
        turn3_date, estimated_output, notes, status, created_by, updated_by
      ) VALUES (
        ?, 'dept-tc', 'G-LJ-TC-08-F1', ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?
      )
    `;
    await dbBatch([
      {
        sql,
        args: [
          crypto.randomUUID(), 0, 'MẺ-01', 'Ô ủ A1', 2026, '2026-10-25',
          45, 54, 62, 65, 64, 61, '[45,54,62,65,64,61]',
          '2026-10-31', 50, 58, 63, 64, 61, 59, '[50,58,63,64,61,59]',
          'yes', '2026-11-06', 52, 57, 60, 58, 55, '[52,57,60,58,55]',
          '2026-11-11', '18.5 tấn', 'Đạt chuẩn nhập kho / ຜ່ານມາດຕະຖານ', 'completed', 'quanly', 'quanly',
        ],
      },
      {
        sql,
        args: [
          crypto.randomUUID(), 0, 'MẺ-02', 'Ô ủ A2', 2026, '2026-11-02',
          43, 52, 60, 63, 62, 60, '[43,52,60,63,62,60]',
          '2026-11-08', 48, 56, 61, 62, 60, 58, '[48,56,61,62,60,58]',
          'no', '2026-11-14', 49, 54, 58, 57, 54, '[49,54,58,57,54]',
          '2026-11-19', '16.0 tấn', '', 'completed', 'congnhan', 'quanly',
        ],
      },
      {
        sql,
        args: [
          crypto.randomUUID(), 1, 'MẺ-03', 'Ô ủ B1', 2026, '2026-11-10',
          44, 53, 61, 64, 63, 61, '[44,53,61,64,63,61]',
          '2026-11-16', 49, 57, 62, 63, 61, 59, '[49,57,62,63,61,59]',
          'yes', '2026-11-22', 51, 56, null, null, null, '[51,56]',
          null, '', 'Đang theo dõi sau đảo lần 2', 'active', 'congnhan', 'congnhan',
        ],
      },
      {
        sql,
        args: [
          crypto.randomUUID(), 1, 'MẺ-04', 'Ô ủ B2', 2026, '2026-11-21',
          42, 51, 59, null, null, null, '[42,51,59]',
          null, null, null, null, null, null, null, '[]',
          null, null, null, null, null, null, null, '[]',
          null, '', 'Mẻ mới ủ', 'active', 'congnhan', 'congnhan',
        ],
      },
    ]);
  }

  // Safe backfill of per-field author attribution (field_meta) for legacy/seeded batches
  const rowsToBackfill = await dbAll(
    `SELECT * FROM compost_batches WHERE field_meta IS NULL OR field_meta = '' OR field_meta = '{}'`
  );
  if (rowsToBackfill.length > 0) {
    const userRows = await dbAll('SELECT username, full_name FROM users');
    const userMap = new Map(userRows.map((u) => [u.username, u.full_name]));

    for (const row of rowsToBackfill) {
      const username = row.updated_by || row.created_by || 'congnhan';
      const by = userMap.get(username) || username;
      const at = row.updated_at || row.created_at || new Date().toISOString();
      const meta = {};
      const stamp = (key) => {
        meta[key] = { by, username, at };
      };

      for (const k of ['start_date', 'turn1_date', 'white_mold', 'turn2_date', 'turn3_date', 'estimated_output']) {
        if (row[k] !== null && row[k] !== undefined && String(row[k]).trim() !== '') {
          stamp(k);
        }
      }
      const phaseSpecs = [
        ['t0', row.t0_temps, [row.t0_d1, row.t0_d2, row.t0_d3, row.t0_d4, row.t0_d5, row.t0_d6]],
        ['t1', row.t1_temps, [row.t1_d1, row.t1_d2, row.t1_d3, row.t1_d4, row.t1_d5, row.t1_d6]],
        ['t2', row.t2_temps, [row.t2_d1, row.t2_d2, row.t2_d3, row.t2_d4, row.t2_d5]],
      ];
      for (const [prefix, jsonStr, legacy] of phaseSpecs) {
        let arr = [];
        try { arr = JSON.parse(jsonStr || '[]'); } catch { arr = []; }
        if (!Array.isArray(arr) || arr.length === 0) arr = legacy;
        arr.forEach((v, idx) => {
          if (v !== null && v !== undefined && String(v).trim() !== '') {
            stamp(`${prefix}_d${idx + 1}`);
          }
        });
      }
      if (Object.keys(meta).length > 0) {
        await dbRun('UPDATE compost_batches SET field_meta = ? WHERE id = ?', [JSON.stringify(meta), row.id]);
      }
    }
  }
}

export async function exportJsonBackup() {
  const [departments, form_definitions, users, compost_batches, audit_logs] = await Promise.all([
    dbAll('SELECT * FROM departments ORDER BY sort_order ASC'),
    dbAll('SELECT * FROM form_definitions ORDER BY created_at ASC'),
    dbAll('SELECT id, username, full_name, role, department_id, preferred_lang, active, created_at FROM users ORDER BY created_at ASC'),
    dbAll('SELECT * FROM compost_batches ORDER BY start_date ASC, created_at ASC'),
    dbAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 1000'),
  ]);
  return {
    exported_at: new Date().toISOString(),
    storage_mode: isTurso ? 'turso' : 'local_sqlite',
    departments,
    form_definitions,
    users,
    compost_batches,
    audit_logs,
  };
}
