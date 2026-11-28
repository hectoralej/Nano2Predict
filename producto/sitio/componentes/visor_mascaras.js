/* Visor de máscaras de segmentación clicable (Nano2Predict).
   Uso:  import { montarVisor } from './visor_mascaras.js';
         await montarVisor(document.querySelector('#visor'), { casos: '../datos/mascaras/casos.json' });
   La ruta de `casos` se resuelve respecto a la página (document.baseURI). Las rutas de los archivos de cada
   caso se resuelven respecto al casos.json. Sin dependencias ni CDN. */

export const CLASES_NFFA = [
  ['Particles', 'Partículas'],
  ['Powder', 'Polvo'],
  ['Fibres', 'Fibras'],
  ['Nanowires', 'Nanohilos'],
  ['Porous_Sponge', 'Esponja porosa'],
  ['Films_Coated_Surface', 'Película o superficie recubierta'],
  ['Biological', 'Biológico'],
];
const AVISO_SAM = 'Máscaras precalculadas con SAM ViT-B (micro-SAM); no son referencia humana final.';
const CLAVE_LS = 'n2p.vm.etiquetas.';
let contador = 0;

/* ---------- utilidades puras (exportadas para pruebas) ---------- */
export function decodificarRLE(pares, ancho, alto) {
  const n = ancho * alto;
  let max = 0;
  for (const p of pares) if (p[0] > max) max = p[0];
  const out = max > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  let pos = 0;
  for (const [v, len] of pares) { if (v) out.fill(v, pos, pos + len); pos += len; }
  if (pos !== n) throw new Error(`RLE inválido: ${pos} píxeles, se esperaban ${n}`);
  return out;
}
export function estadisticas(valores) {
  const v = valores.slice().sort((a, b) => a - b), n = v.length;
  if (!n) return null;
  const media = v.reduce((s, x) => s + x, 0) / n;
  const mediana = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  const sd = n > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - media) ** 2, 0) / (n - 1)) : null;
  return { n, media, mediana, sd, min: v[0], max: v[n - 1] };
}
const diamEq = (a) => 2 * Math.sqrt(a / Math.PI);
function fmt(x, dec = 1) {
  if (x == null || !isFinite(x)) return '—';
  const [e, d] = Math.abs(x).toFixed(dec).split('.');
  const miles = e.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (x < 0 ? '-' : '') + miles + (d ? ',' + d : '');
}
function colorId(id) {
  const h = (id * 137.508) % 360, s = 0.72, l = 0.55;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function lsLeer(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch { return {}; } }
function lsEscribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

function cargarCSS() {
  const href = new URL('./visor_mascaras.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
  }
}
function cargarImagen(src) {
  return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo cargar ' + src)); i.src = src; });
}

/* ---------- componente ---------- */
export async function montarVisor(contenedor, opciones = {}) {
  cargarCSS();
  const urlCasos = new URL(opciones.casos || 'datos/mascaras/casos.json', document.baseURI);
  const uid = 'vm' + (++contador);
  contenedor.classList.add('vm');
  contenedor.textContent = 'Cargando visor…';

  let doc;
  try {
    const r = await fetch(urlCasos);
    if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
    doc = await r.json();
  } catch (e) {
    contenedor.innerHTML = `<p class="vm-aviso" role="alert">No se pudo cargar la lista de casos (${esc(e.message)}).</p>`;
    throw e;
  }
  const casos = Array.isArray(doc) ? doc : doc.casos;
  const avisoSam = (!Array.isArray(doc) && doc.aviso_sam) || AVISO_SAM;

  contenedor.innerHTML = `
    <ul class="vm-avisos" id="${uid}-avisos" aria-label="Avisos sobre los datos"></ul>
    <ul class="vm-casos" id="${uid}-casos" aria-label="Casos disponibles"></ul>
    <div class="vm-cuerpo">
      <div class="vm-escenario">
        <div class="vm-barra" role="group" aria-label="Controles de la superposición">
          <button type="button" class="vm-btn" id="${uid}-ver" aria-pressed="true" aria-label="Mostrar u ocultar las máscaras">Máscaras</button>
          <label for="${uid}-op">Opacidad
            <input type="range" id="${uid}-op" min="0" max="100" value="45" aria-label="Opacidad de la superposición de instancias"></label>
          <button type="button" class="vm-btn" id="${uid}-multi" aria-pressed="false" aria-label="Activar la selección múltiple (equivale a mantener Mayús al hacer clic)">Selección múltiple</button>
        </div>
        <div class="vm-marco" id="${uid}-marco">
          <img id="${uid}-img" alt="" decoding="async">
          <canvas class="vm-lienzo" id="${uid}-lienzo" tabindex="0" role="application" aria-describedby="${uid}-ayuda"></canvas>
        </div>
        <p class="vm-ayuda" id="${uid}-ayuda">Haz clic en una instancia para ver sus medidas; Mayús + clic (o «Selección múltiple») para elegir varias.
          Con el teclado: Tab hasta la imagen, flechas para pasar de una instancia a otra, Mayús + flechas para sumar instancias a la selección, Intro o espacio para quitar o volver a añadir la instancia activa, Esc para limpiar.</p>
        <p class="vm-pie-imagen" id="${uid}-credito"></p>
      </div>
      <aside class="vm-panel" aria-label="Detalle de la selección">
        <p class="vm-estado-vivo" id="${uid}-vivo" role="status" aria-live="polite" aria-atomic="true">Sin selección.</p>
        <section aria-labelledby="${uid}-h-inst">
          <h3 id="${uid}-h-inst">Instancia</h3>
          <label class="vm-campo" for="${uid}-sel">Instancia (lista alternativa al clic)
            <select id="${uid}-sel"></select></label>
          <div id="${uid}-detalle"><p class="vm-vacio">Selecciona una instancia en la imagen.</p></div>
          <label class="vm-campo" for="${uid}-etq">Etiqueta morfológica (esquema NFFA)
            <select id="${uid}-etq" disabled></select></label>
          <div class="vm-acciones">
            <button type="button" class="vm-btn" id="${uid}-etq-todas" aria-label="Aplicar a la selección: la etiqueta se asigna a todas las instancias seleccionadas" hidden>Aplicar a la selección</button>
          </div>
          <p class="vm-nota">Las etiquetas se guardan solo en este navegador (localStorage), por caso.</p>
        </section>
        <section aria-labelledby="${uid}-h-grp">
          <h3 id="${uid}-h-grp">Muestra agrupada</h3>
          <div class="vm-acciones" style="margin-top:0">
            <button type="button" class="vm-btn vm-btn-primario" id="${uid}-agrupar" aria-label="Agrupar como muestra las instancias seleccionadas" disabled>Agrupar como muestra</button>
            <button type="button" class="vm-btn" id="${uid}-todas" aria-label="Seleccionar todas las instancias">Todas</button>
            <button type="button" class="vm-btn" id="${uid}-limpiar" aria-label="Limpiar la selección y el grupo">Limpiar</button>
          </div>
          <label class="vm-campo" style="margin-top:.6rem;display:flex;gap:.4rem;align-items:center" for="${uid}-trunc">
            <input type="checkbox" id="${uid}-trunc" checked> Excluir del resumen las medidas truncadas por el borde</label>
          <div id="${uid}-grupo"><p class="vm-vacio">Selecciona varias instancias (Mayús + clic) y agrúpalas para ver la distribución del diámetro equivalente.</p></div>
        </section>
        <section aria-labelledby="${uid}-h-exp">
          <h3 id="${uid}-h-exp">Exportar</h3>
          <button type="button" class="vm-btn" id="${uid}-csv" aria-label="Exportar CSV de las instancias de este caso con sus medidas y etiquetas">Exportar CSV</button>
        </section>
      </aside>
    </div>`;

  const $ = (s) => contenedor.querySelector('#' + uid + '-' + s);
  const el = {
    avisos: $('avisos'), casos: $('casos'), ver: $('ver'), op: $('op'), multi: $('multi'), marco: $('marco'),
    img: $('img'), lienzo: $('lienzo'), ayuda: $('ayuda'), credito: $('credito'), vivo: $('vivo'), sel: $('sel'),
    detalle: $('detalle'), etq: $('etq'), etqTodas: $('etq-todas'), agrupar: $('agrupar'), todas: $('todas'),
    limpiar: $('limpiar'), trunc: $('trunc'), grupo: $('grupo'), csv: $('csv'),
  };
  const ctx = el.lienzo.getContext('2d');

  el.etq.innerHTML = '<option value="">Sin etiqueta</option>' +
    CLASES_NFFA.map(([c, n]) => `<option value="${c}">${esc(n)} (${c})</option>`).join('');

  /* miniaturas */
  const botonesCaso = casos.map((c, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'vm-caso-btn'; b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', `Abrir caso: ${c.titulo}`);
    const im = document.createElement('img');
    im.src = new URL(c.archivos.original, urlCasos).href; im.alt = ''; im.loading = 'lazy';
    const t = document.createElement('span'); t.textContent = c.titulo;
    b.append(im, t); li.append(b); el.casos.append(li);
    b.addEventListener('click', () => abrirCaso(i));
    return b;
  });

  /* estado */
  let E = null; // caso abierto
  let opacidad = 0.45, verMascaras = true, modoMulti = false;
  let seleccion = new Set(), activa = null, grupo = null;
  const rutas = new Map();
  let reloj = null;

  async function abrirCaso(i) {
    const c = casos[i];
    botonesCaso.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    el.vivo.textContent = 'Cargando caso…';
    try {
      const imgUrl = new URL(c.archivos.original, urlCasos).href;
      const [mapa] = await Promise.all([
        fetch(new URL(c.archivos.mapa_ids, urlCasos)).then((r) => { if (!r.ok) throw new Error('mapa_ids ' + r.status); return r.json(); }),
        cargarImagen(imgUrl),
      ]);
      const w = mapa.ancho_px, h = mapa.alto_px;
      const ids = decodificarRLE(mapa.instancias_rle, w, h);
      const ign = decodificarRLE(mapa.ignorar_rle, w, h);
      E = { caso: c, w, h, ids, ign, stats: calcular(ids, ign, w, h), rutas: new Map(), etiquetas: lsLeer(CLAVE_LS + c.id) };
      E.lista = [...E.stats.keys()].sort((a, b) => a - b);
      E.capaInst = capaInstancias(E);
      E.capaIgn = capaZona(E);
    } catch (e) {
      el.vivo.textContent = 'No se pudo cargar el caso: ' + e.message;
      return;
    }
    seleccion = new Set(); activa = null; grupo = null;
    el.img.src = new URL(c.archivos.original, urlCasos).href;
    el.img.alt = `${c.titulo}. Micrografía ${c.tecnica} (${c.figura}, ${c.credito}) con ${E.lista.length} instancia(s) segmentada(s).`;
    el.marco.style.maxWidth = Math.min(E.w * 3, 1000) + 'px';
    el.lienzo.setAttribute('aria-label', `Máscaras de segmentación de ${c.titulo}: ${E.lista.length} instancia(s). Flechas para pasar de una a otra.`);
    el.sel.innerHTML = '<option value="">— ninguna —</option>' + E.lista.map((id) => `<option value="${id}">ID ${id}</option>`).join('');
    const nm = escalaNm(c);
    el.credito.innerHTML = `${esc(c.credito)}, ${esc(c.figura)}${c.pmcid ? ' · ' + esc(c.pmcid) : ''}. Licencia ${esc(c.licencia)}` +
      (c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener">artículo original</a>` : '') +
      `. Modificación: ${esc((c.adaptacion || 'recorte y superposición de máscara').replace(/[.\s]+$/, ''))}.`;
    renderAvisos(); renderPanel(); renderGrupo(); ajustarLienzo();
    el.vivo.textContent = `Caso «${c.titulo}» cargado: ${E.lista.length} instancia(s), ${E.w}×${E.h} px.`;
  }

  /* ---- cálculo por instancia ---- */
  function calcular(ids, ign, w, h) {
    const m = new Map();
    for (let y = 0, k = 0; y < h; y++) {
      for (let x = 0; x < w; x++, k++) {
        const id = ids[k];
        if (!id) continue;
        let s = m.get(id);
        if (!s) { s = { id, area: 0, x0: x, y0: y, x1: x, y1: y, ign: 0 }; m.set(id, s); }
        s.area++; if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y > s.y1) s.y1 = y;
        if (ign[k]) s.ign++;
      }
    }
    for (const s of m.values()) {
      s.bw = s.x1 - s.x0 + 1; s.bh = s.y1 - s.y0 + 1;
      s.borde = s.x0 === 0 || s.y0 === 0 || s.x1 === w - 1 || s.y1 === h - 1;
      s.d = diamEq(s.area);
    }
    return m;
  }
  function escalaNm(c) {
    const e = c.escala || {};
    return (e.estado === 'confirmada' && e.nm_por_px > 0) ? e.nm_por_px : null;
  }
  function capaInstancias(e) {
    const cv = document.createElement('canvas'); cv.width = e.w; cv.height = e.h;
    const g = cv.getContext('2d'), im = g.createImageData(e.w, e.h), d = im.data;
    const cache = new Map();
    for (let k = 0; k < e.ids.length; k++) {
      const id = e.ids[k]; if (!id) continue;
      let c = cache.get(id); if (!c) { c = colorId(id); cache.set(id, c); }
      d[4 * k] = c[0]; d[4 * k + 1] = c[1]; d[4 * k + 2] = c[2]; d[4 * k + 3] = 255;
    }
    g.putImageData(im, 0, 0); return cv;
  }
  function capaZona(e) {
    const cv = document.createElement('canvas'); cv.width = e.w; cv.height = e.h;
    const g = cv.getContext('2d'), im = g.createImageData(e.w, e.h), d = im.data;
    for (let k = 0; k < e.ign.length; k++) if (e.ign[k]) { d[4 * k + 3] = 255; }
    g.putImageData(im, 0, 0); return cv;
  }

  /* ---- dibujo ---- */
  function patronRayado(dpr) {
    const t = Math.round(10 * dpr), cv = document.createElement('canvas'); cv.width = cv.height = t;
    const g = cv.getContext('2d');
    g.fillStyle = 'rgba(120,120,120,0.40)'; g.fillRect(0, 0, t, t);
    g.strokeStyle = 'rgba(30,30,30,0.80)'; g.lineWidth = 2 * dpr;
    g.beginPath(); g.moveTo(-t, t); g.lineTo(t, -t); g.moveTo(0, t * 2); g.lineTo(t * 2, 0); g.moveTo(-t, t * 2); g.lineTo(t * 2, -t); g.stroke();
    return cv;
  }
  function ajustarLienzo() {
    if (!E) return;
    const dpr = window.devicePixelRatio || 1;
    const r = el.lienzo.getBoundingClientRect();
    el.lienzo.width = Math.max(1, Math.round(r.width * dpr));
    el.lienzo.height = Math.max(1, Math.round(r.height * dpr));
    dibujar();
  }
  function rutaContorno(id) {
    if (E.rutas.has(id)) return E.rutas.get(id);
    const s = E.stats.get(id), p = new Path2D(), { w, h, ids } = E;
    const en = (x, y) => x >= 0 && y >= 0 && x < w && y < h && ids[y * w + x] === id;
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) {
      if (ids[y * w + x] !== id) continue;
      if (!en(x, y - 1)) { p.moveTo(x, y); p.lineTo(x + 1, y); }
      if (!en(x, y + 1)) { p.moveTo(x, y + 1); p.lineTo(x + 1, y + 1); }
      if (!en(x - 1, y)) { p.moveTo(x, y); p.lineTo(x, y + 1); }
      if (!en(x + 1, y)) { p.moveTo(x + 1, y); p.lineTo(x + 1, y + 1); }
    }
    E.rutas.set(id, p); return p;
  }
  function dibujar() {
    if (!E) return;
    const W = el.lienzo.width, H = el.lienzo.height, dpr = window.devicePixelRatio || 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    if (verMascaras) {
      ctx.globalAlpha = opacidad; ctx.drawImage(E.capaInst, 0, 0, W, H); ctx.globalAlpha = 1;
      const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
      const g = tmp.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(E.capaIgn, 0, 0, W, H);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = g.createPattern(patronRayado(dpr), 'repeat'); g.fillRect(0, 0, W, H);
      ctx.drawImage(tmp, 0, 0);
    }
    const sx = W / E.w, sy = H / E.h;
    const trazo = (id, color, grosor, dash) => {
      ctx.save(); ctx.scale(sx, sy);
      ctx.lineWidth = grosor * dpr / sx; ctx.strokeStyle = color; ctx.lineJoin = 'round';
      ctx.setLineDash(dash ? dash.map((d) => d * dpr / sx) : []);
      ctx.stroke(rutaContorno(id)); ctx.restore();
    };
    if (grupo) for (const id of grupo) { trazo(id, '#00e5ff', 2, [5, 3]); }
    for (const id of seleccion) { trazo(id, '#000', 5); trazo(id, id === activa ? '#ffee00' : '#ffffff', 2.5); }
  }

  /* ---- selección ---- */
  function pixelDesdeEvento(ev) {
    const r = el.lienzo.getBoundingClientRect();           // tamaño CSS visible (incluye el escalado CSS)
    const x = Math.floor((ev.clientX - r.left) * E.w / r.width);
    const y = Math.floor((ev.clientY - r.top) * E.h / r.height);
    return [Math.min(E.w - 1, Math.max(0, x)), Math.min(E.h - 1, Math.max(0, y))];
  }
  el.lienzo.addEventListener('click', (ev) => {
    if (!E) return;
    const [x, y] = pixelDesdeEvento(ev), k = y * E.w + x, id = E.ids[k];
    const multi = ev.shiftKey || modoMulti || ev.ctrlKey || ev.metaKey;
    if (!id) {
      if (!multi) { seleccion = new Set(); activa = null; }
      actualizar(E.ign[k] ? `Zona ignorada en el píxel (${x}, ${y}): se excluye de la evaluación y de las medidas.` : `Fondo en el píxel (${x}, ${y}); no hay instancia.`);
      return;
    }
    if (multi) alternar(id); else { seleccion = new Set([id]); activa = id; }
    actualizar();
  });
  el.lienzo.addEventListener('pointermove', (ev) => {
    if (!E) return; const [x, y] = pixelDesdeEvento(ev);
    el.lienzo.classList.toggle('vm-sobre-instancia', !!E.ids[y * E.w + x]);
  });
  el.lienzo.addEventListener('keydown', (ev) => {
    if (!E || !E.lista.length) return;
    const L = E.lista, i = activa == null ? -1 : L.indexOf(activa);
    let nuevo = null;
    switch (ev.key) {
      case 'ArrowRight': case 'ArrowDown': nuevo = L[(i + 1) % L.length]; break;
      case 'ArrowLeft': case 'ArrowUp': nuevo = L[(i <= 0 ? L.length : i) - 1]; break;
      case 'Home': nuevo = L[0]; break;
      case 'End': nuevo = L[L.length - 1]; break;
      case 'Enter': case ' ': if (activa != null) { alternar(activa, true); actualizar(); } ev.preventDefault(); return;
      case 'Escape': seleccion = new Set(); activa = null; grupo = null; actualizar('Selección limpiada.'); return;
      default: return;
    }
    ev.preventDefault();
    if (!ev.shiftKey) seleccion = new Set([nuevo]); else seleccion.add(nuevo);
    activa = nuevo; actualizar();
  });
  function alternar(id, mantener) {
    if (seleccion.has(id) && !(mantener === false)) {
      seleccion.delete(id);
      if (activa === id) activa = [...seleccion].pop() ?? null;
    } else { seleccion.add(id); activa = id; }
  }
  el.sel.addEventListener('change', () => {
    const id = Number(el.sel.value);
    if (!id) { seleccion = new Set(); activa = null; } else { seleccion = new Set([id]); activa = id; }
    actualizar();
  });
  el.ver.addEventListener('click', () => { verMascaras = !verMascaras; el.ver.setAttribute('aria-pressed', String(verMascaras)); dibujar(); });
  el.op.addEventListener('input', () => { opacidad = el.op.value / 100; dibujar(); });
  el.multi.addEventListener('click', () => { modoMulti = !modoMulti; el.multi.setAttribute('aria-pressed', String(modoMulti)); });
  el.todas.addEventListener('click', () => { if (!E) return; seleccion = new Set(E.lista); activa = E.lista[0] ?? null; actualizar(`${E.lista.length} instancia(s) seleccionadas.`); });
  el.limpiar.addEventListener('click', () => { seleccion = new Set(); activa = null; grupo = null; actualizar('Selección y grupo limpiados.'); });
  el.agrupar.addEventListener('click', () => {
    if (!seleccion.size) return;
    grupo = new Set(seleccion); renderGrupo(); dibujar();
    mensaje(`Muestra agrupada: ${grupo.size} instancia(s).`);
  });
  el.trunc.addEventListener('change', renderGrupo);
  el.etq.addEventListener('change', () => { if (activa != null) guardarEtiqueta([activa], el.etq.value); });
  el.etqTodas.addEventListener('click', () => guardarEtiqueta([...seleccion], el.etq.value));
  function guardarEtiqueta(lista, valor) {
    for (const id of lista) { if (valor) E.etiquetas[id] = valor; else delete E.etiquetas[id]; }
    lsEscribir(CLAVE_LS + E.caso.id, E.etiquetas);
    const nombre = (CLASES_NFFA.find((c) => c[0] === valor) || [, 'sin etiqueta'])[1];
    mensaje(`Etiqueta «${nombre}» aplicada a ${lista.length} instancia(s).`);
    renderPanel();
  }

  function mensaje(t) { el.vivo.textContent = t; }
  function actualizar(msg) {
    renderPanel(); renderGrupo(); dibujar();
    if (msg) { mensaje(msg); return; }
    if (activa == null) { mensaje(seleccion.size ? `${seleccion.size} seleccionadas.` : 'Sin selección.'); return; }
    const s = E.stats.get(activa), nm = escalaNm(E.caso);
    let t = `Instancia ${s.id}: área ${fmt(s.area, 0)} px², diámetro equivalente ${fmt(s.d)} px`;
    if (nm) t += ` (${fmt(s.d * nm)} nm)`;
    if (s.borde) t += '; toca el borde, medida truncada';
    if (s.ign) t += '; parte en zona ignorada';
    if (seleccion.size > 1) t += `. ${seleccion.size} instancias seleccionadas`;
    mensaje(t + '.');
  }

  /* ---- paneles ---- */
  function renderAvisos() {
    const c = E.caso, e = c.escala || {}, nm = escalaNm(c), items = [];
    items.push(`<li class="vm-aviso"><strong>Máscaras provisionales.</strong> ${esc(avisoSam)}</li>`);
    items.push(`<li class="vm-aviso"><strong>Estado de revisión:</strong> ${esc(c.estado_revision || 'sin dato')}.</li>`);
    if (!nm) {
      const razon = e.estado === 'por confirmar' ? 'Escala por confirmar' : (e.estado === 'sin escala' || e.nm_por_px == null ? 'Sin escala' : 'Escala no confirmada');
      items.push(`<li class="vm-aviso"><strong>${razon}:</strong> las medidas se muestran solo en píxeles. ${esc(e.nota || '')}</li>`);
    } else {
      items.push(`<li class="vm-aviso"><strong>Escala confirmada:</strong> ${fmt(e.nm_por_px, 3)} nm/px. ${esc(e.nota || '')}</li>`);
    }
    if (c.pixeles_ignorados) items.push(`<li class="vm-aviso"><strong>Zona ignorada</strong> (gris rayado): ${fmt(c.pixeles_ignorados, 0)} px excluidos de las medidas y de la evaluación.</li>`);
    el.avisos.innerHTML = items.join('');
  }
  function renderPanel() {
    if (!E) return;
    el.sel.value = activa == null ? '' : String(activa);
    el.etq.disabled = activa == null;
    el.etqTodas.hidden = seleccion.size < 2;
    el.agrupar.disabled = seleccion.size < 1;
    el.agrupar.textContent = seleccion.size > 1 ? `Agrupar ${seleccion.size} como muestra` : 'Agrupar como muestra';
    if (activa == null) {
      el.detalle.innerHTML = '<p class="vm-vacio">Selecciona una instancia en la imagen.</p>';
      el.etq.value = ''; return;
    }
    const s = E.stats.get(activa), nm = escalaNm(E.caso), n2 = nm ? nm * nm : null;
    const fila = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
    el.detalle.innerHTML = '<dl class="vm-datos">' +
      fila('ID', s.id) +
      fila('Área', `${fmt(s.area, 0)} px²` + (nm ? ` · ${fmt(s.area * n2, 0)} nm²` : '')) +
      fila('Diámetro equivalente', `${fmt(s.d)} px` + (nm ? ` · ${fmt(s.d * nm)} nm` : '') + '<br><small>d = 2·√(A/π)</small>') +
      fila('Caja envolvente', `x ${s.x0}–${s.x1}, y ${s.y0}–${s.y1} (${s.bw}×${s.bh} px)`) +
      fila('Toca el borde', s.borde ? '<span class="vm-marca">Sí: medida truncada</span>' : 'No') +
      fila('En zona ignorada', s.ign ? `<span class="vm-marca">Sí: ${fmt(100 * s.ign / s.area, 0)} % de sus píxeles</span>` : 'No') +
      '</dl>' + (nm ? '' : '<p class="vm-nota">Sin escala confirmada: medidas solo en píxeles.</p>');
    el.etq.value = E.etiquetas[activa] || '';
  }
  function renderGrupo() {
    if (!E) return;
    if (!grupo) { el.grupo.innerHTML = '<p class="vm-vacio">Selecciona varias instancias (Mayús + clic) y agrúpalas para ver la distribución del diámetro equivalente.</p>'; return; }
    const nm = escalaNm(E.caso);
    let miembros = [...grupo].map((id) => E.stats.get(id)).filter(Boolean);
    const total = miembros.length, nTr = miembros.filter((s) => s.borde).length;
    let excl = el.trunc.checked && nTr > 0;
    if (excl && nTr === total) excl = false;
    if (excl) miembros = miembros.filter((s) => !s.borde);
    const dpx = miembros.map((s) => s.d), st = estadisticas(dpx);
    const sn = nm ? estadisticas(dpx.map((d) => d * nm)) : null;
    const f = (o, k) => fmt(o?.[k]);
    const filas = (o, u) => `<tr><td>${u}</td><td>${o.n}</td><td>${fmt(o.media)}</td><td>${fmt(o.mediana)}</td><td>${o.sd == null ? '—' : fmt(o.sd)}</td><td>${fmt(o.min)}–${fmt(o.max)}</td></tr>`;
    el.grupo.innerHTML = `
      <table class="vm-tabla"><caption>Diámetro equivalente de la muestra (${total} instancia(s) agrupadas)</caption>
        <thead><tr><th scope="col">Unidad</th><th scope="col">n</th><th scope="col">Media</th><th scope="col">Mediana</th><th scope="col">Desv. est.</th><th scope="col">Mín–máx</th></tr></thead>
        <tbody>${filas(st, 'px')}${sn ? filas(sn, 'nm') : ''}</tbody></table>
      <p class="vm-nota">${excl ? `Se excluyeron ${nTr} instancia(s) que tocan el borde (medida truncada). ` : (nTr ? `Incluye ${nTr} instancia(s) con medida truncada por el borde. ` : '')}${nm ? '' : 'Sin escala confirmada: solo píxeles. '}Desviación estándar muestral (n−1).</p>
      ${histograma(sn ? sn : st, sn ? 'nm' : 'px')}`;
  }
  function histograma(st, unidad) {
    const vals = (unidad === 'nm' ? [...grupoValores('nm')] : [...grupoValores('px')]);
    if (!vals.length) return '';
    const n = vals.length, lo = Math.min(...vals), hi = Math.max(...vals);
    const nb = Math.max(1, Math.min(12, Math.ceil(Math.sqrt(n)))), span = hi - lo || 1;
    const cuentas = new Array(nb).fill(0);
    vals.forEach((v) => { cuentas[Math.min(nb - 1, Math.floor((v - lo) / span * nb))]++; });
    const W = 320, H = 150, m = { l: 28, r: 8, t: 8, b: 34 }, pw = W - m.l - m.r, ph = H - m.t - m.b, cmax = Math.max(...cuentas);
    const bw = pw / nb;
    const barras = cuentas.map((c, i) => {
      const bh = ph * c / cmax;
      return `<rect class="vm-barra-h" x="${(m.l + i * bw + 1).toFixed(1)}" y="${(m.t + ph - bh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${bh.toFixed(1)}"><title>${fmt(lo + i * span / nb)}–${fmt(lo + (i + 1) * span / nb)} ${unidad}: ${c}</title></rect>`;
    }).join('');
    const desc = `Histograma del diámetro equivalente (${unidad}) de ${n} instancia(s), de ${fmt(lo)} a ${fmt(hi)} ${unidad}, en ${nb} intervalos; la barra más alta tiene ${cmax}.`;
    return `<svg class="vm-histograma" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(desc)}">
      <line x1="${m.l}" y1="${m.t + ph}" x2="${W - m.r}" y2="${m.t + ph}"/><line x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${m.t + ph}"/>
      ${barras}
      <text x="${m.l - 4}" y="${m.t + 8}" text-anchor="end">${cmax}</text><text x="${m.l - 4}" y="${m.t + ph}" text-anchor="end">0</text>
      <text x="${m.l}" y="${H - 18}" text-anchor="start">${fmt(lo)}</text><text x="${W - m.r}" y="${H - 18}" text-anchor="end">${fmt(hi)}</text>
      <text x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle">diámetro equivalente (${unidad}) · n = ${n}</text></svg>`;
  }
  function grupoValores(u) {
    const nm = escalaNm(E.caso);
    let m = [...grupo].map((id) => E.stats.get(id)).filter(Boolean);
    const tr = m.filter((s) => s.borde).length;
    if (el.trunc.checked && tr && tr < m.length) m = m.filter((s) => !s.borde);
    return m.map((s) => (u === 'nm' && nm ? s.d * nm : s.d));
  }

  /* ---- CSV ---- */
  el.csv.addEventListener('click', () => {
    if (!E) return;
    const c = E.caso, nm = escalaNm(c), q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const cab = ['caso', 'id', 'area_px2', 'diametro_eq_px', 'area_nm2', 'diametro_eq_nm', 'bbox_x0', 'bbox_y0', 'bbox_ancho', 'bbox_alto',
      'toca_borde_medida_truncada', 'pixeles_en_zona_ignorada', 'etiqueta_codigo', 'etiqueta_es', 'escala_estado', 'nm_por_px', 'estado_revision'];
    const filas = E.lista.map((id) => {
      const s = E.stats.get(id), cod = E.etiquetas[id] || '', es = (CLASES_NFFA.find((x) => x[0] === cod) || [, ''])[1];
      return [c.id, id, s.area, s.d.toFixed(3), nm ? (s.area * nm * nm).toFixed(2) : '', nm ? (s.d * nm).toFixed(3) : '',
        s.x0, s.y0, s.bw, s.bh, s.borde ? 'si' : 'no', s.ign, cod, es, (c.escala || {}).estado || '', nm || '', c.estado_revision || ''].map(q).join(',');
    });
    const blob = new Blob(['﻿' + [cab.map(q).join(','), ...filas].join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `instancias_${c.id}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    mensaje(`CSV exportado: ${E.lista.length} instancia(s).`);
  });

  /* ---- tamaño y ciclo de vida ---- */
  const ro = new ResizeObserver(() => { clearTimeout(reloj); reloj = setTimeout(ajustarLienzo, 30); });
  ro.observe(el.marco);
  el.img.addEventListener('load', ajustarLienzo);
  window.addEventListener('resize', ajustarLienzo);

  if (casos.length) await abrirCaso(0); else contenedor.textContent = 'No hay casos disponibles.';
  return {
    abrirCaso,
    seleccionar(id) { if (E && E.stats.has(id)) { seleccion = new Set([id]); activa = id; actualizar(); } },
    estado: () => ({ caso: E?.caso.id, seleccion: [...seleccion], activa, grupo: grupo ? [...grupo] : null, stats: E ? Object.fromEntries(E.stats) : null }),
    destruir() { ro.disconnect(); window.removeEventListener('resize', ajustarLienzo); contenedor.innerHTML = ''; },
  };
}
