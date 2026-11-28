/* Nano2Predict · página MLIP (H5)
   Lee datos/mlip.json y arma la tabla y el gráfico de barras de la energía superficial γ. */
import { cargarJSON, formatoNumero } from './nucleo.js';

const RUTA = 'datos/mlip.json';
const NS = 'http://www.w3.org/2000/svg';
const CARAS = [
  { hkl: '111', etiqueta: '(111)' },
  { hkl: '100', etiqueta: '(100)' },
  { hkl: '110', etiqueta: '(110)' },
];
const MODELOS = [
  { id: 'orb', nombre: 'ORB' },
  { id: 'mace', nombre: 'MACE' },
];

const el = (tag, attrs = {}, texto) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (texto != null) n.textContent = texto;
  return n;
};
const sv = (tag, attrs = {}, texto) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  if (texto != null) n.textContent = texto;
  return n;
};

function ordenConservado(gamma) {
  return MODELOS.every((m) => {
    const [a, b, c] = CARAS.map((k) => gamma[m.id][k.hkl]);
    return a < b && b < c;
  });
}

function dibujarTabla(gamma, destino) {
  const tabla = el('table', { class: 'tabla' });
  tabla.append(el('caption', {}, 'Energía superficial γ de caras limpias de Cu, en J/m², con ORB y MACE'));

  const cabeza = el('tr');
  cabeza.append(el('th', { scope: 'col' }, 'Cara'));
  MODELOS.forEach((m) => cabeza.append(el('th', { scope: 'col', class: 'num' }, `${m.nombre}, J/m²`)));
  const cabezal = el('thead');
  cabezal.append(cabeza);
  tabla.append(cabezal);

  const cuerpo = el('tbody');
  CARAS.forEach((c) => {
    const fila = el('tr');
    fila.append(el('th', { scope: 'row' }, c.etiqueta));
    MODELOS.forEach((m) => fila.append(el('td', { class: 'num' }, formatoNumero(gamma[m.id][c.hkl], 3))));
    cuerpo.append(fila);
  });
  tabla.append(cuerpo);

  const envoltorio = el('div', { class: 'tabla-contenedor' });
  envoltorio.append(tabla);
  destino.replaceChildren(envoltorio);
}

function dibujarGrafico(gamma, destino) {
  const W = 620;
  const H = 340;
  const M = { l: 60, r: 16, t: 24, b: 44 };
  const yMax = 1.8;
  const ancho = W - M.l - M.r;
  const alto = H - M.t - M.b;
  const yPx = (v) => M.t + alto * (1 - v / yMax);
  const base = yPx(0);

  const svg = sv('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-labelledby': 'gamma-titulo gamma-descripcion',
    focusable: 'false',
  });
  svg.append(sv('title', { id: 'gamma-titulo' }, 'Energía superficial γ de las caras (111), (100) y (110) del Cu'));
  svg.append(sv('desc', { id: 'gamma-descripcion' },
    'Barras agrupadas por cara, una barra por potencial (ORB y MACE), con el valor de γ en J/m² sobre cada barra. El orden de menor a mayor energía es (111), (100) y (110) con ambos potenciales.'));

  // Ejes y rejilla
  [0, 0.5, 1.0, 1.5].forEach((v) => {
    const y = yPx(v);
    svg.append(sv('line', {
      x1: M.l, x2: W - M.r, y1: y, y2: y,
      style: `stroke:${v === 0 ? 'var(--tinta-3)' : 'var(--linea)'}`,
      'stroke-width': v === 0 ? 1.5 : 1,
    }));
    svg.append(sv('text', {
      x: M.l - 8, y: y + 4, 'text-anchor': 'end',
      style: 'fill:var(--tinta-2);font-family:var(--sans);font-size:13px',
    }, formatoNumero(v, 1)));
  });
  svg.append(sv('text', {
    x: 16, y: M.t + alto / 2, transform: `rotate(-90 16 ${M.t + alto / 2})`, 'text-anchor': 'middle',
    style: 'fill:var(--tinta-2);font-family:var(--sans);font-size:13px',
  }, 'γ (J/m²)'));

  // Barras
  const grupo = ancho / CARAS.length;
  const barra = 52;
  CARAS.forEach((c, i) => {
    const cx = M.l + grupo * (i + 0.5);
    MODELOS.forEach((m, j) => {
      const v = gamma[m.id][c.hkl];
      const x = j === 0 ? cx - barra - 4 : cx + 4;
      const estilo = m.id === 'orb'
        ? 'fill:var(--mod)'
        : 'fill:var(--mod-bg);stroke:var(--mod);stroke-width:2';
      svg.append(sv('rect', {
        x, y: yPx(v), width: barra, height: base - yPx(v), style: estilo,
      }));
      svg.append(sv('text', {
        x: x + barra / 2, y: yPx(v) - 6, 'text-anchor': 'middle',
        style: 'fill:var(--tinta);font-family:var(--sans);font-size:13px',
      }, `${m.nombre} ${formatoNumero(v, 3)}`));
    });
    svg.append(sv('text', {
      x: cx, y: base + 24, 'text-anchor': 'middle',
      style: 'fill:var(--tinta);font-family:var(--sans);font-size:15px;font-weight:600',
    }, c.etiqueta));
  });

  destino.replaceChildren(svg);
}

async function iniciar() {
  const zonaGrafico = document.querySelector('#gamma-grafico');
  const zonaTabla = document.querySelector('#gamma-tabla');
  const nota = document.querySelector('#gamma-orden');
  try {
    const datos = await cargarJSON(RUTA);
    const gamma = datos.cobre.gamma_Jm2;
    dibujarGrafico(gamma, zonaGrafico);
    dibujarTabla(gamma, zonaTabla);
    nota.textContent = ordenConservado(gamma)
      ? 'Con ambos potenciales se cumple el orden (111) < (100) < (110).'
      : 'Atención: el orden (111) < (100) < (110) no se cumple con los datos cargados.';
  } catch (e) {
    console.warn('[mlip] no se pudo cargar la energía superficial:', e.message);
    const aviso = el('div', { class: 'error-carga', role: 'alert' },
      'No se pudieron cargar los valores de γ (datos/mlip.json). Recarga la página.');
    zonaGrafico.replaceChildren(aviso.cloneNode(true));
    zonaTabla.replaceChildren(aviso);
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
