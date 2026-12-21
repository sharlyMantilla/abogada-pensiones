// Entrada de la herramienta privada. No guarda el usuario ni la contraseña y no envía nada:
// con ellos descifra, en este mismo navegador, la pantalla que viene cifrada en esta página.
(function () {
  'use strict';
  const el = id => document.getElementById(id);
  const caja = el('caja').dataset;
  const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const cargar = (carpeta, nombre) => new Promise((bien, mal) => {
    const s = document.createElement('script');
    s.src = '/' + carpeta + '/' + nombre; s.async = false; s.onload = bien; s.onerror = () => mal(new Error(nombre));
    document.body.append(s);
  });

  async function abrir(usuario, clave) {
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(usuario.trim().toLowerCase() + '\n' + clave), 'PBKDF2', false, ['deriveKey']);
    const llave = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: bytes(caja.sal), iterations: Number(caja.vueltas), hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(caja.iv) }, llave, bytes(caja.datos));
    return JSON.parse(new TextDecoder().decode(claro));
  }

  el('entrar').addEventListener('submit', async e => {
    e.preventDefault();
    const aviso = el('aviso'), boton = el('boton');
    aviso.textContent = '';
    if (!caja.datos) { aviso.textContent = 'El acceso todavía no está creado.'; return; }
    boton.disabled = true; boton.textContent = 'Comprobando…';
    let dentro;
    try { dentro = await abrir(el('usuario').value, el('clave').value); }
    catch { aviso.textContent = 'Usuario o contraseña incorrectos.'; boton.disabled = false; boton.textContent = 'Entrar'; el('clave').select(); return; }
    if (!/^r-[0-9a-f]{32}$/.test(dentro.carpeta)) return;
    try {
      const estilo = document.createElement('link');
      estilo.rel = 'stylesheet'; estilo.href = '/' + dentro.carpeta + '/estilos.css';
      document.head.append(estilo);
      document.title = 'Revisión de historia laboral · uso privado';
      document.body.innerHTML = dentro.cuerpo;
      const salir = document.createElement('button');
      salir.type = 'button'; salir.id = 'salir'; salir.className = 'claro no-imprime'; salir.textContent = 'Salir';
      salir.addEventListener('click', () => location.reload());
      document.querySelector('main').prepend(salir);
      await cargar(dentro.carpeta, 'analisis.js');
      await cargar(dentro.carpeta, 'pantalla.js');
    } catch { document.body.textContent = 'No se pudo cargar la herramienta. Recargue la página e intente de nuevo.'; }
  });
})();
