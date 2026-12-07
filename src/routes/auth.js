// Registro, inicio y cierre de sesión
const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { validarRegistro } = require('../validaciones');

const router = express.Router();

// Bloqueo simple por intentos fallidos (ISO/IEC 27002 - acceso seguro)
const intentos = new Map();
const MAX_INTENTOS = 5;
const BLOQUEO_MS = 5 * 60 * 1000;

router.post('/registro', async (req, res, next) => {
  try {
    const errores = validarRegistro(req.body);
    if (errores.length) return res.status(400).json({ error: errores.join('. ') });

    const email = req.body.email.trim().toLowerCase();
    const [existe] = await pool.query('SELECT id FROM usuarios WHERE email = ?', [email]);
    if (existe.length) return res.status(409).json({ error: 'Ya existe una cuenta con ese correo' });

    const hash = await bcrypt.hash(req.body.password, 10);
    const [r] = await pool.query(
      'INSERT INTO usuarios (nombre, email, password_hash) VALUES (?, ?, ?)',
      [req.body.nombre.trim(), email, hash]
    );
    req.session.usuarioId = r.insertId;
    req.session.nombre = req.body.nombre.trim();
    res.status(201).json({ id: r.insertId, nombre: req.session.nombre });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const reg = intentos.get(email);
    if (reg && reg.count >= MAX_INTENTOS && Date.now() - reg.ultimo < BLOQUEO_MS) {
      return res.status(429).json({ error: 'Demasiados intentos. Intente de nuevo en 5 minutos' });
    }

    const [rows] = await pool.query('SELECT * FROM usuarios WHERE email = ?', [email]);
    const usuario = rows[0];
    const ok = usuario && await bcrypt.compare(String(req.body.password || ''), usuario.password_hash);
    if (!ok) {
      intentos.set(email, { count: (reg?.count || 0) + 1, ultimo: Date.now() });
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    intentos.delete(email);
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.usuarioId = usuario.id;
      req.session.nombre = usuario.nombre;
      res.json({ id: usuario.id, nombre: usuario.nombre });
    });
  } catch (e) { next(e); }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('finanzas.sid');
    res.json({ ok: true });
  });
});

router.get('/sesion', (req, res) => {
  if (!req.session.usuarioId) return res.status(401).json({ error: 'Sin sesión' });
  res.json({ id: req.session.usuarioId, nombre: req.session.nombre });
});

module.exports = router;
