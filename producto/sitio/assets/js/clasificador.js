// Página del clasificador morfológico 07 (Nano2Predict).
// Arma las tablas desde datos/clasificador07.json. Las cifras en prosa salen de cifras.json (nucleo.js).
import { cargarJSON } from './nucleo.js';

const BRAZO_FINAL = 'b';
const UMBRAL_POCO_SOPORTE = 15;

/* Formato de la página: decimal con coma, miles con punto, sin depender de Intl. */
const decimal = (x) => (typeof x === 'number' && isFinite(x) ? x.toFixed(3).replace('.', ',') : '—');
const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const etiquetaTecnica = { TODAS: 'Todas' };

function celda(tag, texto, clase) {
  const el = document.createElement(tag);
  el.textContent = texto;
  if (clase) el.className = clase;
  return el;
}

function tabla(caption, encabezados, filas) {
  const t = document.createElement('table');
  t.className = 'tabla';
  const cap = document.createElement('caption');
  cap.textContent = caption;
  t.append(cap);
  const thead = document.createElement('thead');
  const trh = document.createElement('tr');
  encabezados.forEach((h) => {
    const th = celda('th', h.texto, h.num ? 'num' : '');
    th.setAttribute('scope', 'col');
    trh.append(th);
  });
  thead.append(trh);
  t.append(thead);
  const tbody = document.createElement('tbody');
  filas.forEach(({ clase, celdas }) => {
    const tr = document.createElement('tr');
    if (clase) tr.className = clase;
    celdas.forEach((c, i) => {
      if (i === 0) {
        const th = celda('th', c.texto);
        th.setAttribute('scope', 'row');
        tr.append(th);
      } else {
        tr.append(celda('td', c.texto, c.num ? 'num' : ''));
      }
    });
    tbody.append(tr);
  });
  t.append(tbody);
  return t;
}

function pintarBrazos(datos) {
  const cont = document.getElementById('tabla-brazos');
  const orden = ['a', 'b', 'c', 'e'];
  const tecnicas = ['TEM', 'SEM', 'TODAS'];
  const filas = [];
  tecnicas.forEach((tec) => {
    orden.forEach((br) => {
      const m = datos.metricas_por_tecnica.find((x) => x.tecnica === tec && x.brazo === br);
      if (!m) return;
      const etiqueta = `${br} · ${datos.brazos[br]}${br === BRAZO_FINAL && !/modelo final/i.test(datos.brazos[br]) ? ' (modelo final)' : ''}`;
      filas.push({
        clase: br === BRAZO_FINAL ? 'final' : '',
        celdas: [
          { texto: etiquetaTecnica[tec] || tec },
          { texto: etiqueta },
          { texto: miles(m.n_paneles), num: true },
          { texto: miles(m.n_articulos), num: true },
          { texto: decimal(m.f1_macro), num: true },
          { texto: `[${decimal(m.ic95[0])}; ${decimal(m.ic95[1])}]`, num: true },
          { texto: decimal(m.exactitud), num: true },
        ],
      });
    });
  });
  const encabezados = [
    { texto: 'Técnica' }, { texto: 'Brazo' },
    { texto: 'Paneles', num: true }, { texto: 'Artículos', num: true },
    { texto: 'F1 macro', num: true }, { texto: 'IC 95 %', num: true }, { texto: 'Exactitud', num: true },
  ];
  cont.replaceChildren(tabla(
    'F1 macro fuera de pliegue por técnica y brazo, con intervalo de confianza 95 % por artículo',
    encabezados, filas,
  ));
}

function pintarClases(datos) {
  const cont = document.getElementById('tabla-clases');
  const bloque = datos.f1_por_clase_modelo_final_4_3;
  const filas = [];
  const pocas = [];
  bloque.forEach((r) => {
    const poco = r.Todas.n < UMBRAL_POCO_SOPORTE;
    if (poco) pocas.push(r.clase);
    filas.push({
      clase: poco ? 'poco-soporte' : '',
      celdas: [
        { texto: poco ? `${r.clase} (pocos ejemplos)` : r.clase },
        { texto: decimal(r.TEM.f1), num: true },
        { texto: miles(r.TEM.n), num: true },
        { texto: decimal(r.SEM.f1), num: true },
        { texto: miles(r.SEM.n), num: true },
        { texto: decimal(r.Todas.f1), num: true },
        { texto: miles(r.Todas.n), num: true },
      ],
    });
  });
  const encabezados = [
    { texto: 'Clase' },
    { texto: 'F1 TEM', num: true }, { texto: 'n TEM', num: true },
    { texto: 'F1 SEM', num: true }, { texto: 'n SEM', num: true },
    { texto: 'F1 todas', num: true }, { texto: 'n todas', num: true },
  ];
  cont.replaceChildren(tabla(
    'F1 por clase del modelo final (brazo b), fuera de pliegue, con el número de recortes (n) de cada clase',
    encabezados, filas,
  ));
  const nota = document.getElementById('nota-clases');
  nota.textContent = pocas.length
    ? `Clases con menos de ${UMBRAL_POCO_SOPORTE} ejemplos en total: ${pocas.join(', ')}. Aparecen en cursiva.`
    : `Ninguna clase tiene menos de ${UMBRAL_POCO_SOPORTE} ejemplos en total.`;
}

function errorDeCarga(texto) {
  const d = document.createElement('div');
  d.className = 'error-carga';
  d.setAttribute('role', 'alert');
  d.textContent = texto;
  return d;
}

async function iniciarTablas() {
  try {
    const datos = await cargarJSON('datos/clasificador07.json');
    pintarBrazos(datos);
    pintarClases(datos);
  } catch (e) {
    console.warn('[clasificador] no se pudo cargar clasificador07.json:', e.message);
    const msg = 'No se pudieron cargar las tablas. Recarga la página.';
    document.getElementById('tabla-brazos').replaceChildren(errorDeCarga(msg));
    document.getElementById('tabla-clases').replaceChildren(errorDeCarga(msg));
  }
}

iniciarTablas();

import('../../componentes/demo07.js').then(m => m.montarDemo07(document.getElementById('demo07'), {})).catch(() => { document.getElementById('demo07').innerHTML = '<p class="aviso">La demo aún no está disponible.</p>'; });
