// Reglas de calidad de datos (ISO/IEC 25012: exactitud, completitud, consistencia)

const TIPOS = ['ingreso', 'gasto'];

function esFechaValida(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return false;
  const d = new Date(fecha + 'T00:00:00');
  return !isNaN(d) && d.toISOString().slice(0, 10) === fecha;
}

function hoy() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function validarMovimiento(body) {
  const errores = [];
  const monto = Number(body.monto);
  if (!TIPOS.includes(body.tipo)) errores.push('El tipo debe ser ingreso o gasto');
  if (!body.categoria_id) errores.push('La categoría es obligatoria');
  if (!Number.isFinite(monto) || monto <= 0) errores.push('El monto debe ser un número mayor a 0');
  if (monto > 9999999999) errores.push('El monto es demasiado alto');
  if (!esFechaValida(body.fecha)) errores.push('La fecha no es válida');
  else if (body.fecha > hoy()) errores.push('La fecha no puede ser futura');
  if (body.descripcion && String(body.descripcion).length > 255) errores.push('La descripción es muy larga (máx. 255)');
  return errores;
}

function validarPresupuesto(body) {
  const errores = [];
  const monto = Number(body.monto);
  if (!body.categoria_id) errores.push('La categoría es obligatoria');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(body.mes || '')) errores.push('El mes debe tener formato AAAA-MM');
  if (!Number.isFinite(monto) || monto <= 0) errores.push('El monto debe ser mayor a 0');
  return errores;
}

function validarRegistro(body) {
  const errores = [];
  if (!body.nombre || body.nombre.trim().length < 2) errores.push('El nombre es obligatorio');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email || '')) errores.push('El correo no es válido');
  // Política de contraseñas (ISO/IEC 27002 - gestión de información de autenticación)
  const p = body.password || '';
  if (p.length < 8 || !/[A-Za-z]/.test(p) || !/\d/.test(p)) {
    errores.push('La contraseña debe tener mínimo 8 caracteres, letras y números');
  }
  return errores;
}

module.exports = { validarMovimiento, validarPresupuesto, validarRegistro, esFechaValida, hoy };
