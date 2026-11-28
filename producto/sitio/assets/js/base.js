/* Nano2Predict · página Base de datos (H3)
   Renderiza desde datos/base.json: embudos (barras HTML/CSS), tabla por dominio y tabla de licencias. */
import { cargarJSON } from './nucleo.js';

const RUTA = 'datos/base.json';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Miles con punto, como en el contrato del sitio (28.607; 2.396). */
const fmt = (n) => String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const sumar = (xs, k) => xs.reduce((s, x) => s + x[k], 0);

function aError(zona, texto) {
  const d = document.createElement('div');
  d.className = 'error-carga';
  d.setAttribute('role', 'alert');
  d.textContent = texto;
  zona.replaceWith(d);
}

/* Embudo: lista ordenada; ancho de barra = |n| / máximo del embudo (escala lineal). */
function pintarEmbudo(zona, etapas, etiqueta) {
  const max = Math.max(...etapas.map((e) => Math.abs(e.n)));
  const ol = document.createElement('ol');
  ol.className = 'embudo';
  ol.setAttribute('aria-label', etiqueta);
  ol.innerHTML = etapas.map((e) => {
    const neg = e.n < 0;
    const ancho = (Math.abs(e.n) / max * 100).toFixed(2);
    return `<li${neg ? ' class="excl"' : ''}>`
      + `<span class="etapa">${esc(e.etapa)}</span>`
      + `<span class="pista" aria-hidden="true"><span class="barra" style="--ancho:${ancho}%"></span></span>`
      + `<span class="valor">${neg ? '−' : ''}${fmt(e.n)}</span>`
      + (e.nota ? `<span class="nota">${esc(e.nota)}</span>` : '')
      + '</li>';
  }).join('');
  zona.replaceWith(ol);
}

function tablaDominios(zona, dominios) {
  const wrap = document.createElement('div');
  wrap.className = 'tabla-contenedor';
  const t = document.createElement('table');
  t.className = 'tabla';
  const filas = dominios.map((d) => `<tr><th scope="row">${esc(d.nombre.replace(/_/g, ' '))}</th>`
    + `<td class="num">${fmt(d.filas)}</td><td class="num">${fmt(d.elegibles)}</td></tr>`).join('');
  t.innerHTML = '<caption>Filas y filas elegibles por dominio (hojas del libro de toxicidad)</caption>'
    + '<thead><tr><th scope="col">Dominio</th><th scope="col" class="num">Filas</th><th scope="col" class="num">Elegibles</th></tr></thead>'
    + `<tbody>${filas}<tr><th scope="row">Total</th><td class="num">${fmt(sumar(dominios, 'filas'))}</td>`
    + `<td class="num">${fmt(sumar(dominios, 'elegibles'))}</td></tr></tbody>`;
  wrap.append(t);
  zona.replaceWith(wrap);
}

function tablaLicencias(zona, licencias) {
  const wrap = document.createElement('div');
  wrap.className = 'tabla-contenedor';
  const t = document.createElement('table');
  t.className = 'tabla';
  const esNC = (l) => /NC/i.test(l);
  const esDoble = (l) => /\(dataset\)/i.test(l);
  const uso = (l) => (esDoble(l) ? 'Licencia doble: artículo con cláusula NC y depósito CC BY 4.0'
    : esNC(l) ? 'Con cláusula NC: fuera de la regla CC0/CC BY' : 'Permitida: CC0 o CC BY');
  const filas = licencias.map((l) => `<tr><th scope="row">${esc(l.licencia)}</th>`
    + `<td class="num">${fmt(l.filas)}</td>`
    + `<td>${uso(l.licencia)}</td></tr>`).join('');
  t.innerHTML = '<caption>Filas por licencia, con la lectura según la regla del proyecto</caption>'
    + '<thead><tr><th scope="col">Licencia</th><th scope="col" class="num">Filas</th><th scope="col">Uso</th></tr></thead>'
    + `<tbody>${filas}<tr><th scope="row">Total</th><td class="num">${fmt(sumar(licencias, 'filas'))}</td><td></td></tr></tbody>`;
  wrap.append(t);
  zona.replaceWith(wrap);
}

function tablaFuentes(zona, fuentes, nota) {
  const wrap = document.createElement('div');
  wrap.className = 'tabla-contenedor';
  const t = document.createElement('table');
  t.className = 'tabla';
  const fila = (f) => `<tr><th scope="row">${esc(f.origen)} (${fmt(f.n)})</th><td>${esc(f.licencia)}</td>`
    + `<td class="num">${fmt(f.ecotox)}</td><td class="num">${fmt(f.viabilidad)}</td>`
    + `<td class="num">${fmt(f.genotox)}</td><td class="num">${fmt(f.otros)}</td></tr>`;
  const tot = (k) => fmt(sumar(fuentes, k));
  t.innerHTML = `<caption>Fuentes de toxicidad por origen, con las filas ingresadas por dominio${nota ? '. ' + esc(nota) : ''}</caption>`
    + '<thead><tr><th scope="col">Origen (registros)</th><th scope="col">Licencia registrada</th>'
    + '<th scope="col" class="num">Ecotox</th><th scope="col" class="num">Viabilidad</th>'
    + '<th scope="col" class="num">Genotoxicidad</th><th scope="col" class="num">Otros</th></tr></thead>'
    + `<tbody>${fuentes.map(fila).join('')}<tr><th scope="row">Total (${fmt(sumar(fuentes, 'n'))})</th><td></td>`
    + `<td class="num">${tot('ecotox')}</td><td class="num">${tot('viabilidad')}</td>`
    + `<td class="num">${tot('genotox')}</td><td class="num">${tot('otros')}</td></tr></tbody>`;
  wrap.append(t);
  zona.replaceWith(wrap);
}

async function iniciar() {
  const zonas = {
    fuentes: document.querySelector('#zona-tabla-fuentes'),
    articulos: document.querySelector('#zona-embudo-articulos'),
    figuras: document.querySelector('#zona-embudo-figuras'),
    dominios: document.querySelector('#zona-tabla-dominios'),
    licencias: document.querySelector('#zona-tabla-licencias'),
  };
  let datos;
  try {
    datos = await cargarJSON(RUTA);
  } catch (e) {
    console.warn('[base] base.json no disponible:', e.message);
    Object.values(zonas).forEach((z) => z && aError(z, 'No se pudo cargar datos/base.json. Revisa que el servidor esté activo y recarga la página.'));
    return;
  }
  const pintar = [
    () => zonas.articulos && pintarEmbudo(zonas.articulos, datos.embudo_corpus, 'Embudo de curación de artículos'),
    () => zonas.figuras && pintarEmbudo(zonas.figuras, datos.embudo_figuras, 'Embudo de curación de figuras'),
    () => zonas.dominios && tablaDominios(zonas.dominios, datos.dominios),
    () => zonas.fuentes && tablaFuentes(zonas.fuentes, datos.fuentes_tox, datos.fuentes_tox_nota),
    () => zonas.licencias && tablaLicencias(zonas.licencias, datos.licencias),
  ];
  pintar.forEach((f) => {
    try { f(); } catch (e) { console.warn('[base] render:', e.message); }
  });
}

iniciar();
