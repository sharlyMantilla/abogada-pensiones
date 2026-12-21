// Pantalla de la herramienta privada. No usa red, cookies ni almacenamiento.
(function () {
  'use strict';
  const A = window.Analisis;
  const el = id => document.getElementById(id);
  const crear = (etiqueta, texto, clase) => {
    const n = document.createElement(etiqueta);
    if (texto !== undefined) n.textContent = texto;
    if (clase) n.className = clase;
    return n;
  };
  const cuerpo = el('periodos').querySelector('tbody');
  const num = A.escribirNumero, fec = A.escribirFecha;

  function filaEditable(f) {
    const tr = crear('tr');
    tr.append(crear('td', ''));
    for (const [campo, clase, nombre] of [['desde', '', 'Desde'], ['hasta', '', 'Hasta'], ['empleador', 'emp', 'Empleador'], ['semanas', '', 'Semanas'], ['observacion', 'emp', 'Observación']]) {
      const td = crear('td', undefined, clase);
      const input = crear('input');
      input.dataset.campo = campo;
      input.setAttribute('aria-label', nombre);
      input.value = campo === 'semanas' && typeof f[campo] === 'number' ? String(f[campo]).replace('.', ',') : (f[campo] ?? '');
      input.addEventListener('input', calcular);
      td.append(input);
      tr.append(td);
    }
    const quitar = crear('button', 'Quitar', 'peligro');
    quitar.type = 'button';
    quitar.addEventListener('click', () => { tr.remove(); calcular(); });
    const td = crear('td');
    td.append(quitar);
    tr.append(td);
    cuerpo.append(tr);
  }

  function leerTabla() {
    return [...cuerpo.rows].map((tr, i) => {
      tr.cells[0].textContent = i + 1;
      const f = {};
      for (const input of tr.querySelectorAll('input')) f[input.dataset.campo] = input.value;
      return f;
    }).map(f => ({ ...f, vacia: !Object.values(f).some(v => String(v).trim()) }));
  }

  function tabla(titulos, filas, numericas = []) {
    const t = crear('table'), cab = crear('tr');
    titulos.forEach((x, i) => cab.append(crear('th', x, numericas.includes(i) ? 'num' : '')));
    const thead = crear('thead'); thead.append(cab);
    const tbody = crear('tbody');
    for (const f of filas) {
      const tr = crear('tr');
      f.forEach((x, i) => tr.append(crear('td', x, numericas.includes(i) ? 'num' : '')));
      tbody.append(tr);
    }
    t.append(thead, tbody);
    return t;
  }

  function bloque(titulo, contenido, copiable) {
    const caja = crear('div');
    caja.append(crear('h3', titulo));
    const envoltura = crear('div', undefined, 'desliza');
    envoltura.append(contenido);
    caja.append(envoltura);
    if (copiable) {
      const b = crear('button', 'Copiar esta tabla para Word', 'claro');
      b.type = 'button';
      const aviso = crear('span', '', 'nota');
      aviso.setAttribute('role', 'status');
      b.addEventListener('click', () => {
        const rango = document.createRange();
        rango.selectNode(contenido);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(rango);
        let ok = false;
        try { ok = document.execCommand('copy'); } catch { ok = false; }
        aviso.textContent = ok ? ' Copiada. Péguela en el informe con Ctrl + V.' : ' Quedó seleccionada: cópiela con Ctrl + C.';
        if (ok) sel.removeAllRanges();
      });
      const linea = crear('div', undefined, 'botones no-imprime');
      linea.append(b, aviso);
      caja.append(linea);
    }
    return caja;
  }

  function calcular() {
    const filas = leerTabla().filter(f => !f.vacia);
    const salida = el('salida');
    el('resultados').hidden = !filas.length;
    el('cierre').hidden = true;
    salida.replaceChildren();
    el('errores').replaceChildren();
    if (!filas.length) return;
    const r = A.analizar(filas, el('corte').value);
    for (const e of r.errores) el('errores').append(crear('p', e + ' No entra en las cuentas hasta corregirlo.'));
    if (el('corte').value.trim() && !A.leerFecha(el('corte').value, true)) el('errores').append(crear('p', 'No se entiende la fecha de corte; se usa la última fecha de los períodos.'));
    if (!r.filas.length) return;

    ultimo = r;
    el('cierre').hidden = false;
    resumen(false);
    const cifras = crear('div', undefined, 'cifras');
    for (const [rotulo, valor] of [['Total de semanas reportadas', num(r.total)], ['Períodos leídos', String(r.filas.length)], ['Tiempo sin períodos', r.vacios.length + (r.vacios.length === 1 ? ' tramo' : ' tramos')], ['Fechas repetidas', r.traslapes.length + (r.traslapes.length === 1 ? ' caso' : ' casos')]]) {
      const c = crear('div', undefined, 'cifra');
      c.append(crear('strong', valor), crear('span', rotulo));
      cifras.append(c);
    }
    salida.append(cifras);

    const corte = fec(r.corte);
    salida.append(bloque('Sección 4 del informe · Semanas que aparecen en la historia laboral', tabla(['Concepto', 'Semanas'], [
      ['Total de semanas reportadas a ' + corte, num(r.total)],
      ['Semanas en los últimos tres años (aproximado)', num(r.ultimosTres)],
      ['Semanas en el último año (aproximado)', num(r.ultimoAnio)],
    ], [1]), true));
    salida.append(crear('p', 'Las dos últimas cifras reparten las semanas de cada período por días cuando el período cruza la fecha; verifíquelas contra el documento.', 'nota'));

    salida.append(bloque('Sección 4.1 · Resumen por empleador o período', tabla(['Desde', 'Hasta', 'Empleador o tipo de aporte', 'Semanas reportadas', 'Observación'],
      r.filas.map(f => [fec(f.desde), fec(f.hasta), f.empleador, num(f.semanas), f.observacion]), [3]), true));

    salida.append(bloque('Total por empleador', tabla(['Empleador o tipo de aporte', 'Primer día', 'Último día', 'Períodos', 'Semanas'],
      r.empleadores.map(e => [e.empleador, fec(e.desde), fec(e.hasta), String(e.periodos), num(e.semanas)]), [3, 4]), true));

    const avisos = [];
    for (const v of r.vacios) avisos.push([fec(v.desde) + ' a ' + fec(v.hasta), 'No aparece ningún período (' + v.dias + ' días)', 'Preguntar al cliente si trabajó o cotizó en ese tiempo', num(v.dias / 7)]);
    for (const d of r.diferencias) avisos.push([fec(d.desde) + ' a ' + fec(d.hasta), d.empleador + ': ' + num(d.semanas) + ' semanas reportadas en un período de ' + num(d.calendario) + ' semanas de calendario', d.tipo === 'menos' ? 'Revisar si hay días sin aporte o pagos incompletos' : 'Revisar las fechas o el número de semanas', num(d.diferencia)]);
    for (const t of r.traslapes) avisos.push([fec(t.desde) + ' a ' + fec(t.hasta), 'Las mismas fechas aparecen en los renglones ' + t.renglones.join(' y ') + ' (' + [...new Set(t.empleadores)].join(' · ') + ')', 'Revisar si son aportes simultáneos o un período repetido', num(t.dias / 7)]);
    if (avisos.length) {
      salida.append(bloque('Sección 5 · Puntos para revisar (borrador)', tabla(['N.º', 'Período', 'Qué aparece', 'Qué conviene verificar', 'Semanas aproximadas'],
        avisos.map((a, i) => [String(i + 1), ...a]), [4]), true));
      salida.append(crear('p', 'Las semanas aproximadas son días de calendario divididos entre siete. No es la cuenta de la entidad.', 'nota'));
    } else {
      salida.append(crear('h3', 'Sección 5 · Puntos para revisar'));
      salida.append(crear('p', 'Las fechas no muestran tramos vacíos, fechas repetidas ni diferencias entre semanas y tiempo. Esto no descarta otros errores (salario, nombre, documento).'));
    }
    const imprimir = crear('button', 'Imprimir o guardar como PDF', 'claro');
    imprimir.type = 'button';
    imprimir.addEventListener('click', () => print());
    const linea = crear('div', undefined, 'botones no-imprime');
    linea.append(imprimir);
    salida.append(linea);
  }

  // El borrador se rehace solo mientras la abogada no lo haya editado a mano.
  let ultimo = null, editado = false;
  function resumen(forzar) {
    if (!ultimo) return;
    const s = A.resumir(ultimo, el('exigidas').value, el('nombre').value);
    const caja = el('estado-caso');
    caja.replaceChildren();
    const datos = [['Tiene', num(ultimo.total)]];
    if (s.exigidas !== null) datos.push(['Necesita', num(s.exigidas)], [s.faltan > 0 ? 'Le faltan' : 'Semanas completas', s.faltan > 0 ? num(s.faltan) : 'Sí']);
    datos.push(['Puntos por aclarar', String(s.avisos)]);
    for (const [rotulo, valor] of datos) {
      const c = crear('div', undefined, 'cifra');
      c.append(crear('strong', valor), crear('span', rotulo));
      caja.append(c);
    }
    if (forzar || !editado) { el('mensaje').value = s.mensaje; editado = false; }
  }
  const avisar = t => { el('aviso-mensaje').textContent = t; };
  el('exigidas').addEventListener('input', () => resumen(false));
  el('nombre').addEventListener('input', () => resumen(false));
  el('mensaje').addEventListener('input', () => { editado = true; });
  el('rehacer').addEventListener('click', () => { resumen(true); avisar('Borrador escrito de nuevo con las cifras actuales.'); });
  el('copiar-mensaje').addEventListener('click', () => {
    el('mensaje').select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    avisar(ok ? 'Mensaje copiado.' : 'Quedó seleccionado: cópielo con Ctrl + C.');
  });
  el('abrir-whatsapp').addEventListener('click', () => {
    let n = el('celular').value.replace(/\D/g, '');
    if (n.length === 10) n = '57' + n;
    if (!/^[1-9]\d{9,14}$/.test(n)) return avisar('Escriba el celular del cliente: 10 dígitos, o con el código del país.');
    if (!el('mensaje').value.trim()) return avisar('El mensaje está vacío.');
    window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(el('mensaje').value), '_blank', 'noopener,noreferrer');
    avisar('Se abrió WhatsApp con el mensaje escrito. Revíselo y envíelo allí.');
  });
  el('abrir-correo').addEventListener('click', () => {
    const c = el('correo-cliente').value.trim();
    if (!/^[\w.%+-]+@[\w.-]+\.[a-z]{2,}$/i.test(c)) return avisar('Escriba el correo del cliente.');
    if (!el('mensaje').value.trim()) return avisar('El mensaje está vacío.');
    location.href = 'mailto:' + c + '?subject=' + encodeURIComponent('Revisión de su historia laboral') + '&body=' + encodeURIComponent(el('mensaje').value);
    avisar('Se abrió su programa de correo con el mensaje escrito. Revíselo y envíelo allí.');
  });

  function cargar(texto) {
    const { filas, sinLeer } = A.leerTexto(texto, el('cual').value);
    cuerpo.replaceChildren();
    filas.forEach(filaEditable);
    el('estado').textContent = filas.length ? 'Se leyeron ' + filas.length + ' períodos. Compárelos con el PDF antes de usar las cifras.' : 'No se encontró ningún renglón con dos fechas y un número. Escriba los períodos a mano en el paso 2.';
    const caja = el('sin-leer');
    caja.replaceChildren();
    if (sinLeer.length) {
      const d = crear('details');
      d.append(crear('summary', (sinLeer.length === 1 ? '1 renglón no se usó' : sinLeer.length + ' renglones no se usaron') + ' (ábralo para verlo)'));
      const ul = crear('ul');
      sinLeer.slice(0, 200).forEach(l => ul.append(crear('li', l)));
      d.append(ul);
      caja.append(d);
    }
    calcular();
  }

  el('leer').addEventListener('click', () => cargar(el('pegado').value));
  el('cual').addEventListener('change', () => { if (el('pegado').value.trim()) cargar(el('pegado').value); });
  el('corte').addEventListener('input', calcular);
  el('anadir').addEventListener('click', () => { filaEditable({}); cuerpo.lastElementChild.querySelector('input').focus(); });
  el('borrar').addEventListener('click', () => {
    el('pegado').value = ''; el('corte').value = ''; el('estado').textContent = '';
    for (const id of ['exigidas', 'nombre', 'mensaje', 'celular', 'correo-cliente']) el(id).value = '';
    ultimo = null; editado = false; avisar(''); el('estado-caso').replaceChildren();
    el('sin-leer').replaceChildren(); cuerpo.replaceChildren(); calcular(); el('pegado').focus();
  });
  el('ejemplo').addEventListener('click', () => {
    el('pegado').value = [
      'EJEMPLO FICTICIO · no corresponde a ninguna persona',
      '900000001 EMPRESA FICTICIA UNO SAS 01/01/2000 31/12/2004 500.000 257,14 0,00 0,00 257,14',
      '900000002 TALLER INVENTADO LTDA 01/07/2005 31/12/2009 800.000 231,43 0,00 0,00 231,43',
      '900000002 TALLER INVENTADO LTDA 01/01/2010 30/06/2010 800.000 12,86 0,00 0,00 12,86',
      '900000003 COMERCIO DE EJEMPLO SA 01/06/2010 31/12/2011 1.000.000 81,43 0,00 0,00 81,43',
    ].join('\n');
    el('corte').value = '31/12/2011';
    cargar(el('pegado').value);
  });
})();
