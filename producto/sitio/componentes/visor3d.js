/* Visor 3D de la losa Cu(111) · Nano2Predict (S4). Canvas 2D, sin librerías.
   Uso: import { montarVisor3D } from './componentes/visor3d.js';
        await montarVisor3D(document.getElementById('visor3d'), { datos: 'datos/cu111/relajacion.json' });
   Datos: ver datos/cu111/convertir_cu111.py (fotogramas con posiciones planas x,y,z en Å). */
import { cargarJSON, formatoNumero } from '../assets/js/nucleo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const RAD = Math.PI / 180;
const R_ATOMO = 1.2;          // Å, radio dibujado (la distancia Cu-Cu vecina es 2,56 Å)
const DIST_CAM = 140;         // Å, perspectiva suave
const FPS = 8;

function cargarCSS() {
  const href = new URL('./visor3d.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some((l) => l.href === href)) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
  }
}

function crearSprite(c0, c1, c2) {
  const s = 128, cv = document.createElement('canvas'); cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(s * 0.36, s * 0.32, s * 0.04, s * 0.5, s * 0.5, s * 0.5);
  gr.addColorStop(0, c0); gr.addColorStop(0.45, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 1, 0, 2 * Math.PI); g.fill();
  return cv;
}

export async function montarVisor3D(contenedor, { datos = 'datos/cu111/relajacion.json' } = {}) {
  cargarCSS();
  contenedor.classList.add('visor3d');
  if (!contenedor.hasAttribute('data-modulo')) contenedor.setAttribute('data-modulo', 'mlip');
  let D;
  try { D = await cargarJSON(datos); } catch (e) {
    contenedor.innerHTML = `<p class="v3-error">No se pudo cargar la trayectoria (${esc(e.message)}).</p>`; return;
  }
  const N = D.especies.length, NF = D.fotogramas.length;
  const adatomos = new Set(D.adatomo || []);
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const uid = 'v3' + Math.random().toString(36).slice(2, 7);
  const ultimoPaso = D.pasos[NF - 1];
  const nCu = N - adatomos.size;

  contenedor.innerHTML = `
    <p class="solo-lectores" id="${uid}-desc">Modelo tridimensional de una losa periódica de cobre con orientación (111): ${nCu} átomos de cobre más ${adatomos.size} átomo adsorbido (adátomo), resaltado en turquesa. La animación muestra ${NF} fotogramas de la relajación de la geometría, hasta el paso ${ultimoPaso}. Arrastre para rotar, use la rueda o los botones para acercar. Las mismas funciones están disponibles con los botones y con las flechas del teclado.</p>
    <div class="v3-lienzo-caja">
      <canvas class="v3-lienzo" tabindex="0" role="img" aria-label="Losa Cu(111) con adátomo, vista interactiva" aria-describedby="${uid}-desc"></canvas>
      <div class="v3-info" aria-hidden="true"></div>
    </div>
    <div class="v3-controles" role="group" aria-label="Controles del visor 3D">
      <button type="button" class="v3-btn v3-play" aria-label="Reproducir la relajación">Reproducir</button>
      <label class="v3-paso"><span class="v3-paso-et">Fotograma</span>
        <input type="range" class="v3-slider" min="0" max="${NF - 1}" value="0" step="1" aria-label="Fotograma de la trayectoria"></label>
      <span class="v3-grupo">
        <button type="button" class="v3-btn" data-vista="superior" aria-label="Vista superior, perpendicular a la superficie">Superior</button>
        <button type="button" class="v3-btn" data-vista="lateral" aria-label="Vista lateral, de canto">Lateral</button>
        <button type="button" class="v3-btn" data-vista="oblicua" aria-label="Vista oblicua">Oblicua</button>
      </span>
      <span class="v3-grupo">
        <button type="button" class="v3-btn v3-ico" data-zoom="-1" aria-label="Alejar">&minus;</button>
        <button type="button" class="v3-btn v3-ico" data-zoom="1" aria-label="Acercar">+</button>
        <button type="button" class="v3-btn" data-accion="reiniciar" aria-label="Reiniciar vista y fotograma">Reiniciar</button>
      </span>
    </div>
    <p class="v3-leyenda"><span><span class="v3-punto v3-cu"></span>Cu de la losa (${nCu})</span> <span><span class="v3-punto v3-ada"></span>Adátomo de Cu (${adatomos.size})</span>${D.delta_energia_total_eV != null ? ` · ΔE total de la relajación ≈ ${esc(formatoNumero(D.delta_energia_total_eV, 3).replace('-', '−'))} eV (MACE)` : ''}</p>`;

  const $ = (s) => contenedor.querySelector(s);
  const cv = $('.v3-lienzo'), ctx = cv.getContext('2d'), info = $('.v3-info');
  const btnPlay = $('.v3-play'), slider = $('.v3-slider');

  // posiciones: centradas en la celda (xy) y en la losa (z)
  const celda = D.celda, cx0 = (celda[0][0] + celda[1][0]) / 2, cy0 = (celda[0][1] + celda[1][1]) / 2;
  let zmin = Infinity, zmax = -Infinity;
  for (const f of D.fotogramas) for (let i = 2; i < f.length; i += 3) { zmin = Math.min(zmin, f[i]); zmax = Math.max(zmax, f[i]); }
  const cz0 = (zmin + zmax) / 2;

  const v = { yaw: -28 * RAD, elev: 32 * RAD, zoom: 12, fot: 0, jugando: false, sucio: true, W: 0, H: 0, dpr: 1 };
  const VISTAS = { superior: [0, 90], lateral: [0, 0], oblicua: [-28, 32] };
  let tema = {}, sprites = null;

  function leerTema() {
    const cs = getComputedStyle(cv);
    tema = { fondo: cs.getPropertyValue('--superficie-2').trim() || '#eff3f4', tinta: cs.getPropertyValue('--tinta').trim() || '#14202a',
      tinta2: cs.getPropertyValue('--tinta-2').trim() || '#3d4b56', linea: cs.getPropertyValue('--linea-fuerte').trim() || '#9aa9b3' };
    sprites = { cu: crearSprite('#f2c6a0', '#c97b43', '#6e3512'), ada: crearSprite('#b9fff6', '#1ec9b6', '#0a655c') };
    v.sucio = true;
  }

  function proyectar(px, py, pz) {
    const x = px - cx0, y = py - cy0, z = pz - cz0;
    const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), ce = Math.cos(v.elev), se = Math.sin(v.elev);
    const x1 = x * cy - y * sy, y1 = x * sy + y * cy;
    const up = y1 * se + z * ce, prof = -y1 * ce + z * se;
    const k = DIST_CAM / (DIST_CAM - prof);
    return [v.W / 2 + x1 * v.zoom * k, v.H / 2 - up * v.zoom * k, prof, k];
  }

  function ajustar() {          // elige el zoom que encuadra el primer fotograma en la vista actual
    const f = D.fotogramas[0]; let mx = 1e-6, my = 1e-6;
    const z0 = v.zoom; v.zoom = 1;
    const W = v.W, H = v.H; v.W = 0; v.H = 0;
    for (let i = 0; i < N; i++) { const p = proyectar(f[3 * i], f[3 * i + 1], f[3 * i + 2]); mx = Math.max(mx, Math.abs(p[0]) + R_ATOMO); my = Math.max(my, Math.abs(p[1]) + R_ATOMO); }
    v.W = W; v.H = H;
    const z = Math.min((W * 0.46) / mx, (H * 0.46) / my);
    v.zoom = isFinite(z) && z > 0 ? z : z0;
  }

  function dibujar() {
    v.sucio = false;
    const { W, H, dpr } = v;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = tema.fondo; ctx.fillRect(0, 0, W, H);
    const f = D.fotogramas[v.fot];

    // celda unidad (contorno xy a la altura de la losa)
    const za = zmin - 1.4, zb = zmax + 1.4, a = celda[0], b = celda[1];
    const esq = [[0, 0], [a[0], a[1]], [a[0] + b[0], a[1] + b[1]], [b[0], b[1]]];
    ctx.strokeStyle = tema.linea; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    for (const zz of [za, zb]) {
      ctx.beginPath();
      esq.forEach((e, i) => { const p = proyectar(e[0], e[1], zz); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      ctx.closePath(); ctx.stroke();
    }
    for (const e of esq) { const p = proyectar(e[0], e[1], za), q = proyectar(e[0], e[1], zb); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    ctx.setLineDash([]);

    // átomos ordenados por profundidad
    const P = new Array(N);
    for (let i = 0; i < N; i++) { const p = proyectar(f[3 * i], f[3 * i + 1], f[3 * i + 2]); P[i] = [p[0], p[1], p[2], p[3], i]; }
    P.sort((u, w) => u[2] - w[2]);
    let pmin = P[0][2], pmax = P[N - 1][2], rango = Math.max(pmax - pmin, 1e-6), ada = null;
    for (const p of P) {
      const esAda = adatomos.has(p[4]), r = R_ATOMO * v.zoom * p[3] * (esAda ? 1.12 : 1);
      ctx.globalAlpha = 0.62 + 0.38 * ((p[2] - pmin) / rango);
      ctx.drawImage(esAda ? sprites.ada : sprites.cu, p[0] - r, p[1] - r, 2 * r, 2 * r);
      ctx.globalAlpha = 1;
      if (esAda) { ada = [p[0], p[1], r]; ctx.strokeStyle = tema.tinta; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 2 * Math.PI); ctx.stroke(); }
    }
    if (ada) {   // etiqueta del adátomo
      ctx.font = '600 13px system-ui, "Segoe UI", sans-serif';
      const txt = 'adátomo', tw = ctx.measureText(txt).width;
      const lx = Math.min(Math.max(ada[0] + ada[2] + 14, 6), W - tw - 10), ly = Math.max(ada[1] - ada[2] - 8, 18);
      ctx.strokeStyle = tema.tinta; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ada[0] + ada[2] * 0.7, ada[1] - ada[2] * 0.7); ctx.lineTo(lx - 2, ly - 4); ctx.stroke();
      ctx.fillStyle = tema.tinta; ctx.fillText(txt, lx, ly);
    }

    // barra de escala 5 Å (al plano del centro, k = 1)
    const L = 5 * v.zoom, bx = 14, by = H - 18;
    ctx.strokeStyle = tema.tinta; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(bx, by - 5); ctx.lineTo(bx, by + 5); ctx.moveTo(bx, by); ctx.lineTo(bx + L, by); ctx.moveTo(bx + L, by - 5); ctx.lineTo(bx + L, by + 5); ctx.stroke();
    ctx.fillStyle = tema.tinta; ctx.font = '600 13px system-ui, "Segoe UI", sans-serif'; ctx.fillText('5 Å', bx + L / 2 - 10, by - 9);

    // texto de estado
    let t = `Paso ${D.pasos[v.fot]} de ${ultimoPaso}`;
    if (D.energia_eV && D.energia_eV[v.fot] != null) t += ` · E = ${formatoNumero(D.energia_eV[v.fot], 3)} eV`;
    if (D.fuerza_max_eV_A && D.fuerza_max_eV_A[v.fot] != null) t += ` · Fmáx = ${formatoNumero(D.fuerza_max_eV_A[v.fot], 3)} eV/Å`;
    info.textContent = t;
    slider.value = String(v.fot);
    slider.setAttribute('aria-valuetext', `Paso ${D.pasos[v.fot]} de ${ultimoPaso}`);
  }

  function tamano() {
    const w = Math.max(280, Math.floor(cv.parentElement.clientWidth));
    const h = Math.round(Math.min(Math.max(w * 0.72, 300), 560));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === v.W && h === v.H && dpr === v.dpr) return;
    const primera = v.W === 0;
    v.W = w; v.H = h; v.dpr = dpr;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    if (primera) ajustar();
    v.sucio = true;
  }

  function irAVista(nombre) {
    const [yw, el] = VISTAS[nombre]; v.yaw = yw * RAD; v.elev = el * RAD; ajustar(); v.sucio = true;
  }
  function poner(fot) { v.fot = ((fot % NF) + NF) % NF; v.sucio = true; }
  function reproducir(si) {
    v.jugando = si; btnPlay.textContent = si ? 'Pausar' : 'Reproducir';
    btnPlay.setAttribute('aria-label', si ? 'Pausar la relajación' : 'Reproducir la relajación');
    ultimo = performance.now(); pausaFin = 0;
  }
  const acercar = (f) => { v.zoom = Math.min(Math.max(v.zoom * f, 3), 80); v.sucio = true; };

  // bucle
  let ultimo = 0, pausaFin = 0, visible = true;
  function bucle(t) {
    if (v.jugando && visible) {
      if (pausaFin && t < pausaFin) { /* pausa al final de cada vuelta */ }
      else {
        if (pausaFin) { pausaFin = 0; poner(0); ultimo = t; }
        else if (t - ultimo >= 1000 / FPS) {
          ultimo = t; if (v.fot >= NF - 1) pausaFin = t + 1200; else poner(v.fot + 1);
        }
      }
    }
    if (v.sucio) dibujar();
    requestAnimationFrame(bucle);
  }

  // interacción: arrastre (1 puntero rota, 2 hacen pellizco)
  const punteros = new Map(); let d0 = 0, z0 = 0;
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId); punteros.set(e.pointerId, [e.clientX, e.clientY]);
    if (punteros.size === 2) { const [a, b] = [...punteros.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = v.zoom; }
    cv.classList.add('arrastrando');
  });
  cv.addEventListener('pointermove', (e) => {
    const p = punteros.get(e.pointerId); if (!p) return;
    if (punteros.size === 1) {
      v.yaw += (e.clientX - p[0]) * 0.01;
      v.elev = Math.min(Math.max(v.elev + (e.clientY - p[1]) * 0.01, -85 * RAD), 90 * RAD);
      p[0] = e.clientX; p[1] = e.clientY; v.sucio = true;
    } else if (punteros.size === 2) {
      punteros.set(e.pointerId, [e.clientX, e.clientY]);
      const [a, b] = [...punteros.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d0 > 0) { v.zoom = Math.min(Math.max(z0 * d / d0, 3), 80); v.sucio = true; }
    }
  });
  const soltar = (e) => { punteros.delete(e.pointerId); if (!punteros.size) cv.classList.remove('arrastrando'); };
  cv.addEventListener('pointerup', soltar); cv.addEventListener('pointercancel', soltar);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); acercar(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  cv.addEventListener('keydown', (e) => {
    const k = e.key; let usado = true;
    if (k === 'ArrowLeft') v.yaw -= 0.1; else if (k === 'ArrowRight') v.yaw += 0.1;
    else if (k === 'ArrowUp') v.elev = Math.min(v.elev + 0.1, 90 * RAD); else if (k === 'ArrowDown') v.elev = Math.max(v.elev - 0.1, -85 * RAD);
    else if (k === '+' || k === '=') acercar(1.12); else if (k === '-' || k === '_') acercar(1 / 1.12);
    else if (k === ' ') reproducir(!v.jugando);
    else if (k === 'PageUp') poner(v.fot + 1); else if (k === 'PageDown') poner(v.fot - 1);
    else usado = false;
    if (usado) { e.preventDefault(); v.sucio = true; }
  });

  btnPlay.addEventListener('click', () => reproducir(!v.jugando));
  slider.addEventListener('input', () => { reproducir(false); poner(+slider.value); });
  contenedor.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => irAVista(b.dataset.vista)));
  contenedor.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => acercar(+b.dataset.zoom > 0 ? 1.2 : 1 / 1.2)));
  contenedor.querySelector('[data-accion="reiniciar"]').addEventListener('click', () => { reproducir(false); poner(0); irAVista('oblicua'); });

  leerTema();
  tamano();
  if ('ResizeObserver' in window) new ResizeObserver(tamano).observe(cv.parentElement); else addEventListener('resize', tamano);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', leerTema);
  new MutationObserver(leerTema).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  if ('IntersectionObserver' in window) new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(contenedor);
  requestAnimationFrame(bucle);
  if (!reducido) reproducir(true);
  return { reproducir, poner, vista: irAVista };
}
