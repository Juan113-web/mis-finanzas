// Servidor principal - App de Gestión de Finanzas Personales

// Si algo falla, se guarda el error en error.log y la ventana no se cierra
const fsLog = require('fs');
const pathLog = require('path');
const LOG_DIR = process.pkg ? pathLog.dirname(process.execPath) : process.cwd();
function errorFatal(err) {
  const texto = `[${new Date().toISOString()}] ${err && err.stack ? err.stack : err}\n`;
  try { fsLog.appendFileSync(pathLog.join(LOG_DIR, 'error.log'), texto); } catch {}
  console.error('\nOcurrió un error:\n' + texto);
  console.error('Presione Enter para cerrar...');
  process.stdin.resume();
  process.stdin.once('data', () => process.exit(1));
}
process.on('uncaughtException', errorFatal);
process.on('unhandledRejection', errorFatal);

require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const express = require('express');
const session = require('express-session');
const pool = require('./db');
const { requireAuth, medirRendimiento } = require('./middleware');

// Modo exportación: MisFinanzas.exe --exportar  -> genera finanzas_export.sql
if (process.argv.includes('--exportar')) {
  if (!pool.exportarSQL) { console.log('La exportación integrada solo aplica a la versión SQLite. Use mysqldump.'); process.exit(1); }
  pool.exportarSQL().then(archivo => {
    console.log('Base de datos exportada en:\n  ' + archivo);
    setTimeout(() => process.exit(0), 3000);
  });
  return;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Cabeceras de seguridad básicas (ISO/IEC 27002)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(medirRendimiento);
app.use(session({
  name: 'finanzas.sid',
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'strict', maxAge: 1000 * 60 * 60 * 2 } // sesión de 2 horas
}));

// Rutas de la API
app.use('/api/auth', require('./routes/auth'));
app.use('/api', requireAuth, require('./routes/finanzas'));

// Frontend
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/', (req, res) => res.redirect(req.session.usuarioId ? '/app.html' : '/login.html'));

// Manejo centralizado de errores (fiabilidad - ISO/IEC 25010)
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  res.status(500).json({ error: 'Ocurrió un error interno. Intente de nuevo.' });
});

function abrirNavegador(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function iniciar(puerto, intentos = 0) {
  const server = app.listen(puerto, async () => {
    try {
      await pool.query('SELECT 1');
      console.log(`Base de datos lista${pool.DB_FILE ? ': ' + pool.DB_FILE : ' (MySQL)'}`);
    } catch (e) {
      console.error('No se pudo conectar a la base de datos:', e.message);
    }
    const url = `http://localhost:${puerto}`;
    console.log('\n  Mis Finanzas está funcionando en ' + url);
    console.log('  Usuario demo: demo@finanzas.com  /  clave1234');
    console.log('\n  No cierre esta ventana mientras use la aplicación.\n');
    if (process.pkg || process.env.ABRIR_NAVEGADOR === '1') abrirNavegador(url);
  });
  server.on('error', err => {
    if (err.code === 'EADDRINUSE' && intentos < 10) return iniciar(puerto + 1, intentos + 1);
    console.error('No se pudo iniciar el servidor:', err.message);
  });
}

iniciar(PORT);
