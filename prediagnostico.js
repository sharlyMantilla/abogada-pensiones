// Intérprete de la tabla de decisiones local. No ejecuta código de las fichas.
export const fechaColombia = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function evaluar(datos, respuestas, fecha = fechaColombia()) {
  const fichas = new Set();
  const consulta = (detalle, resultado = 'revision_individual') => ({
    resultado, titulo: 'Solicite una revisión individual', detalle, fichas: [...fichas].sort(),
  });
  if (!datos?.flujo || !Array.isArray(datos.reglas) || !datos.revisarSistemaAntesDe ||
      fecha >= datos.revisarSistemaAntesDe || fecha < datos.fechaCorte) {
    return consulta('La fecha está fuera del período cubierto. Confirme con la abogada qué normas están vigentes.', 'revisar_vigencia');
  }
  const { nodos, variables } = datos.flujo;
  // El flujo nombra cada regla por su rol. La ficha que rige en la fecha lo ocupa.
  const activas = new Map([...datos.reglas, ...(Array.isArray(datos.relevos) ? datos.relevos : [])].filter(r => r.aplicable &&
    r.vigenteDesde.slice(0, 10) <= fecha &&
    (r.vigenteHasta.startsWith('sin fecha de fin') || r.vigenteHasta.slice(0, 10) >= fecha)
  ).map(r => [r.rol ?? r.id, r]));

  function usar(id) {
    const ficha = activas.get(id);
    if (!ficha) throw new Error('Falta una ficha vigente');
    fichas.add(ficha.id);
    return ficha;
  }

  function leer(expr) {
    if (Array.isArray(expr)) {
      const [op, a, b, c] = expr;
      if (op === 'si') return leer(a) ? leer(b) : leer(c);
      if (op === 'y') return expr.slice(1).every(leer);
      if (op === 'o') return expr.slice(1).some(leer);
      const x = leer(a), y = leer(b);
      switch (op) {
        case '=': return x === y;
        case '>=': return x >= y;
        case '>': return x > y;
        case 'max': return Math.max(x, y);
        case '-': return x - y;
        case '*': return x * y;
        case '/': return x / y;
        default: throw new Error('Operación desconocida');
      }
    }
    if (typeof expr !== 'string') return expr;
    if (expr === '$anio') return Number(fecha.slice(0, 4));
    if (expr.startsWith('@')) return respuestas[expr.slice(1)];
    if (expr.startsWith('$')) {
      const clave = expr.slice(1);
      if (!Object.hasOwn(variables, clave)) throw new Error('Variable desconocida');
      return leer(variables[clave]);
    }
    if (expr.startsWith('#')) {
      const [id, clave] = expr.slice(1).split('.');
      const p = usar(id).parametros[clave];
      if (!Number.isFinite(p)) throw new Error('Falta un parámetro');
      return p;
    }
    return expr;
  }

  function completar(texto = '') {
    return texto.replace(/\{([^}]+)\}/g, (_, clave) => {
      const numero = leer(clave.startsWith('#') ? clave : '$' + clave);
      if (!Number.isFinite(numero)) throw new Error('Cifra inválida');
      return numero.toLocaleString('es-CO', { maximumFractionDigits: 4 });
    });
  }

  try {
    let nombre = 'inicio';
    const vistos = new Set();
    while (!vistos.has(nombre)) {
      vistos.add(nombre);
      const nodo = nodos[nombre];
      for (const ref of nodo.usar ?? []) {
        const id = leer(ref);
        if (id) usar(id);
      }
      if (nodo.resultado) return {
        resultado: nodo.resultado, titulo: completar(nodo.titulo), detalle: completar(nodo.detalle),
        fichas: [...fichas].sort(),
      };
      if (nodo.campo) {
        const dato = respuestas[nodo.campo];
        const pregunta = { ...nodo, titulo: completar(nodo.titulo), ayuda: completar(nodo.ayuda) };
        if (!Object.hasOwn(respuestas, nodo.campo)) return { pregunta };
        if (dato === null && !nodo.admiteNulo) {
          return consulta('Puede consultar sin dar más información aquí. Para precisar la orientación conviene aclarar esta pregunta con Dariela. «' + pregunta.titulo + '»');
        }
        if (nodo.opciones ? !nodo.opciones.some(([v]) => v === dato) :
          (!Number.isFinite(dato) || dato < 0 || dato > (nodo.maximo ?? Number.MAX_SAFE_INTEGER) ||
          (nodo.entero && !Number.isInteger(dato)))) {
          return { pregunta, error: 'Revise el valor indicado.' };
        }
        nombre = nodo.siguiente;
      } else {
        nombre = leer(nodo.condicion) ? nodo.cumple : nodo.otro;
      }
    }
    throw new Error('Ruta circular');
  } catch {
    return consulta('Falta verificar una regla para este cálculo. Consúltelo con la abogada antes de decidir.', 'reglas_incompletas');
  }
}

// Número internacional sin +. Nunca usar el número de pagos como contacto.
const whatsappConfirmado = '573155964247';

export function enlaceWhatsApp(numero, mensaje) {
  if (!/^[1-9]\d{7,14}$/.test(numero) || !mensaje.trim()) return null;
  return 'https://wa.me/' + numero + '?text=' + encodeURIComponent(mensaje);
}

export function mensajeConsulta(resultado, incluirDetalle = false) {
  // Las rutas de salud y sobrevivientes omiten el detalle y los identificadores.
  return 'Hola, Dariela. Hice el prediagnóstico de pensión y quisiera consultar mi caso. ' +
    'Entiendo que es orientación general, no un concepto jurídico ni un cálculo definitivo de mi pensión. ' +
    (incluirDetalle ? 'La orientación fue «' + resultado.titulo + '». ' + resultado.detalle + ' ' : '') +
    (incluirDetalle && resultado.fichas.length ? 'Fichas de orientación: ' + resultado.fichas.join(', ') + '. ' : '') +
    '¿Qué documentos debo preparar y cuál es el valor de la consulta?';
}

export function mostrarGuia(r) {
  // "falta_edad" también puede remitir solo a una proyección del fondo.
  if (['falta_edad', 'datos_contradictorios'].includes(r.resultado)) return /historia laboral/i.test(r.detalle);
  return ['faltan_semanas', 'cumple_umbral_ordinario', 'revisar_indemnizacion',
    'pedir_historia_laboral', 'revisar_mora_patronal', 'reunir_soportes', 'aclarar_vacios'].includes(r.resultado);
}

function iniciarPagina() {
  const el = id => document.getElementById(id);
  const crear = (tipo, texto) => {
    const nodo = document.createElement(tipo);
    nodo.textContent = texto;
    return nodo;
  };
  const autorizado = () => el('datos').checked && el('aviso').checked;
  const actualizar = () => { el('empezar').disabled = !autorizado(); };
  const limpiarAvisoResumen = () => {
    el('error-resumen').textContent = '';
    el('resumen').removeAttribute('aria-invalid');
  };
  let datos;
  let historia = [];
  let intento = 0;

  function borrar() {
    intento++;
    historia = [];
    el('datos').checked = el('aviso').checked = false;
    el('paso').hidden = el('acciones').hidden = el('resultado').hidden = true;
    el('entrada').hidden = false;
    el('resumen').value = '';
    el('resumen').removeAttribute('aria-invalid');
    el('whatsapp').disabled = true;
    cerrarLecturas();
    for (const id of ['estado', 'detalle', 'fuentes', 'cautela', 'orientacion', 'controles', 'pregunta', 'ayuda', 'error', 'error-resumen']) {
      el(id).replaceChildren();
    }
    actualizar();
  }

  // Las dos lecturas usan rutas fijas sin respuestas ni datos en la URL.
  const SECCIONES_INFORME = ['que-recibe', 'que-no-incluye', 'ejemplo-ficticio'];
  const SECCIONES_GUIA = ['donde', 'claves', 'que-revisar', 'faltantes', 'corregir'];
  // Páginas oficiales a las que la guía puede enlazar; cualquier otro enlace externo se retira.
  const OFICIALES = ['ruaf.sispro.gov.co', 'sede.colpensiones.gov.co', 'www.colpensiones.gov.co', 'www.porvenir.com.co', 'www.skandia.co', 'www.proteccion.com', 'www.colfondos.com.co'];
  const MENSAJE_INFORME = 'Hola, Dariela. Quiero que revise mi historia laboral (servicio pago). ¿Cuál es el valor y cómo le envío el PDF?';
  function ofrecerInforme() {
    const url = enlaceWhatsApp(whatsappConfirmado, MENSAJE_INFORME);
    if (!url) return [crear('p', 'Si prefiere que la abogada revise su historia laboral (servicio pago), podrá pedirlo al final, en «Consultar con Dariela».')];
    const b = crear('button', 'Quiero que la abogada revise mi historia laboral (servicio pago)');
    b.type = 'button';
    b.className = 'boton';
    b.addEventListener('click', () => { if (autorizado()) window.open(url, '_blank', 'noopener,noreferrer'); });
    const caja = crear('div', '');
    caja.className = 'servicio-pago';
    caja.append(crear('p', 'Si no quiere hacer la cuenta usted mismo, la abogada puede revisar su historia laboral y entregarle un informe. Es un servicio pago: el valor se le informa antes de empezar y nada se envía hasta que usted escriba.'), b);
    return [caja];
  }
  // En el tutorial se pregunta primero la entidad y se muestran solo sus pasos. La respuesta no se guarda ni se envía.
  const ENTIDADES = [['colpensiones', 'Colpensiones'], ['porvenir', 'Porvenir'], ['proteccion', 'Protección'], ['colfondos', 'Colfondos'], ['skandia', 'Skandia']];
  function elegirEntidad(trozos) {
    const raices = trozos.filter(n => n.nodeType === 1);
    const todos = sel => raices.flatMap(n => [...(n.matches(sel) ? [n] : []), ...n.querySelectorAll(sel)]);
    const lista = todos('dl')[0], fondos = todos('[data-grupo="fondos"]');
    const pasos = todos('[data-entidad]').filter(p => p.dataset.entidad !== 'ruaf');
    if (!lista || pasos.length < ENTIDADES.length) return;
    // Quien no sabe dónde está afiliado despliega primero cómo averiguarlo; los demás lo dejan plegado.
    const ruaf = todos('[data-entidad="ruaf"]')[0];
    let previa = null;
    if (ruaf) {
      previa = document.createElement('details');
      previa.className = 'previa';
      previa.append(crear('summary', '¿No sabe dónde está afiliado? Despliegue aquí para ver cómo averiguarlo'));
      const cuerpo = crear('div', '');
      cuerpo.append(...(ruaf.querySelector('dd') ?? ruaf).childNodes);
      previa.append(cuerpo);
      ruaf.remove();
    }
    const caja = crear('div', '');
    caja.className = 'elegir-entidad';
    caja.setAttribute('role', 'group');
    caja.setAttribute('aria-label', 'Entidad donde está afiliado');
    caja.append(crear('p', '¿En qué entidad está afiliado? Elija una para ver solo sus pasos.'));
    const botones = [];
    const elegir = clave => {
      for (const p of pasos) p.hidden = p.dataset.entidad !== clave;
      for (const f of fondos) f.hidden = !pasos.some(p => !p.hidden && f.contains(p));
      for (const b of botones) b.setAttribute('aria-pressed', String(b.dataset.entidad === clave));
    };
    for (const [clave, nombre] of ENTIDADES) {
      const b = crear('button', nombre);
      b.type = 'button';
      b.className = 'boton boton-claro';
      b.dataset.entidad = clave;
      b.addEventListener('click', () => elegir(clave));
      botones.push(b);
      caja.append(b);
    }
    // La lista es un trozo suelto que todavía no está en la página: la caja entra en la misma fila.
    const lugar = trozos.indexOf(lista);
    const nuevos = previa ? [previa, caja] : [caja];
    if (lugar >= 0) trozos.splice(lugar, 0, ...nuevos); else lista.before(...nuevos);
    elegir('');
  }
  function panelLectura(id, titulo, abrir, ocultar, secciones, archivo, cargar, activo, volver) {
    const boton = el('ver-' + id);
    const contenido = el(id + '-contenido');
    const estado = el(id + '-estado');
    let version = 0;
    function cerrarPanel() {
      version++;
      contenido.hidden = true;
      contenido.replaceChildren();
      estado.replaceChildren();
      boton.disabled = false;
      boton.textContent = abrir;
      boton.setAttribute('aria-expanded', 'false');
    }

    async function desplegar() {
      const actual = ++version;
      boton.disabled = true;
      estado.textContent = 'Cargando ' + titulo + '…';
      try {
        const respuesta = await cargar();
        if (!respuesta.ok) throw new Error();
        const pagina = new DOMParser().parseFromString(await respuesta.text(), 'text/html');
        const trozos = [];
        for (const id of secciones) {
          const origen = pagina.getElementById(id)?.querySelector('.ancho');
          if (!origen) throw new Error();
          const copia = document.importNode(origen, true);
          copia.querySelectorAll('script, style, iframe, form, object, embed, link, img').forEach(n => n.remove());
          for (const n of copia.querySelectorAll('*')) {
            for (const a of [...n.attributes]) if (a.name === 'id' || a.name.startsWith('on')) n.removeAttribute(a.name);
          }
          for (const [de, a] of [['h3', 'h4'], ['h2', 'h3']]) {
            for (const t of copia.querySelectorAll(de)) {
              const nuevo = document.createElement(a);
              nuevo.append(...t.childNodes);
              t.replaceWith(nuevo);
            }
          }
          // Un enlace dentro de la explicación abre otra pestaña: esta conserva las respuestas.
          for (const enlace of copia.querySelectorAll('a')) {
            enlace.setAttribute('target', '_blank');
            const destino = new URL(enlace.getAttribute('href'), location.href);
            const oficial = destino.protocol === 'https:' && OFICIALES.includes(destino.hostname);
            if (!oficial && (destino.origin !== location.origin || destino.search || destino.hash)) {
              enlace.replaceWith(...enlace.childNodes);
              continue;
            }
            enlace.setAttribute('rel', 'noopener noreferrer');
            if (!/otra pestaña/.test(enlace.textContent)) enlace.append(' (otra pestaña)');
          }
          trozos.push(...copia.childNodes);
        }
        if (actual !== version || !activo()) return;
        const cerrar = crear('button', volver ? 'Ocultar y volver a la pregunta' : 'Ocultar y volver a mi orientación');
        cerrar.type = 'button';
        cerrar.className = 'boton boton-claro';
        cerrar.addEventListener('click', () => { cerrarPanel(); (volver ? volver() : el('orientacion')).focus(); });
        if (id === 'informe') trozos.push(crear('p', 'Si quiere pedir el informe, use «Consultar con Dariela», más abajo. Nada se envía hasta que usted lo decida.'));
        if (id === 'tutorial') elegirEntidad(trozos);
        if (id === 'tutorial') trozos.push(crear('p', 'Cuando tenga el documento, busque el total de semanas y escríbalo en la casilla de arriba. Las páginas de las entidades a veces fallan o piden registrarse: si no lo consigue ahora, puede continuar con «No lo sé o prefiero omitirlo» y recibirá igualmente una orientación.'));
        if (id !== 'informe') trozos.push(...ofrecerInforme());
        contenido.replaceChildren(...trozos, cerrar);
        contenido.hidden = false;
        estado.replaceChildren();
        boton.textContent = ocultar;
        boton.setAttribute('aria-expanded', 'true');
        boton.disabled = false;
        if (id !== 'informe') contenido.focus();
      } catch {
        if (actual !== version) return;
        cerrarPanel();
        const enlace = crear('a', 'Abrir ' + titulo + ' en otra pestaña');
        enlace.href = archivo;
        enlace.target = '_blank';
        enlace.rel = 'noopener noreferrer';
        estado.replaceChildren(crear('span', 'No fue posible mostrarla aquí. Sus respuestas siguen en esta página. '), enlace);
      }
    }

    boton.addEventListener('click', () => {
      if (!activo()) return;
      if (contenido.hidden) desplegar(); else cerrarPanel();
    });
    return cerrarPanel;
  }

  const cerrarInforme = panelLectura('informe', 'la explicación del informe',
    'Ver qué incluye y un ejemplo ficticio', 'Ocultar la explicación del informe',
    SECCIONES_INFORME, 'informe-historia-laboral.html',
    () => fetch('./informe-historia-laboral.html', { credentials: 'omit', redirect: 'error' }),
    () => !el('resultado').hidden);
  const leerGuia = () => fetch('./como-obtener-y-leer-historia-laboral.html', { credentials: 'omit', redirect: 'error' });
  const cerrarGuia = panelLectura('guia', 'la guía de historia laboral',
    'Cómo obtener y leer mi historia laboral', 'Ocultar la guía de historia laboral',
    SECCIONES_GUIA, 'como-obtener-y-leer-historia-laboral.html',
    leerGuia,
    () => !el('resultado').hidden && !el('guia').hidden);
  // El mismo texto, más corto, junto a la pregunta de las semanas.
  const cerrarTutorial = panelLectura('tutorial', 'los pasos para descargar su historia laboral',
    '¿No sabe cuántas semanas tiene? Vea cómo descargar su historia laboral', 'Ocultar los pasos',
    ['donde', 'claves'], 'como-obtener-y-leer-historia-laboral.html',
    leerGuia,
    () => !el('paso').hidden && !el('tutorial').hidden,
    () => el('controles').querySelector('input') ?? el('pregunta'));

  function cerrarLecturas() {
    cerrarInforme();
    cerrarGuia();
    cerrarTutorial();
    el('guia').hidden = true;
    el('tutorial').hidden = true;
  }

  function pintarResultado(r) {
    cerrarLecturas();
    el('guia').hidden = !mostrarGuia(r);
    el('orientacion').textContent = r.titulo;
    el('detalle').textContent = r.detalle;
    const usadas = [...datos.reglas, ...(datos.relevos ?? [])].filter(f => r.fichas.includes(f.id));
    const lista = el('fuentes');
    const grupo = document.createElement('details');
    grupo.className = 'reglas-usadas';
    grupo.append(crear('summary', 'Reglas utilizadas (' + usadas.length + '): ver las normas'));
    lista.replaceChildren(usadas.length ? grupo : crear('strong', 'Sin cálculo individual'));
    for (const f of usadas) {
      const desplegable = document.createElement('details');
      desplegable.append(crear('summary', f.id + ' · ' + f.titulo),
        crear('p', f.queDice), crear('p', f.norma + ' ' + f.sentencia),
        crear('p', 'Fuente consultada el ' + f.consultadaEl + ' · ' + f.fuente));
      grupo.append(desplegable);
    }
    const fecha = usadas.map(f => f.consultadaEl).sort().at(-1) || datos.ultimaConsulta;
    el('cautela').textContent = 'Revisión documental más reciente: ' + (fecha || 'pendiente') + '. ' +
      (usadas.some(f => !f.revisadaPorDariela) ? 'Pendiente de revisión por Dariela. ' : '') +
      (usadas.some(f => f.parametros.supletoria) ? 'La reducción de semanas es supletoria. Confirme su vigencia para el año de su caso.' : '');
    el('resumen').value = mensajeConsulta(r, datos.flujo.temasPrivados?.includes(historia[0]?.[1]) === false);
    limpiarAvisoResumen();
    el('pendiente').hidden = Boolean(enlaceWhatsApp(whatsappConfirmado, el('resumen').value));
    el('whatsapp').disabled = !el('pendiente').hidden;
    el('orientacion').focus();
  }

  function mostrar() {
    if (!autorizado()) return borrar();
    const r = evaluar(datos, Object.fromEntries(historia));
    el('entrada').hidden = true;
    el('acciones').hidden = false;
    el('paso').hidden = !r.pregunta;
    el('resultado').hidden = Boolean(r.pregunta);
    el('controles').replaceChildren();
    el('error').textContent = '';
    cerrarTutorial();
    el('tutorial').hidden = true;
    if (!r.pregunta) return pintarResultado(r);
    const q = r.pregunta;
    el('tutorial').hidden = !/^semanas/.test(q.campo);
    el('progreso').textContent = 'Pregunta ' + (historia.length + 1);
    el('pregunta').textContent = q.titulo;
    el('ayuda').textContent = q.ayuda;
    const responder = valor => {
      historia.push([q.campo, valor]);
      mostrar();
    };
    const boton = (texto, clase, accion) => {
      const b = crear('button', texto);
      b.className = 'boton ' + clase;
      b.type = 'button';
      b.addEventListener('click', accion);
      el('controles').append(b);
    };
    if (q.opciones) {
      for (const [valor, texto] of q.opciones) boton(texto, 'boton-claro opcion', () => responder(valor));
    } else {
      const campo = document.createElement('input');
      campo.type = 'text';
      campo.inputMode = q.entero ? 'numeric' : 'decimal';
      campo.autocomplete = 'off';
      campo.spellcheck = false;
      campo.maxLength = 12;
      campo.setAttribute('aria-labelledby', 'pregunta');
      campo.setAttribute('aria-describedby', 'ayuda error');
      el('controles').append(campo);
      const avanzar = () => {
        const raw = campo.value.trim();
        const n = Number(raw.replace(',', '.'));
        if (!/^\d+(?:[.,]\d{1,4})?$/.test(raw) || n > (q.maximo ?? Number.MAX_SAFE_INTEGER) ||
            (q.entero && !Number.isInteger(n))) {
          el('error').textContent = q.entero ? 'Escriba los años completos, sin decimales.' :
            q.maximo ? 'Indique un valor entre 0 y ' + q.maximo + '.' : 'Escriba un número sin separador de miles, por ejemplo 1200 o 1200,5.';
          campo.setAttribute('aria-invalid', 'true');
          campo.focus();
          return;
        }
        responder(n);
      };
      campo.addEventListener('keydown', e => { if (e.key === 'Enter') avanzar(); });
      boton('Continuar', '', avanzar);
      boton('No lo sé o prefiero omitirlo', 'boton-claro', () => responder(null));
    }
    el('pregunta').focus();
  }

  for (const id of ['datos', 'aviso']) el(id).addEventListener('change', actualizar);
  el('empezar').addEventListener('click', async () => {
    if (!autorizado()) return;
    const actual = ++intento;
    el('empezar').disabled = true;
    el('estado').textContent = 'Cargando las reglas de pensiones…';
    try {
      const respuesta = await fetch('./reglas.json', { cache: 'no-store', credentials: 'omit', redirect: 'error' });
      if (!respuesta.ok) throw new Error();
      const json = await respuesta.json();
      if (actual !== intento) return;
      if (!json.flujo?.nodos || !json.reglas?.length) throw new Error();
      datos = json;
      el('estado').textContent = '';
      mostrar();
    } catch {
      if (actual !== intento) return;
      el('estado').textContent = 'No fue posible cargar las reglas. Recargue la página desde el sitio e intente de nuevo.';
      actualizar();
    }
  });
  el('anterior').addEventListener('click', () => {
    if (!historia.length) { borrar(); el('datos').focus(); return; }
    historia.pop();
    cerrarLecturas();
    el('resumen').value = '';
    limpiarAvisoResumen();
    el('fuentes').replaceChildren();
    el('detalle').textContent = el('orientacion').textContent = '';
    mostrar();
  });
  el('borrar').addEventListener('click', () => { borrar(); el('datos').focus(); });
  el('resumen').addEventListener('input', () => {
    if (el('resumen').value.trim()) limpiarAvisoResumen();
  });
  el('whatsapp').addEventListener('click', () => {
    if (!autorizado() || el('resultado').hidden || el('whatsapp').disabled) return;
    const texto = el('resumen').value;
    if (!texto.trim()) {
      el('error-resumen').textContent = 'Escriba su consulta o pulse «Volver» para recuperar el resumen.';
      el('resumen').setAttribute('aria-invalid', 'true');
      el('resumen').focus();
      return;
    }
    limpiarAvisoResumen();
    const url = enlaceWhatsApp(whatsappConfirmado, texto);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  });
  window.addEventListener('pagehide', borrar);
  window.addEventListener('pageshow', borrar);
  borrar();
}

if (typeof document !== 'undefined') iniciarPagina();

