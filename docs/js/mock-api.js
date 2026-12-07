// Servidor simulado para GitHub Pages: reemplaza al backend Express usando localStorage del navegador.
(function () {
  const K = 'mf_db', S = 'mf_sess';
  const hoy = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const res = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  const err = (m, s = 400) => res({ error: m }, s);
  const fechaMes = (off, dia) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - off); const m = d.toISOString().slice(0, 7); let f = m + '-' + String(dia).padStart(2, '0'); return f > hoy() ? hoy() : f; };

  async function seed() {
    const cats = [['Salario','ingreso'],['Freelance','ingreso'],['Ventas','ingreso'],['Otros ingresos','ingreso'],['Alimentación','gasto'],['Transporte','gasto'],['Vivienda','gasto'],['Servicios','gasto'],['Educación','gasto'],['Salud','gasto'],['Entretenimiento','gasto'],['Otros gastos','gasto']];
    const mes = fechaMes(0, 1).slice(0, 7);
    const mv = [[0,2,1,'ingreso',2500000,'Salario'],[1,5,1,'ingreso',2500000,'Salario'],[2,5,1,'ingreso',2500000,'Salario'],[0,2,5,'gasto',380000,'Mercado'],[0,3,6,'gasto',120000,'TransMilenio'],[0,4,7,'gasto',900000,'Arriendo'],[0,1,11,'gasto',70000,'Cine'],[0,1,8,'gasto',210000,'Internet'],[1,12,5,'gasto',300000,'Mercado'],[2,10,6,'gasto',90000,'TransMilenio']];
    return {
      seq: 100,
      usuarios: [{ id: 1, nombre: 'Demo', email: 'demo@finanzas.com', hash: await hash('clave1234') }],
      categorias: cats.map((c, i) => ({ id: i + 1, nombre: c[0], tipo: c[1], usuario_id: null })),
      movimientos: mv.map((m, i) => ({ id: i + 1, usuario_id: 1, categoria_id: m[2], tipo: m[3], monto: m[4], descripcion: m[5], fecha: fechaMes(m[0], m[1]) })),
      presupuestos: [{ id: 1, usuario_id: 1, categoria_id: 5, mes, monto: 400000 }, { id: 2, usuario_id: 1, categoria_id: 11, mes, monto: 100000 }]
    };
  }
  let db;
  async function load() { if (db) return db; try { db = JSON.parse(localStorage.getItem(K)); } catch (e) {} if (!db) { db = await seed(); save(); } return db; }
  const save = () => { try { localStorage.setItem(K, JSON.stringify(db)); } catch (e) {} };
  const uid = () => Number(localStorage.getItem(S)) || 0;
  const mesOk = m => /^\d{4}-\d{2}$/.test(m || '');
  const validaMov = b => { const e = [], m = Number(b.monto);
    if (!['ingreso', 'gasto'].includes(b.tipo)) e.push('El tipo debe ser ingreso o gasto');
    if (!b.categoria_id) e.push('La categoría es obligatoria');
    if (!Number.isFinite(m) || m <= 0) e.push('El monto debe ser un número mayor a 0');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha || '')) e.push('La fecha no es válida'); else if (b.fecha > hoy()) e.push('La fecha no puede ser futura');
    return e; };
  const catOk = (id, tipo) => db.categorias.some(c => c.id == id && c.tipo === tipo && (c.usuario_id == null || c.usuario_id === uid()));
  const gastado = (u, cat, mes) => db.movimientos.filter(m => m.usuario_id === u && m.categoria_id === cat && m.tipo === 'gasto' && m.fecha.slice(0, 7) === mes).reduce((s, m) => s + m.monto, 0);
  const nombreCat = id => (db.categorias.find(c => c.id === id) || {}).nombre;

  async function handle(url, opt) {
    await load();
    const u = new URL(url, 'http://x'), p = u.pathname.replace(/^\/api/, ''), q = u.searchParams, met = (opt.method || 'GET').toUpperCase();
    let b = {}; try { b = opt.body ? JSON.parse(opt.body) : {}; } catch (e) {}
    const me = uid();
    if (p === '/auth/registro' && met === 'POST') {
      const e = [];
      if (!b.nombre || b.nombre.trim().length < 2) e.push('El nombre es obligatorio');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '')) e.push('El correo no es válido');
      const pw = b.password || ''; if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) e.push('La contraseña debe tener mínimo 8 caracteres, letras y números');
      if (e.length) return err(e.join('. '));
      const email = b.email.trim().toLowerCase();
      if (db.usuarios.some(x => x.email === email)) return err('Ya existe una cuenta con ese correo', 409);
      const nu = { id: ++db.seq, nombre: b.nombre.trim(), email, hash: await hash(pw) };
      db.usuarios.push(nu); save(); localStorage.setItem(S, nu.id); return res({ id: nu.id, nombre: nu.nombre }, 201);
    }
    if (p === '/auth/login' && met === 'POST') {
      const x = db.usuarios.find(y => y.email === String(b.email || '').trim().toLowerCase());
      if (!x || x.hash !== await hash(String(b.password || ''))) return err('Correo o contraseña incorrectos', 401);
      localStorage.setItem(S, x.id); return res({ id: x.id, nombre: x.nombre });
    }
    if (p === '/auth/logout') { localStorage.removeItem(S); return res({ ok: true }); }
    if (p === '/auth/sesion') { const x = db.usuarios.find(y => y.id === me); return x ? res({ id: x.id, nombre: x.nombre }) : err('Sin sesión', 401); }
    if (!me) return err('Sin sesión', 401);

    if (p === '/categorias') {
      if (met === 'GET') return res(db.categorias.filter(c => c.usuario_id == null || c.usuario_id === me).sort((a, c) => a.tipo.localeCompare(c.tipo) || a.nombre.localeCompare(c.nombre)).map(c => ({ id: c.id, nombre: c.nombre, tipo: c.tipo, propia: c.usuario_id != null ? 1 : 0 })));
      const n = String(b.nombre || '').trim();
      if (n.length < 2 || n.length > 60) return err('Nombre de categoría inválido');
      if (!['ingreso', 'gasto'].includes(b.tipo)) return err('Tipo inválido');
      if (db.categorias.some(c => c.nombre === n && c.tipo === b.tipo && (c.usuario_id == null || c.usuario_id === me))) return err('Esa categoría ya existe', 409);
      const c = { id: ++db.seq, nombre: n, tipo: b.tipo, usuario_id: me }; db.categorias.push(c); save(); return res({ id: c.id, nombre: n, tipo: b.tipo }, 201);
    }
    if (p === '/movimientos' && met === 'GET') {
      let l = db.movimientos.filter(m => m.usuario_id === me);
      if (mesOk(q.get('mes'))) l = l.filter(m => m.fecha.slice(0, 7) === q.get('mes'));
      if (['ingreso', 'gasto'].includes(q.get('tipo'))) l = l.filter(m => m.tipo === q.get('tipo'));
      return res(l.sort((a, c) => c.fecha.localeCompare(a.fecha) || c.id - a.id).map(m => ({ id: m.id, tipo: m.tipo, monto: m.monto, descripcion: m.descripcion, fecha: m.fecha, categoria_id: m.categoria_id, categoria: nombreCat(m.categoria_id) })));
    }
    if (p === '/movimientos' && met === 'POST') {
      const e = validaMov(b); if (e.length) return err(e.join('. '));
      if (!catOk(b.categoria_id, b.tipo)) return err('La categoría no corresponde al tipo de movimiento');
      const m = { id: ++db.seq, usuario_id: me, categoria_id: Number(b.categoria_id), tipo: b.tipo, monto: Number(b.monto), descripcion: (b.descripcion || '').trim() || null, fecha: b.fecha };
      db.movimientos.push(m); save(); return res({ id: m.id }, 201);
    }
    let mt = p.match(/^\/movimientos\/(\d+)$/);
    if (mt) {
      const i = db.movimientos.findIndex(m => m.id == mt[1] && m.usuario_id === me);
      if (i < 0) return err('Movimiento no encontrado', 404);
      if (met === 'DELETE') { db.movimientos.splice(i, 1); save(); return res({ ok: true }); }
      const e = validaMov(b); if (e.length) return err(e.join('. '));
      if (!catOk(b.categoria_id, b.tipo)) return err('La categoría no corresponde al tipo de movimiento');
      Object.assign(db.movimientos[i], { categoria_id: Number(b.categoria_id), tipo: b.tipo, monto: Number(b.monto), descripcion: (b.descripcion || '').trim() || null, fecha: b.fecha });
      save(); return res({ ok: true });
    }
    if (p === '/presupuestos' && met === 'GET') {
      const mes = mesOk(q.get('mes')) ? q.get('mes') : hoy().slice(0, 7);
      return res(db.presupuestos.filter(x => x.usuario_id === me && x.mes === mes).map(x => ({ id: x.id, categoria_id: x.categoria_id, categoria: nombreCat(x.categoria_id), mes: x.mes, monto: x.monto, gastado: gastado(me, x.categoria_id, x.mes) })));
    }
    if (p === '/presupuestos' && met === 'POST') {
      const e = []; if (!b.categoria_id) e.push('La categoría es obligatoria'); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.mes || '')) e.push('El mes debe tener formato AAAA-MM'); if (!(Number(b.monto) > 0)) e.push('El monto debe ser mayor a 0');
      if (e.length) return err(e.join('. ')); if (!catOk(b.categoria_id, 'gasto')) return err('El presupuesto solo aplica a categorías de gasto');
      const ex = db.presupuestos.find(x => x.usuario_id === me && x.categoria_id == b.categoria_id && x.mes === b.mes);
      if (ex) ex.monto = Number(b.monto); else db.presupuestos.push({ id: ++db.seq, usuario_id: me, categoria_id: Number(b.categoria_id), mes: b.mes, monto: Number(b.monto) });
      save(); return res({ ok: true }, 201);
    }
    mt = p.match(/^\/presupuestos\/(\d+)$/);
    if (mt && met === 'DELETE') { const i = db.presupuestos.findIndex(x => x.id == mt[1] && x.usuario_id === me); if (i < 0) return err('Presupuesto no encontrado', 404); db.presupuestos.splice(i, 1); save(); return res({ ok: true }); }
    if (p === '/resumen') {
      const mes = mesOk(q.get('mes')) ? q.get('mes') : hoy().slice(0, 7), mv = db.movimientos.filter(m => m.usuario_id === me), sm = (l, t) => l.filter(m => m.tipo === t).reduce((s, m) => s + m.monto, 0);
      const delMes = mv.filter(m => m.fecha.slice(0, 7) === mes), pc = {};
      delMes.filter(m => m.tipo === 'gasto').forEach(m => { const n = nombreCat(m.categoria_id); pc[n] = (pc[n] || 0) + m.monto; });
      const lim = new Date(); lim.setMonth(lim.getMonth() - 6); const limS = lim.toISOString().slice(0, 10), um = {};
      mv.filter(m => m.fecha >= limS).forEach(m => { const k = m.fecha.slice(0, 7); um[k] = um[k] || { mes: k, ingresos: 0, gastos: 0 }; um[k][m.tipo === 'ingreso' ? 'ingresos' : 'gastos'] += m.monto; });
      const alertas = db.presupuestos.filter(x => x.usuario_id === me && x.mes === mes).map(x => ({ categoria: nombreCat(x.categoria_id), presupuesto: x.monto, gastado: gastado(me, x.categoria_id, mes) })).filter(a => a.gastado > 0 && a.gastado >= a.presupuesto * 0.8);
      return res({ mes, ingresos: sm(delMes, 'ingreso'), gastos: sm(delMes, 'gasto'), balanceMes: sm(delMes, 'ingreso') - sm(delMes, 'gasto'), saldoTotal: sm(mv, 'ingreso') - sm(mv, 'gasto'),
        porCategoria: Object.entries(pc).map(([categoria, total]) => ({ categoria, total })).sort((a, c) => c.total - a.total), ultimosMeses: Object.values(um).sort((a, c) => a.mes.localeCompare(c.mes)), alertas });
    }
    return err('No encontrado', 404);
  }

  const orig = window.fetch.bind(window);
  window.fetch = (url, opt) => (typeof url === 'string' && url.startsWith('/api/')) ? handle(url, opt || {}) : orig(url, opt);

  // Exportar CSV sin servidor
  document.addEventListener('click', async e => {
    const a = e.target.closest('a[href="/api/exportar"]'); if (!a) return;
    e.preventDefault(); await load();
    const esc = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = db.movimientos.filter(m => m.usuario_id === uid()).sort((x, y) => y.fecha.localeCompare(x.fecha));
    const csv = ['Fecha,Tipo,Categoria,Monto,Descripcion', ...rows.map(r => [r.fecha, r.tipo, nombreCat(r.categoria_id), r.monto, r.descripcion].map(esc).join(','))].join('\r\n');
    const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); l.download = 'movimientos.csv'; l.click();
  });
})();
