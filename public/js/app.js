// Lógica principal de la aplicación (panel, movimientos y presupuestos)

const $ = sel => document.querySelector(sel);
const fmt = n => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n || 0);
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const hoy = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

let categorias = [];
let vistaActual = 'panel';
let chartCategorias, chartMeses;

// ---------- Utilidades ----------
async function api(url, opciones = {}) {
  const r = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opciones,
    body: opciones.body ? JSON.stringify(opciones.body) : undefined
  });
  if (r.status === 401) { location.href = '/login.html'; throw new Error('Sin sesión'); }
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error || 'Error inesperado');
  return json;
}

function toast(texto, tipo = 'ok') {
  const t = $('#toast');
  t.textContent = texto;
  t.className = `toast toast-${tipo}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('hidden'), 3500);
}

const mesSeleccionado = () => $('#filtro-mes').value;

// ---------- Navegación ----------
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    vistaActual = btn.dataset.view;
    $(`#view-${vistaActual}`).classList.remove('hidden');
    cargarVista();
  });
});

$('#filtro-mes').addEventListener('change', cargarVista);
$('#filtro-tipo').addEventListener('change', cargarMovimientos);

$('#btn-salir').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  location.href = '/login.html';
});

function cargarVista() {
  if (vistaActual === 'panel') cargarPanel();
  if (vistaActual === 'movimientos') cargarMovimientos();
  if (vistaActual === 'presupuestos') cargarPresupuestos();
}

// ---------- Categorías ----------
async function cargarCategorias() {
  categorias = await api('/api/categorias');
  llenarSelectCategorias();
  const gastos = categorias.filter(c => c.tipo === 'gasto');
  $('#form-pre [name=categoria_id]').innerHTML = gastos.map(c => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('');
}

function llenarSelectCategorias(seleccion) {
  const tipo = $('#form-mov [name=tipo]:checked').value;
  const lista = categorias.filter(c => c.tipo === tipo);
  $('#form-mov [name=categoria_id]').innerHTML = lista.map(c =>
    `<option value="${c.id}" ${String(c.id) === String(seleccion) ? 'selected' : ''}>${escapeHtml(c.nombre)}</option>`).join('');
}

document.querySelectorAll('#form-mov [name=tipo]').forEach(r => r.addEventListener('change', () => llenarSelectCategorias()));

$('#form-cat').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await api('/api/categorias', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
    e.target.reset();
    await cargarCategorias();
    toast('Categoría creada');
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- Panel ----------
async function cargarPanel() {
  const r = await api(`/api/resumen?mes=${mesSeleccionado()}`);
  $('#kpi-ingresos').textContent = fmt(r.ingresos);
  $('#kpi-gastos').textContent = fmt(r.gastos);
  $('#kpi-balance').textContent = fmt(r.balanceMes);
  $('#kpi-balance').className = r.balanceMes >= 0 ? 'txt-ingreso' : 'txt-gasto';
  $('#kpi-saldo').textContent = fmt(r.saldoTotal);

  $('#alertas').innerHTML = r.alertas.map(a => {
    const pct = Math.round((a.gastado / a.presupuesto) * 100);
    const excedido = pct >= 100;
    return `<div class="alert ${excedido ? 'alert-error' : 'alert-warn'}">
      ${excedido ? '⚠️ Superaste' : '⚠️ Vas en el ' + pct + '% de'} tu presupuesto de <b>${escapeHtml(a.categoria)}</b>
      (${fmt(a.gastado)} de ${fmt(a.presupuesto)})</div>`;
  }).join('');

  const colores = ['#2563eb', '#f97316', '#16a34a', '#a855f7', '#eab308', '#0891b2', '#db2777', '#64748b', '#84cc16', '#dc2626'];
  chartCategorias?.destroy();
  $('#sin-gastos').classList.toggle('hidden', r.porCategoria.length > 0);
  chartCategorias = new Chart($('#chart-categorias'), {
    type: 'doughnut',
    data: {
      labels: r.porCategoria.map(c => c.categoria),
      datasets: [{ data: r.porCategoria.map(c => Number(c.total)), backgroundColor: colores }]
    },
    options: { maintainAspectRatio: false, plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: c => `${c.label}: ${fmt(c.raw)}` } } } }
  });

  chartMeses?.destroy();
  chartMeses = new Chart($('#chart-meses'), {
    type: 'bar',
    data: {
      labels: r.ultimosMeses.map(m => m.mes),
      datasets: [
        { label: 'Ingresos', data: r.ultimosMeses.map(m => Number(m.ingresos)), backgroundColor: '#16a34a' },
        { label: 'Gastos', data: r.ultimosMeses.map(m => Number(m.gastos)), backgroundColor: '#f97316' }
      ]
    },
    options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => fmt(v) } } } }
  });
}

// ---------- Movimientos ----------
async function cargarMovimientos() {
  const tipo = $('#filtro-tipo').value;
  const lista = await api(`/api/movimientos?mes=${mesSeleccionado()}${tipo ? '&tipo=' + tipo : ''}`);
  $('#tabla-mov').innerHTML = lista.length ? lista.map(m => `
    <tr>
      <td>${m.fecha}</td>
      <td><span class="badge badge-${m.tipo}">${escapeHtml(m.categoria)}</span></td>
      <td>${escapeHtml(m.descripcion || '—')}</td>
      <td class="num ${m.tipo === 'ingreso' ? 'txt-ingreso' : 'txt-gasto'}">${m.tipo === 'ingreso' ? '+' : '−'}${fmt(m.monto)}</td>
      <td class="acciones">
        <button class="icon-btn" title="Editar" data-editar='${escapeHtml(JSON.stringify(m))}'>✏️</button>
        <button class="icon-btn" title="Eliminar" data-eliminar="${m.id}">🗑️</button>
      </td>
    </tr>`).join('') : '<tr><td colspan="5" class="muted center">No hay movimientos en este mes.</td></tr>';
}

$('#tabla-mov').addEventListener('click', async e => {
  const btnEditar = e.target.closest('[data-editar]');
  const btnEliminar = e.target.closest('[data-eliminar]');
  if (btnEditar) editarMovimiento(JSON.parse(btnEditar.dataset.editar));
  if (btnEliminar && confirm('¿Seguro que desea eliminar este movimiento?')) {
    try {
      await api(`/api/movimientos/${btnEliminar.dataset.eliminar}`, { method: 'DELETE' });
      toast('Movimiento eliminado');
      cargarMovimientos();
    } catch (err) { toast(err.message, 'error'); }
  }
});

function editarMovimiento(m) {
  const f = $('#form-mov');
  f.id.value = m.id;
  f.querySelector(`[name=tipo][value=${m.tipo}]`).checked = true;
  llenarSelectCategorias(m.categoria_id);
  f.monto.value = m.monto;
  f.fecha.value = m.fecha;
  f.descripcion.value = m.descripcion || '';
  $('#titulo-form-mov').textContent = 'Editar movimiento';
  $('#btn-cancelar').classList.remove('hidden');
}

function limpiarFormMov() {
  const f = $('#form-mov');
  f.reset();
  f.id.value = '';
  f.fecha.value = hoy();
  f.fecha.max = hoy();
  llenarSelectCategorias();
  $('#titulo-form-mov').textContent = 'Nuevo movimiento';
  $('#btn-cancelar').classList.add('hidden');
}

$('#btn-cancelar').addEventListener('click', limpiarFormMov);

$('#form-mov').addEventListener('submit', async e => {
  e.preventDefault();
  const datos = Object.fromEntries(new FormData(e.target));
  const id = datos.id;
  delete datos.id;
  try {
    await api(id ? `/api/movimientos/${id}` : '/api/movimientos', { method: id ? 'PUT' : 'POST', body: datos });
    toast(id ? 'Movimiento actualizado' : 'Movimiento registrado');
    limpiarFormMov();
    cargarMovimientos();
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- Presupuestos ----------
async function cargarPresupuestos() {
  const lista = await api(`/api/presupuestos?mes=${mesSeleccionado()}`);
  $('#lista-pre').innerHTML = lista.length ? lista.map(p => {
    const pct = Math.min(Math.round((p.gastado / p.monto) * 100), 100);
    const real = Math.round((p.gastado / p.monto) * 100);
    const estado = real >= 100 ? 'danger' : real >= 80 ? 'warn' : 'ok';
    return `<div class="pre-item">
      <div class="pre-head">
        <b>${escapeHtml(p.categoria)}</b>
        <span>${fmt(p.gastado)} / ${fmt(p.monto)} <button class="icon-btn" title="Eliminar" data-eliminar-pre="${p.id}">🗑️</button></span>
      </div>
      <div class="progress"><div class="bar bar-${estado}" style="width:${pct}%"></div></div>
      <small class="muted">${real}% usado · ${real >= 100 ? 'Presupuesto superado' : 'Disponible: ' + fmt(p.monto - p.gastado)}</small>
    </div>`;
  }).join('') : '<p class="muted">No hay presupuestos para este mes.</p>';
}

$('#lista-pre').addEventListener('click', async e => {
  const btn = e.target.closest('[data-eliminar-pre]');
  if (btn && confirm('¿Eliminar este presupuesto?')) {
    try {
      await api(`/api/presupuestos/${btn.dataset.eliminarPre}`, { method: 'DELETE' });
      toast('Presupuesto eliminado');
      cargarPresupuestos();
    } catch (err) { toast(err.message, 'error'); }
  }
});

$('#form-pre').addEventListener('submit', async e => {
  e.preventDefault();
  const datos = Object.fromEntries(new FormData(e.target));
  datos.mes = mesSeleccionado();
  try {
    await api('/api/presupuestos', { method: 'POST', body: datos });
    toast('Presupuesto guardado');
    e.target.monto.value = '';
    cargarPresupuestos();
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- Inicio ----------
(async function iniciar() {
  try {
    const sesion = await api('/api/auth/sesion');
    $('#usuario-nombre').textContent = `Hola, ${sesion.nombre}`;
    $('#filtro-mes').value = hoy().slice(0, 7);
    await cargarCategorias();
    limpiarFormMov();
    cargarPanel();
  } catch (err) {
    console.error(err);
  }
})();
