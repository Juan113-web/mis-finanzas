// API de categorías, movimientos, presupuestos, resumen y exportación
const express = require('express');
const pool = require('../db');
const { validarMovimiento, validarPresupuesto } = require('../validaciones');
const { obtenerMetricas } = require('../middleware');

const router = express.Router();

// Verifica que la categoría exista, sea del tipo correcto y pertenezca al usuario (o sea general)
async function categoriaValida(usuarioId, categoriaId, tipo) {
  const [rows] = await pool.query(
    'SELECT id FROM categorias WHERE id = ? AND tipo = ? AND (usuario_id IS NULL OR usuario_id = ?)',
    [categoriaId, tipo, usuarioId]
  );
  return rows.length > 0;
}

// ---------- Categorías ----------
router.get('/categorias', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, nombre, tipo, usuario_id IS NOT NULL AS propia FROM categorias WHERE usuario_id IS NULL OR usuario_id = ? ORDER BY tipo, nombre',
      [req.session.usuarioId]
    );
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/categorias', async (req, res, next) => {
  try {
    const nombre = String(req.body.nombre || '').trim();
    if (nombre.length < 2 || nombre.length > 60) return res.status(400).json({ error: 'Nombre de categoría inválido' });
    if (!['ingreso', 'gasto'].includes(req.body.tipo)) return res.status(400).json({ error: 'Tipo inválido' });
    const [dup] = await pool.query(
      'SELECT id FROM categorias WHERE nombre = ? AND tipo = ? AND (usuario_id IS NULL OR usuario_id = ?)',
      [nombre, req.body.tipo, req.session.usuarioId]
    );
    if (dup.length) return res.status(409).json({ error: 'Esa categoría ya existe' });
    const [r] = await pool.query('INSERT INTO categorias (nombre, tipo, usuario_id) VALUES (?, ?, ?)',
      [nombre, req.body.tipo, req.session.usuarioId]);
    res.status(201).json({ id: r.insertId, nombre, tipo: req.body.tipo });
  } catch (e) { next(e); }
});

// ---------- Movimientos ----------
router.get('/movimientos', async (req, res, next) => {
  try {
    const params = [req.session.usuarioId];
    let sql = `SELECT m.id, m.tipo, m.monto, m.descripcion, m.fecha, m.categoria_id, c.nombre AS categoria
               FROM movimientos m JOIN categorias c ON c.id = m.categoria_id
               WHERE m.usuario_id = ?`;
    if (/^\d{4}-\d{2}$/.test(req.query.mes || '')) { sql += ' AND DATE_FORMAT(m.fecha, "%Y-%m") = ?'; params.push(req.query.mes); }
    if (['ingreso', 'gasto'].includes(req.query.tipo)) { sql += ' AND m.tipo = ?'; params.push(req.query.tipo); }
    sql += ' ORDER BY m.fecha DESC, m.id DESC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/movimientos', async (req, res, next) => {
  try {
    const errores = validarMovimiento(req.body);
    if (errores.length) return res.status(400).json({ error: errores.join('. ') });
    if (!await categoriaValida(req.session.usuarioId, req.body.categoria_id, req.body.tipo)) {
      return res.status(400).json({ error: 'La categoría no corresponde al tipo de movimiento' });
    }
    const [r] = await pool.query(
      'INSERT INTO movimientos (usuario_id, categoria_id, tipo, monto, descripcion, fecha) VALUES (?, ?, ?, ?, ?, ?)',
      [req.session.usuarioId, req.body.categoria_id, req.body.tipo, Number(req.body.monto),
       (req.body.descripcion || '').trim() || null, req.body.fecha]
    );
    res.status(201).json({ id: r.insertId });
  } catch (e) { next(e); }
});

router.put('/movimientos/:id', async (req, res, next) => {
  try {
    const errores = validarMovimiento(req.body);
    if (errores.length) return res.status(400).json({ error: errores.join('. ') });
    if (!await categoriaValida(req.session.usuarioId, req.body.categoria_id, req.body.tipo)) {
      return res.status(400).json({ error: 'La categoría no corresponde al tipo de movimiento' });
    }
    const [r] = await pool.query(
      'UPDATE movimientos SET categoria_id = ?, tipo = ?, monto = ?, descripcion = ?, fecha = ? WHERE id = ? AND usuario_id = ?',
      [req.body.categoria_id, req.body.tipo, Number(req.body.monto), (req.body.descripcion || '').trim() || null,
       req.body.fecha, req.params.id, req.session.usuarioId]
    );
    if (!r.affectedRows) return res.status(404).json({ error: 'Movimiento no encontrado' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/movimientos/:id', async (req, res, next) => {
  try {
    const [r] = await pool.query('DELETE FROM movimientos WHERE id = ? AND usuario_id = ?', [req.params.id, req.session.usuarioId]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Movimiento no encontrado' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Presupuestos ----------
router.get('/presupuestos', async (req, res, next) => {
  try {
    const mes = /^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : new Date().toISOString().slice(0, 7);
    const [rows] = await pool.query(
      `SELECT p.id, p.categoria_id, c.nombre AS categoria, p.mes, p.monto,
              COALESCE((SELECT SUM(m.monto) FROM movimientos m
                        WHERE m.usuario_id = p.usuario_id AND m.categoria_id = p.categoria_id
                          AND m.tipo = 'gasto' AND DATE_FORMAT(m.fecha, '%Y-%m') = p.mes), 0) AS gastado
       FROM presupuestos p JOIN categorias c ON c.id = p.categoria_id
       WHERE p.usuario_id = ? AND p.mes = ? ORDER BY c.nombre`,
      [req.session.usuarioId, mes]
    );
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/presupuestos', async (req, res, next) => {
  try {
    const errores = validarPresupuesto(req.body);
    if (errores.length) return res.status(400).json({ error: errores.join('. ') });
    if (!await categoriaValida(req.session.usuarioId, req.body.categoria_id, 'gasto')) {
      return res.status(400).json({ error: 'El presupuesto solo aplica a categorías de gasto' });
    }
    // Si ya existe para ese mes y categoría, se actualiza (evita duplicados - ISO/IEC 25012)
    await pool.query(
      `INSERT INTO presupuestos (usuario_id, categoria_id, mes, monto) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE monto = VALUES(monto)`,
      [req.session.usuarioId, req.body.categoria_id, req.body.mes, Number(req.body.monto)]
    );
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/presupuestos/:id', async (req, res, next) => {
  try {
    const [r] = await pool.query('DELETE FROM presupuestos WHERE id = ? AND usuario_id = ?', [req.params.id, req.session.usuarioId]);
    if (!r.affectedRows) return res.status(404).json({ error: 'Presupuesto no encontrado' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Resumen para el panel ----------
router.get('/resumen', async (req, res, next) => {
  try {
    const uid = req.session.usuarioId;
    const mes = /^\d{4}-\d{2}$/.test(req.query.mes || '') ? req.query.mes : new Date().toISOString().slice(0, 7);

    const [[totMes]] = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN tipo='ingreso' THEN monto END),0) AS ingresos,
              COALESCE(SUM(CASE WHEN tipo='gasto'   THEN monto END),0) AS gastos
       FROM movimientos WHERE usuario_id = ? AND DATE_FORMAT(fecha, '%Y-%m') = ?`, [uid, mes]);

    const [[totGeneral]] = await pool.query(
      `SELECT COALESCE(SUM(CASE WHEN tipo='ingreso' THEN monto ELSE -monto END),0) AS saldo
       FROM movimientos WHERE usuario_id = ?`, [uid]);

    const [porCategoria] = await pool.query(
      `SELECT c.nombre AS categoria, SUM(m.monto) AS total
       FROM movimientos m JOIN categorias c ON c.id = m.categoria_id
       WHERE m.usuario_id = ? AND m.tipo = 'gasto' AND DATE_FORMAT(m.fecha, '%Y-%m') = ?
       GROUP BY c.nombre ORDER BY total DESC`, [uid, mes]);

    const [ultimosMeses] = await pool.query(
      `SELECT DATE_FORMAT(fecha, '%Y-%m') AS mes,
              SUM(CASE WHEN tipo='ingreso' THEN monto ELSE 0 END) AS ingresos,
              SUM(CASE WHEN tipo='gasto'   THEN monto ELSE 0 END) AS gastos
       FROM movimientos WHERE usuario_id = ? AND fecha >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
       GROUP BY mes ORDER BY mes`, [uid]);

    const [alertas] = await pool.query(
      `SELECT c.nombre AS categoria, p.monto AS presupuesto, SUM(m.monto) AS gastado
       FROM presupuestos p
       JOIN categorias c ON c.id = p.categoria_id
       JOIN movimientos m ON m.categoria_id = p.categoria_id AND m.usuario_id = p.usuario_id
            AND m.tipo = 'gasto' AND DATE_FORMAT(m.fecha, '%Y-%m') = p.mes
       WHERE p.usuario_id = ? AND p.mes = ?
       GROUP BY p.id, c.nombre, p.monto
       HAVING gastado >= p.monto * 0.8`, [uid, mes]);

    res.json({
      mes,
      ingresos: Number(totMes.ingresos),
      gastos: Number(totMes.gastos),
      balanceMes: Number(totMes.ingresos) - Number(totMes.gastos),
      saldoTotal: Number(totGeneral.saldo),
      porCategoria,
      ultimosMeses,
      alertas
    });
  } catch (e) { next(e); }
});

// ---------- Exportar CSV (portabilidad de datos) ----------
router.get('/exportar', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.fecha, m.tipo, c.nombre AS categoria, m.monto, m.descripcion
       FROM movimientos m JOIN categorias c ON c.id = m.categoria_id
       WHERE m.usuario_id = ? ORDER BY m.fecha DESC`, [req.session.usuarioId]);
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['Fecha,Tipo,Categoria,Monto,Descripcion',
      ...rows.map(r => [r.fecha, r.tipo, r.categoria, r.monto, r.descripcion].map(esc).join(','))].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="movimientos.csv"');
    res.send('﻿' + csv);
  } catch (e) { next(e); }
});

// ---------- Métricas de calidad (ISO/IEC 25023) ----------
router.get('/metricas', (req, res) => res.json(obtenerMetricas()));

module.exports = router;
