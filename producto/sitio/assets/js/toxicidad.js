/* Nano2Predict · página Toxicidad (H6)
   Rellena los contextos de cifras (data-contexto-de) desde datos/cifras.json
   y renderiza la tabla de casos MTT desde datos/mtt_casos.json, con filtro por artículo. */
import { cargarJSON, formatoNumero } from './nucleo.js';

const NOMBRES_ARTICULO = {
  pasli: 'Paslı y Gürbay',
  suthar: 'Suthar et al.',
  maddaleno: 'Maddaleno et al.',
};

const zona = document.querySelector('#zona-carga');
const tabla = document.querySelector('#tabla-casos');
const cuerpo = document.querySelector('#cuerpo-casos');
const filtro = document.querySelector('#filtro-articulo');
const conteo = document.querySelector('#conteo-casos');

function textoCelda(valor) {
  const td = document.createElement('td');
  td.textContent = valor;
  return td;
}

function celdaNumero(n, decimales = 1) {
  const td = textoCelda(formatoNumero(n, decimales));
  td.className = 'num';
  return td;
}

function nombreArticulo(fila) {
  const prefijo = String(fila.curva || '').split('-')[0];
  return NOMBRES_ARTICULO[prefijo] || fila.articulo_doi || '—';
}

function enlaceDoi(doi) {
  const a = document.createElement('a');
  a.href = 'https://doi.org/' + String(doi || '').replace(/^doi:/i, '');
  a.textContent = 'DOI';
  a.rel = 'noopener';
  return a;
}

function filaCaso(fila) {
  const tr = document.createElement('tr');

  const celdaArticulo = document.createElement('td');
  celdaArticulo.append(document.createTextNode(nombreArticulo(fila) + ' · ' + (fila.figura || '')), ' ');
  celdaArticulo.append(enlaceDoi(fila.articulo_doi));
  tr.append(celdaArticulo);

  tr.append(textoCelda(fila.composicion || '—'));
  tr.append(textoCelda(fila.linea || '—'));

  const dosis = formatoNumero(fila.dosis_original, null) + ' ' + (fila.unidad_original || '');
  const celdaDosis = textoCelda(dosis.trim());
  if (fila.unidad_original && fila.unidad_original !== 'mg/L' && typeof fila.dosis_mg_L === 'number') {
    celdaDosis.append(document.createTextNode(' (' + formatoNumero(fila.dosis_mg_L, null) + ' mg/L)'));
  }
  tr.append(celdaDosis);

  tr.append(celdaNumero(fila.observado));
  tr.append(celdaNumero(fila.prediccion_base));
  tr.append(celdaNumero(fila.prediccion_protocolo));
  tr.append(textoCelda(fila.completo ? 'Sí' : 'No'));
  return tr;
}

function pintar(filas, articulo) {
  const visibles = articulo ? filas.filter((f) => f.articulo_doi === articulo) : filas;
  cuerpo.replaceChildren(...visibles.map(filaCaso));
  conteo.textContent = `Mostrando ${visibles.length} de ${filas.length} casos.`;
}

function rellenarContextos(cifras) {
  document.querySelectorAll('[data-contexto-de]').forEach((el) => {
    const d = cifras[el.dataset.contextoDe];
    el.textContent = d && d.contexto ? d.contexto : 'Contexto no disponible';
  });
}

async function iniciar() {
  let cifras = {};
  try {
    cifras = await cargarJSON('datos/cifras.json');
  } catch (e) {
    console.warn('[toxicidad] cifras.json no disponible:', e.message);
  }
  rellenarContextos(cifras);

  let datos;
  try {
    datos = await cargarJSON('datos/mtt_casos.json');
  } catch (e) {
    zona.replaceWith(Object.assign(document.createElement('div'), {
      className: 'error-carga',
      role: 'alert',
      textContent: 'No se pudo cargar datos/mtt_casos.json. Revisa que el servidor sirva la carpeta producto.',
    }));
    return;
  }

  const filas = Array.isArray(datos.filas) ? datos.filas : [];
  const articulos = [...new Map(filas.map((f) => [f.articulo_doi, f])).values()];
  for (const f of articulos) {
    const opt = document.createElement('option');
    opt.value = f.articulo_doi;
    opt.textContent = nombreArticulo(f);
    filtro.append(opt);
  }
  filtro.disabled = false;
  filtro.addEventListener('change', () => pintar(filas, filtro.value));

  pintar(filas, '');
  tabla.hidden = false;
  zona.remove();
}

iniciar();
