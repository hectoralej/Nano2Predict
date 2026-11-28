/* Forest plot de contrastes Δ con IC 95 % · Nano2Predict (S4)
   Uso: import { montarForest } from './componentes/forest.js';
        await montarForest(document.getElementById('forest'), { datos: 'datos/tox_forest.json' });
   Un panel por unidad (ejes independientes). Sin librerías. */
import { cargarJSON, formatoNumero } from '../assets/js/nucleo.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MENOS = '−';

function cargarCSS() {
  const href = new URL('./forest.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === href)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
  }
}

const decimalesUnidad = (u) => (/nats|log10/.test(u) ? 3 : 2);
const num = (v, d) => (v == null ? '—' : (v > 0 ? '+' : '') + formatoNumero(v, d).replace('-', MENOS));

/* Clasificación: favorable / desfavorable / incierto (IC incluye 0 o sin IC) */
function clasificar(f) {
  if (f.ic_inf == null || f.ic_sup == null) return 'sin-ic';
  const menorMejor = f.favorece !== 'mayor es mejor';
  if (f.ic_sup < 0) return menorMejor ? 'favorable' : 'desfavorable';
  if (f.ic_inf > 0) return menorMejor ? 'desfavorable' : 'favorable';
  return 'incierto';
}
const TXT = {
  favorable: 'IC 95 % excluye 0 · favorece al candidato',
  desfavorable: 'IC 95 % excluye 0 · desfavorece al candidato',
  incierto: 'IC 95 % incluye 0 · sin diferencia detectable',
  'sin-ic': 'sin IC disponible · solo el punto',
};

function pasoNice(rango, objetivo = 5) {
  const crudo = rango / objetivo, p = Math.pow(10, Math.floor(Math.log10(crudo))), m = crudo / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}
function envolver(texto, max) {
  const out = []; let l = '';
  for (const w of texto.split(' ')) {
    if ((l + ' ' + w).trim().length > max && l) { out.push(l); l = w; } else l = (l + ' ' + w).trim();
  }
  if (l) out.push(l);
  return out;
}
function el(nombre, attrs = {}, texto) {
  const e = document.createElementNS(NS, nombre);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (texto != null) e.textContent = texto;
  return e;
}

export async function montarForest(contenedor, { datos = 'datos/tox_forest.json' } = {}) {
  cargarCSS();
  contenedor.classList.add('forest');
  if (!contenedor.hasAttribute('data-modulo')) contenedor.setAttribute('data-modulo', 'tox');
  let json;
  try { json = await cargarJSON(datos); } catch (e) {
    contenedor.innerHTML = `<p class="forest-error">No se pudieron cargar los contrastes (${esc(e.message)}).</p>`; return;
  }
  const filas = json.filas;
  const tareas = [...new Set(filas.map((f) => f.tarea))];
  const estado = { tarea: 'todas', tabla: false, fijada: null };
  const uid = 'fo' + Math.random().toString(36).slice(2, 7);

  contenedor.innerHTML = `
    <div class="forest-barra">
      <div class="forest-filtros" role="group" aria-label="Filtrar por tarea"></div>
      <button type="button" class="forest-btn-tabla" aria-pressed="false">Ver como tabla</button>
    </div>
    <p class="forest-nota">${esc(json.nota || '')}</p>
    <ul class="forest-leyenda" aria-label="Leyenda">
      <li><svg width="18" height="14" aria-hidden="true"><circle cx="9" cy="7" r="5" class="m-favorable"/></svg>${TXT.favorable}</li>
      <li><svg width="18" height="14" aria-hidden="true"><path d="M9 1 L15 7 L9 13 L3 7Z" class="m-desfavorable"/></svg>${TXT.desfavorable}</li>
      <li><svg width="18" height="14" aria-hidden="true"><circle cx="9" cy="7" r="4.2" class="m-incierto"/></svg>${TXT.incierto}</li>
      <li><svg width="18" height="14" aria-hidden="true"><rect x="4" y="2" width="10" height="10" class="m-sin-ic"/></svg>${TXT['sin-ic']}</li>
    </ul>
    <div class="forest-paneles"></div>
    <div class="forest-tabla" hidden></div>
    <div class="forest-tip" role="tooltip" id="${uid}-tip" hidden></div>
    <p class="forest-estado solo-lectores" aria-live="polite"></p>`;
  const $ = (s) => contenedor.querySelector(s);
  const filtros = $('.forest-filtros'), paneles = $('.forest-paneles'), tabla = $('.forest-tabla'), tip = $('.forest-tip'), btnTabla = $('.forest-btn-tabla');

  for (const t of ['todas', ...tareas]) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'forest-chip'; b.dataset.tarea = t; b.textContent = t === 'todas' ? 'Todas las tareas' : t;
    b.setAttribute('aria-pressed', String(t === estado.tarea));
    b.addEventListener('click', () => { estado.tarea = t; actualizarChips(); dibujar(); });
    filtros.appendChild(b);
  }
  function actualizarChips() { filtros.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tarea === estado.tarea))); }
  btnTabla.addEventListener('click', () => {
    estado.tabla = !estado.tabla;
    btnTabla.setAttribute('aria-pressed', String(estado.tabla));
    btnTabla.textContent = estado.tabla ? 'Ver como gráfico' : 'Ver como tabla';
    dibujar();
  });

  const descripcion = (f) => {
    const d = decimalesUnidad(f.unidad), c = clasificar(f);
    const ic = f.ic_inf == null ? 'sin IC' : `IC 95 % de ${num(f.ic_inf, d)} a ${num(f.ic_sup, d)}`;
    return `${f.contraste}. Δ ${num(f.delta, d)} ${f.unidad}, ${ic}. ${TXT[c]}. n: ${f.n}. Partición: ${f.particion}. Comparador: ${f.comparador}. Decisión: ${f.decision}.`;
  };

  function mostrarTip(f, ancla) {
    const d = decimalesUnidad(f.unidad);
    tip.innerHTML = `<strong>${esc(f.contraste)}</strong>
      <p class="forest-tip-num">Δ ${esc(num(f.delta, d))} ${f.ic_inf == null ? '' : `[${esc(num(f.ic_inf, d))}; ${esc(num(f.ic_sup, d))}]`} · ${esc(f.unidad)}</p>
      <dl><dt>n</dt><dd>${esc(f.n)}</dd><dt>Partición</dt><dd>${esc(f.particion)}</dd><dt>Comparador</dt><dd>${esc(f.comparador)}</dd>
      <dt>Lectura</dt><dd>${esc(TXT[clasificar(f)])}</dd><dt>Decisión</dt><dd>${esc(f.decision)}</dd><dt>Fuente</dt><dd>${esc(f.fuente)}</dd></dl>`;
    tip.hidden = false;
    const cr = contenedor.getBoundingClientRect(), ar = ancla.getBoundingClientRect();
    const w = Math.min(tip.offsetWidth, cr.width - 8);
    let x = ar.left - cr.left + ar.width / 2 - w / 2;
    x = Math.max(4, Math.min(x, cr.width - w - 4));
    let y = ar.bottom - cr.top + 6;
    if (y + tip.offsetHeight > contenedor.offsetHeight) y = Math.max(4, ar.top - cr.top - tip.offsetHeight - 6);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  const ocultarTip = () => { if (!estado.fijada) tip.hidden = true; };

  function panel(unidad, lista, W) {
    const d = decimalesUnidad(unidad), estrecho = W < 600;
    const sec = document.createElement('section'); sec.className = 'forest-panel';
    const h = document.createElement('h3'); h.className = 'forest-titulo'; h.id = `${uid}-${unidad.replace(/\W+/g, '')}`;
    h.innerHTML = `Unidad: ${esc(unidad)}`; sec.appendChild(h);
    sec.setAttribute('aria-labelledby', h.id);

    const margenD = 14, colEtiq = estrecho ? 0 : Math.min(250, Math.round(W * 0.33)), colVal = estrecho ? 0 : 128;
    const L = margenD + colEtiq, R = W - margenD - colVal;
    const vals = lista.flatMap((f) => [f.delta, f.ic_inf, f.ic_sup, 0].filter((v) => v != null));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.06 || 0.1; lo -= pad; hi += pad;
    const paso = pasoNice(hi - lo, estrecho ? 4 : 6);
    lo = Math.floor(lo / paso) * paso; hi = Math.ceil(hi / paso) * paso;
    const x = (v) => L + ((v - lo) / (hi - lo)) * (R - L);
    const charPx = 6.6, maxCh = Math.max(14, Math.floor(((estrecho ? W - 2 * margenD : colEtiq - 12)) / charPx));

    const filasGeo = []; let y = 6;
    for (const f of lista) {
      const lin = envolver(f.contraste, maxCh);
      const hLab = lin.length * 16;
      const alto = estrecho ? hLab + 16 + 30 + 10 : Math.max(hLab + 4, 30) + 14;
      filasGeo.push({ f, lin, y, alto }); y += alto;
    }
    const yEje = y + 4, H = yEje + 52;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'forest-svg', role: 'group', 'aria-label': `Contrastes en ${unidad}` });

    // rejilla y eje
    const g0 = el('g', { class: 'f-eje' });
    for (let t = lo; t <= hi + paso / 1000; t += paso) {
      const tv = Math.abs(t) < paso / 1e6 ? 0 : t;
      g0.appendChild(el('line', { x1: x(tv), x2: x(tv), y1: 0, y2: yEje, class: 'f-rejilla' }));
      g0.appendChild(el('text', { x: x(tv), y: yEje + 16, 'text-anchor': 'middle', class: 'f-tick' }, formatoNumero(+tv.toFixed(6), d > 2 && paso < 0.1 ? (paso < 0.01 ? 3 : 2) : paso < 1 ? 1 : 0).replace('-', MENOS)));
    }
    g0.appendChild(el('line', { x1: x(0), x2: x(0), y1: 0, y2: yEje, class: 'f-cero' }));
    g0.appendChild(el('line', { x1: L, x2: R, y1: yEje, y2: yEje, class: 'f-base' }));
    g0.appendChild(el('text', { x: x(0), y: yEje + 32, 'text-anchor': 'middle', class: 'f-cero-txt' }, '0 = sin diferencia'));
    const ladoIzq = lista[0].favorece === 'mayor es mejor' ? 'desfavorece' : 'favorece al candidato';
    const ladoDer = lista[0].favorece === 'mayor es mejor' ? 'favorece al candidato' : 'desfavorece';
    g0.appendChild(el('text', { x: L, y: yEje + 46, 'text-anchor': 'start', class: 'f-lado' }, `← ${ladoIzq}`));
    g0.appendChild(el('text', { x: R, y: yEje + 46, 'text-anchor': 'end', class: 'f-lado' }, `${ladoDer} →`));
    svg.appendChild(g0);

    filasGeo.forEach(({ f, lin, y: y0, alto }, i) => {
      const c = clasificar(f);
      const yb = estrecho ? y0 + lin.length * 16 + 16 + 17 : y0 + alto / 2 - 2;
      const g = el('g', { class: `f-fila c-${c}`, tabindex: '0', role: 'img', 'aria-label': descripcion(f), 'data-id': f.id });
      g.appendChild(el('rect', { x: 0, y: y0, width: W, height: alto, class: 'f-fondo' }));
      const yl = estrecho ? y0 + 13 : y0 + (alto - lin.length * 16) / 2 + 12;
      lin.forEach((s, k) => g.appendChild(el('text', { x: margenD, y: yl + k * 16, class: 'f-etiqueta' }, s)));
      const txtVal = f.ic_inf == null ? `${num(f.delta, d)}` : `${num(f.delta, d)} [${num(f.ic_inf, d)}; ${num(f.ic_sup, d)}]`;
      if (estrecho) g.appendChild(el('text', { x: margenD, y: y0 + lin.length * 16 + 13, class: 'f-valor' }, txtVal));
      else g.appendChild(el('text', { x: W - margenD, y: yb + 4, 'text-anchor': 'end', class: 'f-valor' }, txtVal));
      if (f.ic_inf != null) {
        g.appendChild(el('line', { x1: x(f.ic_inf), x2: x(f.ic_sup), y1: yb, y2: yb, class: 'f-ic' }));
        g.appendChild(el('line', { x1: x(f.ic_inf), x2: x(f.ic_inf), y1: yb - 5, y2: yb + 5, class: 'f-ic' }));
        g.appendChild(el('line', { x1: x(f.ic_sup), x2: x(f.ic_sup), y1: yb - 5, y2: yb + 5, class: 'f-ic' }));
      }
      const cx = x(f.delta);
      let m;
      if (c === 'desfavorable') m = el('path', { d: `M${cx} ${yb - 7} L${cx + 7} ${yb} L${cx} ${yb + 7} L${cx - 7} ${yb}Z`, class: 'f-m m-desfavorable' });
      else if (c === 'favorable') m = el('circle', { cx, cy: yb, r: 6, class: 'f-m m-favorable' });
      else if (c === 'incierto') m = el('circle', { cx, cy: yb, r: 5, class: 'f-m m-incierto' });
      else m = el('rect', { x: cx - 5, y: yb - 5, width: 10, height: 10, class: 'f-m m-sin-ic' });
      g.appendChild(m);
      g.appendChild(el('rect', { x: 0, y: y0, width: W, height: alto, class: 'f-golpe' }));
      g.addEventListener('mouseenter', () => { if (!estado.fijada) mostrarTip(f, g); });
      g.addEventListener('mouseleave', ocultarTip);
      g.addEventListener('focus', () => mostrarTip(f, g));
      g.addEventListener('blur', () => { if (!estado.fijada) ocultarTip(); });
      g.addEventListener('click', () => {
        if (estado.fijada === f.id) { estado.fijada = null; tip.hidden = true; } else { estado.fijada = f.id; mostrarTip(f, g); }
      });
      g.addEventListener('keydown', (ev) => {
        const todas = [...contenedor.querySelectorAll('.f-fila')], k = todas.indexOf(g);
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') { ev.preventDefault(); todas[Math.min(k + 1, todas.length - 1)].focus(); }
        else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') { ev.preventDefault(); todas[Math.max(k - 1, 0)].focus(); }
        else if (ev.key === 'Home') { ev.preventDefault(); todas[0].focus(); }
        else if (ev.key === 'End') { ev.preventDefault(); todas[todas.length - 1].focus(); }
        else if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); g.dispatchEvent(new MouseEvent('click')); }
        else if (ev.key === 'Escape') { estado.fijada = null; tip.hidden = true; }
      });
      svg.appendChild(g);
      void i;
    });
    sec.appendChild(svg);
    return sec;
  }

  function construirTabla(lista) {
    const filasHtml = lista.map((f) => {
      const d = decimalesUnidad(f.unidad);
      return `<tr><th scope="row">${esc(f.contraste)}</th><td>${esc(f.tarea)}</td><td class="num">${esc(num(f.delta, d))}</td>
        <td class="num">${f.ic_inf == null ? '—' : esc(num(f.ic_inf, d)) + '; ' + esc(num(f.ic_sup, d))}</td><td>${esc(f.unidad)}</td><td>${esc(TXT[clasificar(f)])}</td>
        <td>${esc(f.n)}</td><td>${esc(f.particion)}</td><td>${esc(f.comparador)}</td><td>${esc(f.decision)}</td><td>${esc(f.fuente)}</td></tr>`;
    }).join('');
    return `<div class="forest-tabla-scroll" tabindex="0" role="region" aria-label="Tabla de contrastes (desplazable)"><table class="tabla">
      <caption>Contrastes Δ con IC 95 %. Cada unidad es independiente: no se comparan entre filas de distinta unidad.</caption>
      <thead><tr><th scope="col">Contraste</th><th scope="col">Tarea</th><th scope="col">Δ</th><th scope="col">IC 95 %</th><th scope="col">Unidad</th><th scope="col">Lectura</th><th scope="col">n</th><th scope="col">Partición</th><th scope="col">Comparador</th><th scope="col">Decisión</th><th scope="col">Fuente</th></tr></thead>
      <tbody>${filasHtml}</tbody></table></div>`;
  }

  let ultimoW = 0;
  function dibujar() {
    const W = Math.max(300, Math.round(paneles.clientWidth || contenedor.clientWidth || 600));
    ultimoW = W;
    estado.fijada = null; tip.hidden = true;
    const lista = filas.filter((f) => estado.tarea === 'todas' || f.tarea === estado.tarea);
    { const ee = $('.forest-estado'), tt = `${lista.length} contrastes mostrados.`; if (ee.textContent !== tt) ee.textContent = tt; }
    paneles.innerHTML = '';
    if (estado.tabla) {
      paneles.hidden = true; tabla.hidden = false; tabla.innerHTML = construirTabla(lista);
      return;
    }
    paneles.hidden = false; tabla.hidden = true;
    const unidades = [...new Set(lista.map((f) => f.unidad))];
    for (const u of unidades) paneles.appendChild(panel(u, lista.filter((f) => f.unidad === u), W));
  }
  dibujar();
  if ('ResizeObserver' in window) {
    let t;
    new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => { if (!estado.tabla && Math.abs(Math.round(paneles.clientWidth) - ultimoW) > 8) dibujar(); }, 120);
    }).observe(contenedor);
  }
  document.addEventListener('click', (e) => { if (!contenedor.contains(e.target)) { estado.fijada = null; tip.hidden = true; } });
  return { redibujar: dibujar, filas };
}
