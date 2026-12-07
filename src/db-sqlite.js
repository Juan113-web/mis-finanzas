// Base de datos SQLite embebida (versión portable / ejecutable .exe)
// Expone la misma interfaz que mysql2 (pool.query) para no cambiar las rutas.
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js/dist/sql-wasm.js');

// Carpeta donde se guarda el archivo de la BD: junto al .exe, o en /data en desarrollo
const BASE_DIR = process.pkg ? path.dirname(process.execPath) : path.join(__dirname, '..', 'data');
const DB_FILE = path.join(BASE_DIR, 'finanzas.db');

const ESQUEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  creado_en     TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS categorias (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  tipo       TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto')),
  usuario_id INTEGER NULL REFERENCES usuarios(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS movimientos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  categoria_id INTEGER NOT NULL REFERENCES categorias(id),
  tipo         TEXT NOT NULL CHECK (tipo IN ('ingreso','gasto')),
  monto        REAL NOT NULL CHECK (monto > 0),
  descripcion  TEXT NULL,
  fecha        TEXT NOT NULL,
  creado_en    TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mov_usuario_fecha ON movimientos(usuario_id, fecha);
CREATE TABLE IF NOT EXISTS presupuestos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  categoria_id INTEGER NOT NULL REFERENCES categorias(id) ON DELETE CASCADE,
  mes          TEXT NOT NULL,
  monto        REAL NOT NULL CHECK (monto > 0),
  UNIQUE (usuario_id, categoria_id, mes)
);`;

const CATEGORIAS = [
  ['Salario', 'ingreso'], ['Freelance', 'ingreso'], ['Ventas', 'ingreso'], ['Otros ingresos', 'ingreso'],
  ['Alimentación', 'gasto'], ['Transporte', 'gasto'], ['Vivienda', 'gasto'], ['Servicios', 'gasto'],
  ['Educación', 'gasto'], ['Salud', 'gasto'], ['Entretenimiento', 'gasto'], ['Otros gastos', 'gasto']
];

// Traduce las pocas funciones propias de MySQL usadas en las rutas a SQLite
function traducir(sql) {
  return sql
    .replace(/DATE_FORMAT\(([^,]+),\s*["']%Y-%m["']\)/g, "strftime('%Y-%m', $1)")
    .replace(/DATE_SUB\(CURDATE\(\),\s*INTERVAL\s+(\d+)\s+MONTH\)/g, "date('now', '-$1 months')")
    .replace(/ON DUPLICATE KEY UPDATE monto = VALUES\(monto\)/g,
      'ON CONFLICT(usuario_id, categoria_id, mes) DO UPDATE SET monto = excluded.monto');
}

let db;
const listo = (async () => {
  const wasmBinary = fs.readFileSync(path.join(path.dirname(require.resolve('sql.js/dist/sql-wasm.js')), 'sql-wasm.wasm'));
  const SQL = await initSqlJs({ wasmBinary });
  fs.mkdirSync(BASE_DIR, { recursive: true });
  const existe = fs.existsSync(DB_FILE);
  db = existe ? new SQL.Database(fs.readFileSync(DB_FILE)) : new SQL.Database();
  db.exec(ESQUEMA);
  const [{ values }] = db.exec('SELECT COUNT(*) FROM categorias');
  if (values[0][0] === 0) {
    const st = db.prepare('INSERT INTO categorias (nombre, tipo) VALUES (?, ?)');
    CATEGORIAS.forEach(c => st.run(c));
    st.free();
    await datosDemo();
  }
  guardar();
})();

// Usuario y movimientos de ejemplo para presentar la app
async function datosDemo() {
  const bcrypt = require('bcryptjs');
  const hash = await bcrypt.hash('clave1234', 10);
  db.run('INSERT INTO usuarios (nombre, email, password_hash) VALUES (?, ?, ?)', ['Usuario Demo', 'demo@finanzas.com', hash]);
  const uid = db.exec('SELECT last_insert_rowid()')[0].values[0][0];
  const hoy = new Date();
  const fecha = (mesesAtras, dia) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - mesesAtras, Math.min(dia, mesesAtras === 0 ? hoy.getDate() : 28));
    return d.toISOString().slice(0, 10);
  };
  const mov = [
    [2, 1, 'ingreso', 2500000, 'Salario', 1], [2, 5, 'gasto', 420000, 'Mercado', 5], [2, 7, 'gasto', 900000, 'Arriendo', 3],
    [1, 1, 'ingreso', 2500000, 'Salario', 1], [1, 2, 'ingreso', 600000, 'Proyecto web', 15], [1, 5, 'gasto', 380000, 'Mercado', 6],
    [1, 7, 'gasto', 900000, 'Arriendo', 3], [1, 6, 'gasto', 140000, 'TransMilenio', 10],
    [0, 1, 'ingreso', 2500000, 'Salario', 1], [0, 7, 'gasto', 900000, 'Arriendo', 2], [0, 5, 'gasto', 350000, 'Mercado', 3],
    [0, 8, 'gasto', 210000, 'Internet y luz', 4], [0, 11, 'gasto', 120000, 'Cine', 5], [0, 6, 'gasto', 95000, 'TransMilenio', 6]
  ];
  const st = db.prepare('INSERT INTO movimientos (usuario_id, categoria_id, tipo, monto, descripcion, fecha) VALUES (?, ?, ?, ?, ?, ?)');
  mov.forEach(([m, cat, tipo, monto, desc, dia]) => st.run([uid, cat, tipo, monto, desc, fecha(m, dia)]));
  st.free();
  const mes = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
  db.run('INSERT INTO presupuestos (usuario_id, categoria_id, mes, monto) VALUES (?, 5, ?, 400000), (?, 11, ?, 100000)', [uid, mes, uid, mes]);
}

function guardar() {
  fs.writeFileSync(DB_FILE, Buffer.from(db.export()));
}

const pool = {
  async query(sql, params = []) {
    await listo;
    sql = traducir(sql);
    params = params.map(p => (p === undefined ? null : p));
    if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) {
      const st = db.prepare(sql);
      st.bind(params);
      const rows = [];
      while (st.step()) rows.push(st.getAsObject());
      st.free();
      return [rows];
    }
    db.run(sql, params);
    const insertId = db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    const affectedRows = db.getRowsModified();
    guardar();
    return [{ insertId, affectedRows }];
  },

  // Genera un respaldo .sql de toda la base de datos (para la entrega)
  async exportarSQL() {
    await listo;
    const lineas = ['-- Export de la base de datos Mis Finanzas (SQLite)', `-- Generado: ${new Date().toISOString()}`, 'PRAGMA foreign_keys = OFF;', 'BEGIN TRANSACTION;'];
    const tablas = db.exec("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0].values;
    for (const [nombre, ddl] of tablas) {
      lineas.push('', `DROP TABLE IF EXISTS ${nombre};`, ddl + ';');
      const res = db.exec(`SELECT * FROM ${nombre}`)[0];
      if (!res) continue;
      for (const fila of res.values) {
        const vals = fila.map(v => (v === null ? 'NULL' : typeof v === 'number' ? v : `'${String(v).replace(/'/g, "''")}'`));
        lineas.push(`INSERT INTO ${nombre} (${res.columns.join(', ')}) VALUES (${vals.join(', ')});`);
      }
    }
    lineas.push('', 'COMMIT;');
    const archivo = path.join(BASE_DIR, 'finanzas_export.sql');
    fs.writeFileSync(archivo, lineas.join('\n'), 'utf8');
    return archivo;
  },

  DB_FILE
};

module.exports = pool;
