// Interfaz del predictor de toxicidad. El cálculo vive en inferencia_tox.js; las cifras salen de datos/predictor/*.json.
import { evaluarEndpoint, curvaDosis, normalizarMaterial, TIERS } from './inferencia_tox.js';
import { formatoNumero } from '../assets/js/nucleo.js';

const ORDEN = ['mtt', 'd70', 'ecotox', 'genotox'];
const TITULOS = {
  mtt: 'Viabilidad in vitro y citotoxicidad (MTT, 24 h)',
  d70: 'Potencia citotóxica: tier de D70',
  ecotox: 'Ecotoxicidad: EC50 en Daphnia magna, 48 h',
  genotox: 'Genotoxicidad: ensayo cometa (solo TiO₂)',
};
const CORTOS = { mtt: 'Viabilidad MTT', d70: 'D70', ecotox: 'Ecotox', genotox: 'Cometa' };
const VEREDICTO = {
  Alta: 'La más sólida del predictor: orienta sobre un artículo nuevo de este material, pero el error sigue siendo amplio.',
  Media: 'Orientativa: mejora a la referencia simple, pero el error sigue siendo amplio.',
  Baja: 'No confiable para decidir nada: úsala solo como exploración.',
  'No predecible': 'No se calcula.',
};
const DESCRIPTORES = [
  ['nuc_frac_atom_O', 'Fracción atómica de O', 2], ['nuc_Z_medio', 'Número atómico medio', 1],
  ['nuc_en_pauling_media', 'Electronegatividad media (Pauling)', 2], ['nuc_en_pauling_rango', 'Rango de electronegatividad', 2],
  ['nuc_grupo_medio', 'Grupo medio', 1], ['nuc_periodo_medio', 'Periodo medio', 1], ['nuc_n_elementos', 'Número de elementos', 0],
];
const VARIABLES = {
  log_dosis: 'Dosis', log_tiempo: 'Tiempo', linea: 'Línea celular', material_grupo: 'Identidad del material',
  oxidacion: 'Estado de oxidación', ...Object.fromEntries(DESCRIPTORES.map(([k, n]) => [k, n])),
};
const EJEMPLOS = [['ZnO', 'ZnO'], ['Ag metálica', 'Ag'], ['TiO2', 'TiO₂'], ['SiO2', 'SiO₂'], ['CuO', 'CuO'], ['Au', 'Au'], ['ZnS', 'ZnS']];

function h(tag, attrs = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...hijos.flat().filter((x) => x != null && x !== false));
  return el;
}
const n = (x, d = 2) => (x == null || !Number.isFinite(Number(x)) ? 'no estimable' : formatoNumero(Number(x), d));
const pct = (x) => (x == null ? 'no estimable' : `${n(100 * x, 0)} %`);
const slug = (t) => t.toLowerCase().replace(/\s+/g, '-');

function escalaTiers(activo, probabilidades) {
  return h('ol', { class: 'pt-escala', 'aria-label': 'Escala de cuatro tiers de potencia' },
    [1, 2, 3, 4].map((i) => h('li', { class: `pt-t${i}${i === activo ? ' activo' : ''}`, 'aria-current': i === activo ? 'true' : null },
      h('strong', {}, `Tier ${i}`), h('span', {}, TIERS[i].rango),
      probabilidades ? h('span', { class: 'pt-prob' }, pct(probabilidades[i - 1])) : null)));
}

function filaMetrica(nombre, ...valores) {
  return h('tr', {}, h('th', { scope: 'row' }, nombre), valores.map((v) => h('td', { class: 'num' }, v)));
}

function tablaErrores(clave, r, meta) {
  const e = r.soporte?.error;
  const clas = clave === 'd70';
  const unidad = clas ? 'tiers' : clave === 'ecotox' ? 'log₁₀ mg/L' : clave === 'mtt' ? 'puntos de viabilidad' : '% ADN en cola';
  const filas = [];
  if (e) {
    filas.push(filaMetrica('Este material', n(e.mae), clas ? 'no aplica' : n(e.r2), n(e.mae_referencia)));
  }
  const p = meta.publicacion, c = meta.composicion;
  const r2 = (m) => (clas ? 'no aplica' : n(m.r2));
  const maeDe = (m) => (clas ? `κ ${n(m.kappa)}` : n(m.mae));
  const refDe = (m) => (clas ? `κ ${n(m.comparador.kappa)}` : n(m.comparador.mae));
  filas.push(filaMetrica('Modelo, artículos reservados', maeDe(p), r2(p), refDe(p)));
  filas.push(c.estado === 'calculado'
    ? filaMetrica('Modelo, material no visto', maeDe(c), r2(c), refDe(c))
    : filaMetrica('Modelo, material no visto', 'no estimable', 'no estimable', 'no estimable'));
  return h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla pt-tabla' },
    h('caption', {}, `Error fuera de muestra (MAE en ${unidad}${clas ? '; κ de acuerdo ordinal en las filas del modelo' : ''})`),
    h('thead', {}, h('tr', {}, ['Alcance', clas ? 'MAE o κ' : 'MAE', 'R²', 'Referencia'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, filas)));
}

function barrasImportancia(meta) {
  const items = Object.entries(meta.importancia || {}).slice(0, 6);
  const max = Math.max(...items.map(([, v]) => v), 0.0001);
  return h('ul', { class: 'pt-importancia' }, items.map(([k, v]) => h('li', {},
    h('span', {}, VARIABLES[k] || k),
    h('span', { class: 'pt-pista', 'aria-hidden': 'true' }, h('span', { style: `width:${(100 * v) / max}%` })),
    h('span', { class: 'num' }, pct(v)))));
}

function grafico(curva, dosis, valor) {
  const W = 360, H = 200, m = { i: 40, d: 10, s: 10, b: 36 };
  const x0 = Math.log10(curva[0][0]), x1 = Math.log10(curva.at(-1)[0]);
  const X = (d) => m.i + ((Math.log10(d) - x0) / (x1 - x0)) * (W - m.i - m.d);
  const Y = (v) => m.s + (1 - Math.min(120, v) / 120) * (H - m.s - m.b);
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, a, texto) => { const el = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) el.setAttribute(k, v); if (texto) el.textContent = texto; return el; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pt-grafico', role: 'img', 'aria-label': `Curva predicha de viabilidad frente a dosis, de ${n(curva[0][0])} a ${n(curva.at(-1)[0], 0)} mg/L` });
  for (const v of [0, 50, 100]) {
    svg.append(s('line', { x1: m.i, x2: W - m.d, y1: Y(v), y2: Y(v), class: 'pt-rejilla' }), s('text', { x: m.i - 5, y: Y(v) + 4, 'text-anchor': 'end' }, String(v)));
  }
  svg.append(s('line', { x1: m.i, x2: W - m.d, y1: Y(70), y2: Y(70), class: 'pt-umbral' }), s('text', { x: W - m.d, y: Y(70) - 4, 'text-anchor': 'end' }, '70 %'));
  svg.append(s('polyline', { points: curva.map(([d, v]) => `${X(d)},${Y(v)}`).join(' '), class: 'pt-curva' }));
  if (dosis >= curva[0][0] && dosis <= curva.at(-1)[0]) svg.append(s('circle', { cx: X(dosis), cy: Y(valor), r: 5, class: 'pt-punto' }));
  svg.append(s('text', { x: m.i, y: H - 20 }, n(curva[0][0])), s('text', { x: W - m.d, y: H - 20, 'text-anchor': 'end' }, n(curva.at(-1)[0], 0)),
    s('text', { x: (W + m.i) / 2, y: H - 4, 'text-anchor': 'middle' }, 'dosis (mg/L, escala logarítmica) · viabilidad (%)'));
  return svg;
}

function tarjeta(clave, r, meta, material, cond, modelo) {
  const art = h('article', { class: `tarjeta pt-card pt-${slug(r.fiabilidad)}`, 'data-modulo': 'tox' }, h('h3', {}, TITULOS[clave]));
  if (!r.predecible) {
    art.append(h('p', { class: 'pt-valor pt-nulo' }, 'No predecible'), h('ul', { class: 'pequeno' }, r.motivos.map((t) => h('li', {}, t))));
    return art;
  }
  if (clave === 'mtt') {
    art.append(h('p', { class: 'pt-valor' }, `${n(r.valor, 1)} % de viabilidad`),
      h('p', { class: `pt-sello ${r.citotoxico ? 'si' : 'no'}` }, r.citotoxico ? 'Citotóxico a esta dosis (viabilidad < 70 %)' : 'No citotóxico a esta dosis (viabilidad ≥ 70 %)'));
    if (r.banda) art.append(h('p', { class: 'pequeno' }, `Banda del 90 % de los errores: ${n(r.banda[0], 0)} a ${n(r.banda[1], 0)} %. Criterio de citotoxicidad: ISO 10993-5.`));
  } else if (clave === 'd70') {
    art.append(h('p', { class: 'pt-valor' }, `Tier ${r.tier.nivel}: ${r.tier.texto}`),
      h('p', { class: 'pequeno' }, `D70 es la dosis que deja la viabilidad en 70 %. Clasificación sin dosis de entrada. Intervalo más probable: ${r.tier.rango}.`),
      escalaTiers(r.tier.nivel, r.probabilidades));
  } else if (clave === 'ecotox') {
    art.append(h('p', { class: 'pt-valor' }, `EC50 ≈ ${n(r.mgL, r.mgL < 0.1 ? 4 : r.mgL < 10 ? 2 : 0)} mg/L`),
      h('p', {}, `log₁₀ = ${n(r.valor)} · Tier ${r.tier.nivel}: ${r.tier.texto}`), escalaTiers(r.tier.nivel));
    if (r.banda) art.append(h('p', { class: 'pequeno' }, `Banda del 90 % de los errores: ${n(10 ** r.banda[0], 3)} a ${n(10 ** r.banda[1], 1)} mg/L (tiers ${r.tiersBanda[0]} a ${r.tiersBanda[1]}).`));
  } else {
    art.append(h('p', { class: 'pt-valor' }, `${n(r.valor, 1)} % de ADN en cola`),
      h('p', { class: 'pequeno' }, 'No hay tiers definidos para este endpoint.'));
  }
  const peorQueReferencia = clave !== 'd70' && meta.publicacion.mae >= meta.publicacion.comparador.mae;
  art.append(h('div', { class: 'pt-fiab' }, h('p', {}, h('strong', {}, `Fiabilidad ${r.fiabilidad.toLowerCase()}. `), VEREDICTO[r.fiabilidad]),
    peorQueReferencia ? h('p', {}, 'En conjunto, este modelo no supera a predecir siempre la mediana.') : null,
    h('ul', { class: 'pequeno' }, r.motivos.map((t) => h('li', {}, t)))), tablaErrores(clave, r, meta));
  if (clave === 'mtt') {
    const curva = curvaDosis(material, cond, modelo, meta);
    if (curva.length > 2) art.append(h('h4', {}, 'Respuesta predicha según la dosis'), grafico(curva, cond.dosis, r.valor),
      h('p', { class: 'pequeno apagado' }, 'Salida directa del modelo, no un ajuste de Hill: puede tener escalones y subidas.'));
  }
  art.append(h('details', {}, h('summary', {}, 'Qué variables pesan más y límites'),
    barrasImportancia(meta),
    h('p', { class: 'pequeno' }, `${meta.modelo}. Ajustado con ${n(meta.filas_entrenamiento, 0)} observaciones.`),
    h('ul', { class: 'pequeno' }, (meta.limitaciones || []).map((t) => h('li', {}, t)))));
  return art;
}

function seccionValidacion(metricas) {
  const mtt = metricas.endpoints.mtt, ext = mtt.externa, rep = metricas.reproduccion;
  const filas = [['Mediana', 'mediana'], ['Extra Trees con identidad', 'identidad'], ['Extra Trees con fórmula', 'formula']]
    .map(([t, k]) => filaMetrica(t, n(rep.bryan[k]), n(rep.reconstruido[k])));
  filas.push(filaMetrica('Ensemble de esta página', '—', n(ext.mae_por_articulo)));
  const cit = ext.citotoxicidad, libre = ext.solo_cc_by;
  return h('section', { class: 'seccion', id: 'validacion' }, h('h2', {}, 'Prueba externa y comparación con los resultados de Bryan'),
    h('p', {}, `Reserva congelada de ${ext.n} dosis, ${ext.curvas} curvas y ${ext.articulos} artículos que no entran en el ajuste. En ella, la bandera de citotoxicidad del ensemble acierta ${cit.tp} de ${cit.positivos} casos tóxicos y ${cit.tn} de ${cit.negativos} no tóxicos. Son pocos artículos: no garantiza ese desempeño en otros.`),
    h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
      h('caption', {}, 'MAE en puntos de viabilidad (por curva y después con el mismo peso por artículo)'),
      h('thead', {}, h('tr', {}, ['Modelo', 'Reportado por Bryan', 'Reconstruido aquí'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, filas))),
    h('p', { class: 'pequeno' }, rep.nota),
    h('p', { class: 'aviso info' }, `Uno de los tres artículos de la reserva es CC BY-NC-ND. No entra en ningún ajuste y sus filas no se redistribuyen; las cifras de la tabla lo incluyen para poder compararlas con las de Bryan. Solo con los ${libre.articulos} artículos CC BY (${libre.n} dosis), el MAE del ensemble es ${n(libre.mae_por_articulo)} frente a ${n(libre.mediana_mae_por_articulo)} de la mediana, y detecta ${libre.citotoxicidad.tp} de ${libre.citotoxicidad.positivos} casos tóxicos.`));
}

function matriz(catalogo, metricas, elegir) {
  const conDatos = catalogo.filter((m) => ORDEN.some((k) => m.endpoints[k]?.soporte));
  return h('section', { class: 'seccion', id: 'matriz' }, h('h2', {}, 'Qué materiales y ensayos son más confiables'),
    h('p', {}, 'Fiabilidad según el error con artículos reservados, comparado con la referencia simple en las mismas filas. La regla se fijó antes de mirar los resultados. Entre paréntesis, los artículos independientes.'),
    h('div', { class: 'tabla-contenedor', tabindex: '0', role: 'region', 'aria-label': 'Matriz de fiabilidad por material y ensayo' },
      h('table', { class: 'tabla pt-matriz' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Material'), ORDEN.map((k) => h('th', { scope: 'col' }, CORTOS[k])))),
        h('tbody', {}, conDatos.map((m) => h('tr', {},
          h('th', { scope: 'row' }, h('button', { type: 'button', class: 'pt-enlace', onclick: () => elegir(m.composicion) }, m.composicion)),
          ORDEN.map((k) => {
            const s = m.endpoints[k];
            return s?.soporte ? h('td', { class: `pt-${slug(s.fiabilidad)}` }, `${s.fiabilidad} (${s.error?.articulos ?? s.articulos})`) : h('td', { class: 'apagado' }, '—');
          })))))),
    h('p', { class: 'pequeno' }, `«Alta» exige diez artículos o más, un error al menos 20 % menor que la referencia y ajuste suficiente. Esa fiabilidad vale para artículos nuevos de un material ya conocido: al reservar el material completo, el R² de viabilidad es ${n(metricas.endpoints.mtt.composicion.r2)}.`));
}

export async function montarPredictor(raiz) {
  try {
    const leer = async (f) => { const res = await fetch(new URL(f, import.meta.url)); if (!res.ok) throw new Error(`${f}: ${res.status}`); return res.json(); };
    const [datos, metricas] = await Promise.all([leer('../datos/predictor/materiales.json'), leer('../datos/predictor/metricas.json')]);
    // «SIN_COMPOSICION» es una etiqueta interna sin predicción: no se ofrece al usuario.
    const catalogo = datos.materiales.filter((m) => m.composicion !== 'SIN_COMPOSICION');
    const modelos = {};
    const cargarModelo = async (k) => (modelos[k] ||= await leer(`../datos/predictor/${k}.json`));

    const entrada = h('input', { id: 'pt-material', list: 'pt-lista', autocomplete: 'off', placeholder: 'ZnO, Ag metálica, TiO2, ZnS…', value: 'ZnO' });
    const lista = h('datalist', { id: 'pt-lista' }, catalogo.map((m) => h('option', { value: m.composicion }, m.nombres?.[0] || '')));
    const fase = h('select', { id: 'pt-fase' });
    const oxid = h('input', { id: 'pt-oxid', type: 'number', step: '0.01' });
    const dosis = h('input', { id: 'pt-dosis', type: 'number', min: '0', step: 'any', value: '10' });
    const linea = h('select', { id: 'pt-linea' });
    const tiempo = h('input', { id: 'pt-tiempo', type: 'number', min: '1', step: 'any', value: '24' });
    const campo = (t, control, ayuda) => h('label', { for: control.id }, t, control, ayuda ? h('span', { class: 'pequeno apagado' }, ayuda) : null);
    const boton = h('button', { type: 'submit', class: 'boton' }, 'Predecir toxicidad');
    const form = h('form', { class: 'pt-form', novalidate: true },
      h('div', { class: 'pt-barra' }, campo('Material (fórmula o nombre)', entrada), lista,
        h('div', { class: 'pt-chips', role: 'group', 'aria-label': 'Ejemplos de materiales' },
          EJEMPLOS.map(([v, t]) => h('button', { type: 'button', class: 'pt-chip', onclick: () => elegir(v) }, t)))),
      campo('Fase o polimorfo', fase, 'Informativa: los modelos no la distinguen.'),
      campo('Estado de oxidación', oxid, 'Lo usan los modelos.'),
      campo('Dosis (mg/L)', dosis, 'Viabilidad y cometa.'),
      campo('Línea celular', linea, 'Viabilidad y cometa.'),
      campo('Tiempo del cometa (h)', tiempo, 'MTT: 24 h fijas. Daphnia: 48 h fijas.'),
      h('div', { class: 'acciones' }, boton));

    const descriptores = h('div', { class: 'pt-descriptores-caja' });
    const estado = h('p', { role: 'status', 'aria-live': 'polite', class: 'pt-estado' });
    const salidas = h('div', { class: 'pt-resultados' });
    let material = null;

    function opcionesLinea() {
      const previas = new Set();
      for (const k of ['mtt', 'genotox']) for (const o of material?.endpoints[k]?.organismos || []) previas.add(o);
      linea.replaceChildren(h('option', { value: '' }, 'Sin especificar'), ...[...previas].sort().map((o) => h('option', { value: o }, o)));
      if (previas.has('a549')) linea.value = 'a549';
    }

    function pintarDescriptores() {
      if (!material) { descriptores.replaceChildren(); return; }
      const f = material.fases.find((x) => x.id === fase.value);
      const item = (nombre, valor, uso, origen) => h('div', { class: 'pt-desc' }, h('dt', {}, nombre), h('dd', { class: 'pt-desc-valor' }, valor),
        h('dd', {}, h('span', { class: `pt-uso ${uso ? 'si' : ''}` }, uso ? 'Usado por el modelo' : 'Informativo'), origen ? ` ${origen}` : ''));
      const d = f?.descriptores || {};
      const filas = [
        item('Estado de oxidación', d.oxidacion?.valor != null ? n(d.oxidacion.valor) : 'sin dato', true, 'Calculado de la fórmula.'),
        item('Clase química', d.clase?.valor || 'sin dato', false),
        item('Gap', d.gap?.valor != null ? `${n(d.gap.valor)} eV` : 'sin dato publicable', false, d.gap?.valor != null ? `${d.gap.origen}.` : ''),
        ...DESCRIPTORES.filter(([k]) => material.vector[k] != null).map(([k, t, dec]) => item(t, n(material.vector[k], dec), true, 'Fórmula y tabla periódica.')),
      ];
      descriptores.replaceChildren(h('h3', {}, `Descriptores de ${material.composicion}`), h('dl', { class: 'pt-descriptores' }, filas));
    }

    function cambiarMaterial() {
      const nuevo = normalizarMaterial(entrada.value, catalogo);
      if (nuevo === material && nuevo) return;
      material = nuevo;
      salidas.replaceChildren();
      fase.replaceChildren(...(material ? material.fases.map((x) => h('option', { value: x.id }, x.nombre)) : [h('option', { value: '' }, '—')]));
      if (material && material.fases.length > 1) fase.selectedIndex = 1;
      oxid.value = material?.vector.oxidacion ?? '';
      opcionesLinea();
      pintarDescriptores();
      estado.textContent = material ? '' : 'Material no reconocido. El predictor no extrapola a composiciones que no están en el catálogo.';
    }

    async function calcular() {
      cambiarMaterial();
      if (!material) return;
      boton.disabled = true;
      estado.textContent = 'Calculando en tu navegador…';
      try {
        const tarjetas = [], sinDatos = [];
        for (const k of ORDEN) {
          if (!material.endpoints[k]?.soporte) { sinDatos.push(k); continue; }
          const modelo = await cargarModelo(k);
          const cond = {
            dosis: Number(dosis.value) || null,
            tiempo: k === 'genotox' ? Number(tiempo.value) || null : null,
            linea: linea.value, oxidacion: oxid.value === '' ? null : Number(oxid.value),
          };
          const r = evaluarEndpoint(k, material, cond, modelo, metricas.endpoints[k]);
          tarjetas.push(tarjeta(k, r, metricas.endpoints[k], material, cond, modelo));
        }
        salidas.replaceChildren(...tarjetas);
        const avisos = [...(material.advertencias || [])];
        if (material.composicion === 'Au') avisos.push('Au: el modelo por fórmula puede tratarlo como otro metal (Ag o Cu). Interpreta con mucha cautela.');
        avisos.forEach((a) => salidas.prepend(h('p', { class: 'aviso pt-ancho' }, a)));
        if (sinDatos.length) {
          salidas.append(h('p', { class: 'aviso info pt-ancho' }, tarjetas.length
            ? `Sin datos comparables de ${material.composicion} para: ${sinDatos.map((k) => CORTOS[k]).join(', ')}. En esos ensayos no se predice.`
            : `No hay datos de entrenamiento de ${material.composicion} en ningún ensayo. El predictor se abstiene en lugar de inventar un valor.`));
        }
        estado.textContent = tarjetas.length ? `${tarjetas.length} ensayos calculados para ${material.composicion}.` : `Sin predicción para ${material.composicion}.`;
      } catch (e) {
        console.error(e);
        estado.textContent = `No se pudo calcular: ${e.message}`;
      } finally {
        boton.disabled = false;
      }
    }

    function elegir(v) { entrada.value = v; material = null; cambiarMaterial(); calcular(); }

    entrada.addEventListener('change', () => { cambiarMaterial(); });
    fase.addEventListener('change', pintarDescriptores);
    form.addEventListener('submit', (ev) => { ev.preventDefault(); calcular(); });

    raiz.replaceChildren(form, descriptores, estado, salidas, matriz(catalogo, metricas, (v) => { elegir(v); form.scrollIntoView({ block: 'start' }); }), seccionValidacion(metricas));
    cambiarMaterial();
    await calcular();
  } catch (e) {
    console.error(e);
    raiz.replaceChildren(h('p', { class: 'error-carga', role: 'alert' }, `No se pudo cargar el predictor: ${e.message}`));
  }
}
