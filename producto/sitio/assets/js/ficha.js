/* Ficha de muestra: caso A (micrografía → clase → medidas → dominio) y caso B (MTT trazable). */
import { cargarJSON } from './nucleo.js';
import { decodificarRLE, estadisticas, CLASES_NFFA } from '../../componentes/visor_mascaras.js';

const CASO_ID = 'nour2023_liposoma_pg';
const CLAVE_LS = 'n2p.ficha.clase.' + CASO_ID;
const fmt = (x, d = 1) => (x == null || !isFinite(x)) ? '—'
  : x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function fila(th, td) { return `<tr><th scope="row">${esc(th)}</th><td>${td}</td></tr>`; }

async function casoA() {
  const datos = await cargarJSON('datos/mascaras/casos.json');
  const casos = Array.isArray(datos) ? datos : datos.casos;
  const c = casos.find((x) => x.id === CASO_ID);
  if (!c) throw new Error('caso no encontrado: ' + CASO_ID);

  // Paso 1: procedencia
  const esc_ = c.escala || {};
  document.getElementById('ficha-procedencia').innerHTML = [
    fila('Muestra', esc(c.titulo)),
    fila('Técnica', esc(c.tecnica)),
    fila('Fuente', `<a href="${esc(c.url)}" rel="noopener">${esc(c.credito)}, ${esc(c.pmcid)}</a>, ${esc(c.figura)}`),
    fila('Licencia', `<a href="${esc(c.licencia_url)}" rel="noopener">${esc(c.licencia)}</a>`),
    fila('Modificación', esc(c.adaptacion)),
    fila('Escala', esc_.nm_por_px ? `${fmt(esc_.nm_por_px, 3)} nm/px (${esc(esc_.estado)}). ${esc(esc_.nota || '')}` : 'sin escala: medidas en píxeles'),
    fila('Estado de revisión', esc(c.estado_revision)),
  ].join('');

  // Paso 2: clase corregible
  const sel = document.getElementById('ficha-clase');
  sel.innerHTML = CLASES_NFFA.map(([v, t]) => `<option value="${v}">${t} (${v})</option>`).join('');
  const estado = document.getElementById('ficha-clase-estado');
  const guardada = localStorage.getItem(CLAVE_LS);
  sel.value = guardada || 'Particles';
  const pintar = () => {
    estado.textContent = sel.value === 'Particles' && !guardada
      ? 'Clase propuesta: Partículas (referencia del panel). Cámbiala si no estás de acuerdo.'
      : `Clase corregida por quien revisa: ${sel.options[sel.selectedIndex].text}. Guardada en este navegador.`;
  };
  sel.addEventListener('change', () => { localStorage.setItem(CLAVE_LS, sel.value); pintar(); });
  pintar();

  // Paso 3: medidas
  const base = new URL('datos/mascaras/', location.href);
  const mapa = await (await fetch(new URL(c.archivos.mapa_ids, base))).json();
  const W = mapa.ancho_px, H = mapa.alto_px;
  const ids = decodificarRLE(mapa.instancias_rle, W, H);
  const area = new Map(), borde = new Set();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = ids[y * W + x]; if (!v) continue;
    area.set(v, (area.get(v) || 0) + 1);
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) borde.add(v);
  }
  const nm = esc_.estado === 'confirmada' ? esc_.nm_por_px : null;
  const unidad = nm ? 'nm' : 'px';
  const diam = [...area.entries()].filter(([id]) => !borde.has(id))
    .map(([, a]) => 2 * Math.sqrt(a / Math.PI) * (nm || 1));
  const st = estadisticas(diam);
  document.getElementById('ficha-medidas').innerHTML = [
    fila('Instancias segmentadas', String(area.size)),
    fila('Completas (sin tocar el borde)', String(diam.length)),
    fila(`Diámetro equivalente, media (${unidad})`, fmt(st?.media)),
    fila(`Mediana (${unidad})`, fmt(st?.mediana)),
    fila(`Desviación estándar (${unidad})`, fmt(st?.sd)),
    fila(`Mínimo–máximo (${unidad})`, `${fmt(st?.min)} – ${fmt(st?.max)}`),
  ].join('');
  histograma(document.getElementById('ficha-histograma'), diam, unidad);
}

function histograma(el, valores, unidad) {
  if (!valores.length) { el.textContent = 'Sin instancias completas.'; return; }
  const min = Math.min(...valores), max = Math.max(...valores);
  const k = Math.min(8, Math.max(3, Math.ceil(Math.sqrt(valores.length))));
  const paso = (max - min) / k || 1;
  const cuentas = new Array(k).fill(0);
  valores.forEach((v) => { cuentas[Math.min(k - 1, Math.floor((v - min) / paso))]++; });
  const cmax = Math.max(...cuentas), w = 320, h = 170, m = { i: 28, d: 8, s: 10, b: 34 };
  const bw = (w - m.i - m.d) / k;
  let svg = `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:32rem;display:block" aria-hidden="true">`;
  cuentas.forEach((n, i) => {
    const bh = (h - m.s - m.b) * n / cmax, x = m.i + i * bw, y = h - m.b - bh;
    svg += `<rect x="${x + 1}" y="${y}" width="${bw - 2}" height="${bh}" fill="var(--c-vision)"><title>${fmt(min + i * paso)}–${fmt(min + (i + 1) * paso)} ${unidad}: ${n}</title></rect>`;
    if (n) svg += `<text x="${x + bw / 2}" y="${y - 3}" text-anchor="middle" font-size="13" fill="var(--tinta-2)">${n}</text>`;
  });
  svg += `<line x1="${m.i}" y1="${h - m.b}" x2="${w - m.d}" y2="${h - m.b}" stroke="var(--linea-fuerte)"/>`;
  svg += `<text x="${m.i}" y="${h - m.b + 16}" font-size="13" fill="var(--tinta-2)">${fmt(min, 0)}</text>`;
  svg += `<text x="${w - m.d}" y="${h - m.b + 16}" font-size="13" text-anchor="end" fill="var(--tinta-2)">${fmt(max, 0)}</text>`;
  svg += `<text x="${(w + m.i) / 2}" y="${h - 4}" font-size="13" text-anchor="middle" fill="var(--tinta-2)">diámetro equivalente (${unidad})</text></svg>`;
  el.innerHTML = svg;
}

async function casoB() {
  const m = await cargarJSON('datos/mtt_casos.json');
  const tb = document.getElementById('ficha-mtt');
  tb.innerHTML = (m.casos_destacados || []).map((f) => `<tr>
    <th scope="row">${esc(f.id_fila)}</th><td>${esc(f.composicion)}</td><td>${esc(f.linea)}</td>
    <td class="num">${esc(String(f.dosis).replace(/(\d)\.(\d)/g, '$1,$2'))}</td><td class="num">${fmt(f.tiempo_h, 0)} h</td>
    <td class="num">${fmt(f.observado)}</td><td class="num">${fmt(f.prediccion_base)}</td><td class="num">${fmt(f.prediccion_protocolo)}</td>
    <td>${esc(f.articulo_doi)}, ${esc(f.figura)}</td></tr>`).join('');
}

casoA().catch((e) => { console.error(e); document.getElementById('ficha-medidas').innerHTML = '<tr><td class="error-carga">No se pudieron cargar las máscaras.</td></tr>'; });
casoB().catch((e) => { console.error(e); document.getElementById('ficha-mtt').innerHTML = '<tr><td colspan="9" class="error-carga">No se pudieron cargar los casos MTT.</td></tr>'; });
