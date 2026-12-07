// Lógica de la pantalla de inicio de sesión y registro
const mensaje = document.getElementById('mensaje');

function mostrarMensaje(texto, tipo = 'error') {
  mensaje.textContent = texto;
  mensaje.className = `alert alert-${tipo}`;
}

// Si ya hay sesión, ir directo a la app
fetch('/api/auth/sesion').then(r => { if (r.ok) location.href = '/app.html'; });

// Cambio de pestañas
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    document.querySelectorAll('.form').forEach(f => f.classList.add('hidden'));
    document.getElementById(tab.dataset.form).classList.remove('hidden');
    mensaje.className = 'alert hidden';
  });
});

async function enviar(form, url) {
  const datos = Object.fromEntries(new FormData(form));
  const boton = form.querySelector('button');
  boton.disabled = true;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(datos)
    });
    const json = await r.json();
    if (!r.ok) return mostrarMensaje(json.error || 'No se pudo completar la acción');
    location.href = '/app.html';
  } catch {
    mostrarMensaje('No hay conexión con el servidor');
  } finally {
    boton.disabled = false;
  }
}

document.getElementById('form-login').addEventListener('submit', e => {
  e.preventDefault();
  enviar(e.target, '/api/auth/login');
});

document.getElementById('form-registro').addEventListener('submit', e => {
  e.preventDefault();
  enviar(e.target, '/api/auth/registro');
});
