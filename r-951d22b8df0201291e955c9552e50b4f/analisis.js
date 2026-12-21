// Análisis de los períodos de una historia laboral. Funciona en el navegador (sin red) y en Node para las pruebas.
// No aplica reglas de pensiones: solo suma lo que el documento reporta y señala fechas que conviene mirar.
(function (raiz) {
  'use strict';
  const DIA = 86400000;

  function fecha(a, m, d) {
    const f = new Date(Date.UTC(a, m - 1, d));
    return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f : null;
  }
  const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();

  // Acepta 31/12/2020, 31-12-2020, 2020-12-31 y, para meses completos, 12/2020 o 2020-12.
  function leerFecha(texto, finDeMes) {
    const t = String(texto ?? '').trim();
    let m;
    if ((m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) return fecha(+m[3], +m[2], +m[1]);
    if ((m = t.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/))) return fecha(+m[1], +m[2], +m[3]);
    if ((m = t.match(/^(\d{1,2})[/-](\d{4})$/)) && +m[1] >= 1 && +m[1] <= 12) return fecha(+m[2], +m[1], finDeMes ? ultimoDia(+m[2], +m[1]) : 1);
    if ((m = t.match(/^(\d{4})[/-](\d{1,2})$/)) && +m[2] >= 1 && +m[2] <= 12) return fecha(+m[1], +m[2], finDeMes ? ultimoDia(+m[1], +m[2]) : 1);
    return null;
  }

  function escribirFecha(f) {
    const p = n => String(n).padStart(2, '0');
    return p(f.getUTCDate()) + '/' + p(f.getUTCMonth() + 1) + '/' + f.getUTCFullYear();
  }

  // 1.234,56 · 1,234.56 · 51,43 · 51.43 · 1.234 (miles)
  function leerNumero(texto) {
    let t = String(texto ?? '').trim().replace(/\s/g, '');
    if (!/^\d[\d.,]*$/.test(t)) return null;
    t = t.replace(/[.,]+$/, '');
    const punto = t.lastIndexOf('.'), coma = t.lastIndexOf(',');
    if (punto >= 0 && coma >= 0) {
      const dec = punto > coma ? '.' : ',';
      t = t.split(dec === '.' ? ',' : '.').join('').replace(dec, '.');
    } else if (punto >= 0 || coma >= 0) {
      const sep = punto >= 0 ? '.' : ',';
      const partes = t.split(sep);
      const decimal = partes.length === 2 && partes[1].length !== 3;
      t = decimal ? partes.join('.') : partes.join('');
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  const redondear = n => Math.round(n * 100) / 100;
  const escribirNumero = n => redondear(n).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  // Cada renglón útil trae dos fechas y, después, uno o más números.
  // cual: 'ultimo' (por defecto) o 'primero' de los números que siguen a la segunda fecha.
  function leerTexto(texto, cual) {
    const FECHA = /\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}[/-]\d{4}|\d{4}[/-]\d{1,2}/g;
    const filas = [], sinLeer = [];
    for (const bruto of String(texto ?? '').split(/\r?\n/)) {
      const linea = bruto.replace(/\t/g, ' ').trim();
      if (!linea) continue;
      const hallazgos = [...linea.matchAll(FECHA)];
      const validas = hallazgos.filter(h => leerFecha(h[0]));
      if (validas.length < 2) { sinLeer.push(linea); continue; }
      const [a, b] = validas;
      const desde = leerFecha(a[0], false), hasta = leerFecha(b[0], true);
      const resto = linea.slice(b.index + b[0].length);
      const numeros = (resto.match(/\d[\d.,]*/g) ?? []).map(leerNumero).filter(n => n !== null);
      if (!numeros.length) { sinLeer.push(linea); continue; }
      const semanas = cual === 'primero' ? numeros[0] : numeros[numeros.length - 1];
      let empleador = linea.slice(0, a.index).replace(/[|;]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!empleador) empleador = resto.replace(/\d[\d.,]*/g, ' ').replace(/[|;$]+/g, ' ').replace(/\s+/g, ' ').trim();
      filas.push({ desde: escribirFecha(desde), hasta: escribirFecha(hasta), empleador, semanas, observacion: '' });
    }
    return { filas, sinLeer };
  }

  const dias = (a, b) => Math.round((b - a) / DIA) + 1; // ambos extremos incluidos
  function restarAnios(f, n) {
    const a = f.getUTCFullYear() - n, m = f.getUTCMonth() + 1;
    const d = Math.min(f.getUTCDate(), ultimoDia(a, m));
    return new Date(Date.UTC(a, m - 1, d) + DIA);
  }

  function analizar(filasEntrada, corteTexto) {
    const errores = [], filas = [];
    filasEntrada.forEach((f, i) => {
      const n = i + 1;
      const desde = leerFecha(f.desde, false), hasta = leerFecha(f.hasta, true);
      const semanas = typeof f.semanas === 'number' ? f.semanas : leerNumero(f.semanas);
      if (!desde || !hasta) return errores.push('Renglón ' + n + ': revise las fechas.');
      if (hasta < desde) return errores.push('Renglón ' + n + ': la fecha final es anterior a la inicial.');
      if (semanas === null || semanas < 0) return errores.push('Renglón ' + n + ': revise el número de semanas.');
      filas.push({ n, desde, hasta, semanas, empleador: String(f.empleador ?? '').trim() || '(sin nombre)', observacion: String(f.observacion ?? '').trim() });
    });
    const orden = [...filas].sort((a, b) => a.desde - b.desde || a.hasta - b.hasta);
    const total = redondear(filas.reduce((s, f) => s + f.semanas, 0));

    const corte = leerFecha(corteTexto, true) || (orden.length ? new Date(Math.max(...orden.map(f => +f.hasta))) : null);
    function enVentana(anios) {
      if (!corte) return 0;
      const inicio = restarAnios(corte, anios);
      let s = 0;
      for (const f of filas) {
        const a = Math.max(+f.desde, +inicio), b = Math.min(+f.hasta, +corte);
        if (b >= a) s += f.semanas * dias(a, b) / dias(f.desde, f.hasta);
      }
      return redondear(s);
    }

    const mapa = new Map();
    for (const f of orden) {
      const e = mapa.get(f.empleador) ?? { empleador: f.empleador, semanas: 0, periodos: 0, desde: f.desde, hasta: f.hasta };
      e.semanas = redondear(e.semanas + f.semanas); e.periodos++;
      if (f.desde < e.desde) e.desde = f.desde;
      if (f.hasta > e.hasta) e.hasta = f.hasta;
      mapa.set(f.empleador, e);
    }

    // Tiempo sin ningún período, entre el primero y el último.
    const vacios = [];
    let cubiertoHasta = null;
    for (const f of orden) {
      if (cubiertoHasta !== null && +f.desde - cubiertoHasta > DIA) {
        const a = new Date(cubiertoHasta + DIA), b = new Date(+f.desde - DIA);
        vacios.push({ desde: a, hasta: b, dias: dias(a, b) });
      }
      cubiertoHasta = Math.max(cubiertoHasta ?? 0, +f.hasta);
    }

    const traslapes = [];
    for (let i = 0; i < orden.length; i++) {
      for (let j = i + 1; j < orden.length && orden[j].desde <= orden[i].hasta; j++) {
        const a = orden[j].desde, b = new Date(Math.min(+orden[i].hasta, +orden[j].hasta));
        traslapes.push({ renglones: [orden[i].n, orden[j].n], empleadores: [orden[i].empleador, orden[j].empleador], desde: a, hasta: b, dias: dias(a, b) });
      }
    }

    // Señal, no conclusión: semanas reportadas frente al tiempo de calendario del período.
    const diferencias = [];
    for (const f of orden) {
      const calendario = dias(f.desde, f.hasta) / 7;
      if (f.semanas < calendario * 0.95 - 0.5) diferencias.push({ ...f, calendario: redondear(calendario), tipo: 'menos', diferencia: redondear(calendario - f.semanas) });
      else if (f.semanas > calendario + 0.5) diferencias.push({ ...f, calendario: redondear(calendario), tipo: 'mas', diferencia: redondear(f.semanas - calendario) });
    }

    return { errores, filas: orden, total, corte, ultimosTres: enVentana(3), ultimoAnio: enVentana(1), empleadores: [...mapa.values()], vacios, traslapes, diferencias };
  }

  // Resumen en palabras sencillas y borrador del mensaje para el cliente. La abogada lo revisa antes de enviarlo.
  function resumir(r, exigidasTexto, nombre) {
    const exigidas = leerNumero(exigidasTexto);
    const faltan = exigidas === null ? null : Math.max(0, redondear(exigidas - r.total));
    const estado = exigidas === null ? 'sin_requisito' : faltan > 0 ? 'faltan' : 'completa';
    const avisos = r.vacios.length + r.diferencias.length + r.traslapes.length;
    const cuantos = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
    const lineas = ['Hola' + (String(nombre ?? '').trim() ? ', ' + String(nombre).trim() : '') + '. Le escribe Dariela Palencia, abogada. Revisé la historia laboral que me envió' + (r.corte ? ', con corte al ' + escribirFecha(r.corte) : '') + '.', ''];
    lineas.push('Semanas que reporta el documento: ' + escribirNumero(r.total) + '.');
    if (estado === 'faltan') lineas.push('Para el requisito que revisamos se exigen ' + escribirNumero(exigidas) + ' semanas: le faltan ' + escribirNumero(faltan) + '.');
    if (estado === 'completa') lineas.push('Para el requisito que revisamos se exigen ' + escribirNumero(exigidas) + ' semanas: el documento ya las reporta.');
    if (avisos) {
      lineas.push('', 'Antes de dar una cifra definitiva hay ' + cuantos(avisos, 'punto', 'puntos') + ' por aclarar:');
      if (r.vacios.length) lineas.push('- ' + cuantos(r.vacios.length, 'tramo', 'tramos') + ' de tiempo en que no aparece ningún aporte.');
      if (r.diferencias.length) lineas.push('- ' + cuantos(r.diferencias.length, 'período', 'períodos') + ' con un número de semanas que no coincide con su duración.');
      if (r.traslapes.length) lineas.push('- ' + cuantos(r.traslapes.length, 'caso', 'casos') + ' de fechas que aparecen en dos renglones.');
      lineas.push('', 'Para aclararlos necesito que me cuente si trabajó o cotizó en esas fechas y qué soportes conserva (certificaciones laborales, contratos o colillas de pago).');
    } else if (estado === 'faltan') {
      lineas.push('', 'En una consulta podemos revisar qué opciones tiene para completar las semanas y qué puede pedir si no las alcanza.');
    } else if (estado === 'completa') {
      lineas.push('', 'En una consulta podemos revisar los demás requisitos y los documentos para la solicitud.');
    } else {
      lineas.push('', 'En una consulta podemos revisar qué requisito aplica a su caso.');
    }
    lineas.push('', 'Este es un resumen de lo que reporta el documento; no es una decisión de la entidad.');
    return { estado, exigidas, faltan, avisos, mensaje: lineas.join('\n') };
  }

  const api = { leerFecha, escribirFecha, leerNumero, escribirNumero, leerTexto, analizar, resumir };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.Analisis = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
