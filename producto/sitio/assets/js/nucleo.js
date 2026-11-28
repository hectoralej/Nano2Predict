/* Nano2Predict · núcleo del sitio (S1)
   Uso en cada página: <script type="module" src="assets/js/nucleo.js"></script>
   Exporta: cargarJSON, formatoNumero, crearFigura, rellenarCifras, abrirLightbox.
   También expone window.N2P con las mismas funciones (para scripts no modulares). */

const BASE = new URL('../../', import.meta.url);           // .../sitio/
const RUTA_CIFRAS = new URL('datos/cifras.json', BASE);

export const PAGINAS = [
  { href: 'index.html', texto: 'Inicio' },
  { href: 'base.html', texto: 'Bases de datos' },
  { href: 'clasificador.html', texto: 'Clasificador' },
  { href: 'segmentacion.html', texto: 'Segmentación' },
  { href: 'ficha.html', texto: 'Ficha de muestra' },
  { href: 'mlip.html', texto: 'Física MLIP' },
  { href: 'toxicidad.html', texto: 'Toxicidad' },
  { href: 'predictor.html', texto: 'Predictor' },
  { href: 'lecciones.html', texto: 'Lecciones' },
  { href: 'metodos.html', texto: 'Métodos' },
  { href: 'creditos.html', texto: 'Créditos' },
  { href: 'extras.html', texto: 'Extras' },
];
const EN_MAS = ['metodos.html', 'creditos.html', 'extras.html'];        // van en el menú «Más»

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- JSON con caché ---------- */
const _cache = new Map();
export function cargarJSON(ruta) {
  const url = new URL(ruta, ruta.startsWith('http') || ruta.startsWith('/') ? location.href : document.baseURI).href;
  if (!_cache.has(url)) {
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar ${ruta} (${r.status})`);
      return r.json();
    });
    p.catch(() => _cache.delete(url));                  // permite reintentar
    _cache.set(url, p);
  }
  return _cache.get(url);
}

/* ---------- Formato es-CR ---------- */
export function formatoNumero(n, decimales) {
  if (typeof n !== 'number' || !isFinite(n)) return '—';
  const opc = decimales == null ? { maximumFractionDigits: 3 } : { minimumFractionDigits: decimales, maximumFractionDigits: decimales };
  // Contrato: punto de miles (también en 4 cifras: 2.396) y coma decimal.
  return new Intl.NumberFormat('de-DE', { useGrouping: true, ...opc }).format(n);
}

/* ---------- Nav y pie ---------- */
function paginaActual() {
  const f = location.pathname.split('/').pop() || 'index.html';
  return f === '' ? 'index.html' : f;
}

function insertarNav() {
  if (document.querySelector('.nav-sitio')) return;
  const actual = paginaActual();
  const enlace = (p) => `<li><a href="${p.href}"${p.href === actual ? ' aria-current="page"' : ''}>${esc(p.texto)}</a></li>`;
  const principales = PAGINAS.filter((p) => p.href !== 'index.html' && !EN_MAS.includes(p.href));
  const mas = PAGINAS.filter((p) => EN_MAS.includes(p.href));
  const masActivo = mas.some((p) => p.href === actual);
  const nav = document.createElement('header');
  nav.className = 'nav-sitio';
  nav.innerHTML = `
    <div class="nav-interior">
      <a class="marca" href="index.html"${actual === 'index.html' ? ' aria-current="page"' : ''} aria-label="Nano2Predict, inicio">Nano<span>2</span>Predict</a>
      <button class="nav-boton" type="button" aria-expanded="false" aria-controls="nav-lista">Menú</button>
      <nav aria-label="Principal" style="display:contents">
        <ul class="nav-lista" id="nav-lista">
          ${principales.map(enlace).join('')}
          <li><details class="nav-mas"${masActivo ? ' open' : ''}><summary>Más</summary><ul>${mas.map(enlace).join('')}</ul></details></li>
        </ul>
      </nav>
    </div>`;
  const saltar = document.createElement('a');
  saltar.className = 'saltar'; saltar.href = '#contenido'; saltar.textContent = 'Saltar al contenido';
  document.body.prepend(nav);
  document.body.prepend(saltar);
  const boton = nav.querySelector('.nav-boton');
  boton.addEventListener('click', () => {
    const abierto = nav.classList.toggle('abierto');
    boton.setAttribute('aria-expanded', String(abierto));
    boton.textContent = abierto ? 'Cerrar' : 'Menú';
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const habiaMenu = nav.classList.contains('abierto'), dentro = nav.contains(document.activeElement);
      nav.classList.remove('abierto'); boton.setAttribute('aria-expanded', 'false'); boton.textContent = 'Menú';
      const d = nav.querySelector('details[open]');
      if (d && !masActivo) { const foco = d.contains(document.activeElement); d.removeAttribute('open'); if (foco) d.querySelector('summary').focus(); }
      else if (habiaMenu && dentro) boton.focus();   // el foco no se pierde al ocultarse la lista
    }
  });
  const main = document.querySelector('main');
  if (main && !main.id) main.id = 'contenido';
}

function insertarPie() {
  if (document.querySelector('.pie-sitio')) return;
  const pie = document.createElement('footer');
  pie.className = 'pie-sitio';
  pie.innerHTML = `
    <div class="pie-interior">
      <div>
        <p><strong>Nano2Predict</strong>. Proyecto de quimioinformática, Universidad Nacional, Costa Rica.</p>
        <p>Cómputo: Kabré, CeNAT. Investigador principal: Prof. William Zamora.</p>
        <p class="pie-nota">La base de toxicidad es una copia de trabajo. Ninguna cifra del sitio proviene de una muestra seguida de extremo a extremo.</p>
      </div>
      <ul>${PAGINAS.map((p) => `<li><a href="${p.href}">${esc(p.texto)}</a></li>`).join('')}</ul>
    </div>`;
  document.body.append(pie);
}

/* ---------- Cifras ---------- */
export async function rellenarCifras(raiz = document) {
  const nodos = raiz.querySelectorAll('[data-cifra]:not([data-listo])');
  if (!nodos.length) return;
  let datos = {};
  try { datos = await cargarJSON(RUTA_CIFRAS.href); }
  catch (e) { console.warn('[nucleo] cifras.json no disponible:', e.message); }
  nodos.forEach((el) => {
    el.dataset.listo = '1';
    const clave = el.dataset.cifra;
    const d = datos[clave];
    if (!d || d.valor == null) {
      console.warn(`[nucleo] falta la cifra «${clave}» en cifras.json`);
      el.textContent = '—'; el.classList.add('sin-dato');
      el.title = 'Cifra no disponible'; return;
    }
    el.textContent = d.valor + (el.hasAttribute('data-con-unidad') && d.unidad ? ` ${d.unidad}` : '');
    const partes = [d.unidad, d.contexto].filter(Boolean).join(': ');
    const ctx = partes + (d.fuente ? ` (fuente: ${d.fuente})` : '');
    el.title = ctx;                                   // respaldo sin CSS
    el.dataset.contexto = ctx;                        // tooltip de CSS
    el.tabIndex = 0;
    el.setAttribute('role', 'note');
    el.setAttribute('aria-label', `${d.valor}. ${ctx}`);
    el.classList.remove('sin-dato');
  });
  document.dispatchEvent(new CustomEvent('cifras:listas'));
}

/* ---------- Lightbox ---------- */
let _dialogo;
export function abrirLightbox(img) {
  if (!_dialogo) {
    _dialogo = document.createElement('dialog');
    _dialogo.className = 'lightbox';
    _dialogo.setAttribute('aria-label', 'Figura ampliada');
    _dialogo.innerHTML = '<div class="lightbox-cuerpo"><button type="button" aria-label="Cerrar figura">&times;</button><img alt=""><p></p></div>';
    document.body.append(_dialogo);
    _dialogo.addEventListener('click', (e) => { if (e.target === _dialogo || e.target.closest('button')) _dialogo.close(); });
    _dialogo.addEventListener('close', () => { _dialogo._origen && _dialogo._origen.focus(); });
  }
  const fig = img.closest('figure');
  const cap = fig && fig.querySelector('figcaption');
  const g = _dialogo.querySelector('img');
  g.src = img.currentSrc || img.src; g.alt = img.alt;
  _dialogo.querySelector('p').textContent = cap ? cap.textContent.trim() : img.alt;
  _dialogo._origen = img;
  if (typeof _dialogo.showModal === 'function') _dialogo.showModal(); else _dialogo.setAttribute('open', '');
  _dialogo.querySelector('button').focus();
}

function activarLightbox(raiz = document) {
  raiz.querySelectorAll('.figura img:not([data-lb])').forEach((img) => {
    img.dataset.lb = '1'; img.tabIndex = 0; img.setAttribute('role', 'button');
    img.setAttribute('aria-label', `Ampliar figura: ${img.alt}`);
  });
}
document.addEventListener('click', (e) => { const i = e.target.closest('.figura img[data-lb]'); if (i) abrirLightbox(i); });
/* Tooltips de cifras: Esc los cierra sin mover el foco; vuelven al re-enfocar o re-pasar el cursor (WCAG 1.4.13) */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('[data-cifra][data-contexto]:hover, [data-cifra][data-contexto]:focus').forEach((c) => c.setAttribute('data-oculto', ''));
});
['blur', 'mouseout'].forEach((t) => document.addEventListener(t, (e) => { if (e.target.matches && e.target.matches('[data-cifra][data-oculto]')) e.target.removeAttribute('data-oculto'); }, true));
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.figura img[data-lb]')) { e.preventDefault(); abrirLightbox(e.target); }
});

/* ---------- Figura ---------- */
export function crearFigura({ src, alt, pie = '', credito = '', clase = '' } = {}) {
  const fig = document.createElement('figure');
  fig.className = ('figura ' + clase).trim();
  const img = document.createElement('img');
  img.src = src; img.alt = alt || ''; img.loading = 'lazy'; img.decoding = 'async';
  fig.append(img);
  if (pie || credito) {
    const c = document.createElement('figcaption');
    if (pie) c.append(document.createTextNode(pie));
    if (credito) { const s = document.createElement('span'); s.className = 'credito'; s.textContent = credito; c.append(s); }
    fig.append(c);
  }
  activarLightbox(fig);
  return fig;
}

/* ---------- Inicio ---------- */
/* Ancla de la URL: nav, pie y componentes se insertan después del salto nativo del navegador; se repite cuando el
   contenido asíncrono ya está (cifras y evento load), con foco en el destino. */
let _anclaHecha = 0;
function irAAncla(final) {
  if (!location.hash || location.hash.length < 2) return;
  let el = null;
  try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return; }
  if (!el) return;
  el.scrollIntoView({ block: 'start', behavior: 'auto' });   // sin animación: respeta prefers-reduced-motion
  if (final || !_anclaHecha) {
    if (!el.matches('a[href], button, input, select, textarea, summary, [tabindex]')) el.setAttribute('tabindex', '-1');
    if (document.activeElement === document.body || document.activeElement === el) el.focus({ preventScroll: true });
  }
  _anclaHecha++;
}
export function iniciar() {
  insertarNav(); insertarPie(); activarLightbox();
  rellenarCifras().finally(() => irAAncla(false));
  irAAncla(false);
  addEventListener('load', () => setTimeout(() => irAAncla(true), 400), { once: true });
  // contenido inyectado después por otros scripts (figuras y cifras nuevas)
  let t;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { activarLightbox(); rellenarCifras(); }, 60); })
    .observe(document.querySelector('main') || document.body, { childList: true, subtree: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();

window.N2P = { cargarJSON, formatoNumero, crearFigura, rellenarCifras, abrirLightbox, activarLightbox };
