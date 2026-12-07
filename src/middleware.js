// Middlewares de seguridad y métricas

// ---- Control de acceso (ISO/IEC 27002 - control de acceso) ----
function requireAuth(req, res, next) {
  if (!req.session.usuarioId) {
    return res.status(401).json({ error: 'Debe iniciar sesión' });
  }
  next();
}

// ---- Métricas de calidad (ISO/IEC 25023 - eficiencia y fiabilidad) ----
// Mide el tiempo de respuesta y la tasa de errores de cada petición a la API.
const metricas = { peticiones: 0, errores: 0, tiempoTotalMs: 0, tiempoMaxMs: 0, inicio: new Date() };

function medirRendimiento(req, res, next) {
  if (!req.path.startsWith('/api')) return next();
  const t0 = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    metricas.peticiones++;
    metricas.tiempoTotalMs += ms;
    metricas.tiempoMaxMs = Math.max(metricas.tiempoMaxMs, ms);
    if (res.statusCode >= 500) metricas.errores++;
  });
  next();
}

function obtenerMetricas() {
  const n = metricas.peticiones || 1;
  return {
    peticiones: metricas.peticiones,
    tiempoPromedioMs: +(metricas.tiempoTotalMs / n).toFixed(2),
    tiempoMaximoMs: +metricas.tiempoMaxMs.toFixed(2),
    tasaErrores: +((metricas.errores / n) * 100).toFixed(2),
    disponibleDesde: metricas.inicio
  };
}

module.exports = { requireAuth, medirRendimiento, obtenerMetricas };
