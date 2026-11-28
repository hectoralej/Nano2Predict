/* Nano2Predict · página Créditos (dueño: H9).
   Carga y fusiona: datos/creditos.json, datos/mascaras/casos.json y assets/img/manifiesto_imagenes.json.
   Renderiza una tabla accesible y filtrable por licencia y por origen.
   Los recursos de uso interno o bloqueado no se publican. */

import { cargarJSON } from './nucleo.js';

const LICENCIA_CC_BY_40 = 'https://creativecommons.org/licenses/by/4.0/';
const RE_BLOQUEADO = /bloquead|uso interno|no publicar/i;
const PAGINA_DE_MODULO = {
  base: 'Bases de datos (base.html)',
  vision: 'Clasificador (clasificador.html)',
  segmentacion: 'Segmentación (segmentacion.html)',
  mlip: 'Física MLIP (mlip.html)',
  tox: 'Toxicidad (toxicidad.html)',
  general: 'Portada (index.html)',
};
const ORIGENES = ['Propio', 'NFFA', 'Artículo PMC'];

/* ---------- Utilidades ---------- */
const txt = (v) => (v == null ? '' : String(v).trim());
const sinAsteriscos = (s) => txt(s).replace(/\*/g, '');
const unicos = (lista) => [...new Set(lista.filter(Boolean))];
const anioDe = (s) => { const m = txt(s).match(/\((\d{4})\)/); return m ? m[1] : ''; };
const doiDe = (s) => unicos((txt(s).match(/10\.\d{4,9}\/[^\s,;)]+/g) || []).map((d) => d.replace(/\.$/, '')));
const pmcDe = (s) => unicos(txt(s).match(/PMC\d+/g) || []);
const normDoi = (d) => txt(d).replace(/^https?:\/\/doi\.org\//, '');
const parentesisFig = (s) => { const m = txt(s).match(/\(([^)]*fig[^)]*)\)/i); return m ? m[1].trim() : ''; };
const figUso = (s) => { const m = txt(s).match(/\bfig\.\s*[^;)]+/i); return m ? m[0].trim() : ''; };

function claveLicencia(lic) {
  const t = txt(lic);
  const propia = /propia/i.test(t);
  const cc = /cc by/i.test(t);
  if (propia && cc) return 'Propia y de terceros';
  if (propia) return 'Propia del equipo';
  if (/cc by 4\.0/i.test(t)) return 'CC BY 4.0';
  if (cc) return 'CC BY (versión no indicada)';
  return 'Sin dato';
}

/* ---------- Fusión de fuentes ---------- */
function filasDeCreditos(creditos, casos) {
  const filas = [];
  const casosUsados = new Set();
  for (const c of creditos) {
    if (RE_BLOQUEADO.test([c.uso, c.modificacion, c.licencia, c.autores].map(txt).join(' '))) continue;
    const id = txt(c.id);
    const esNFFA = /^NFFA/i.test(id);
    const esAtlas = /^ATLAS-/.test(id);
    const caso = c.pmcid && id.startsWith(c.pmcid + '-') ? casos.find((k) => k.pmcid === c.pmcid) : null;
    if (caso) casosUsados.add(caso.pmcid);

    let recurso;
    if (esNFFA) recurso = { titulo: 'Conjunto de datos NFFA-EUROPE SEM', sub: '' };
    else if (esAtlas) recurso = { titulo: sinAsteriscos(c.titulo_articulo) || txt(c.archivo), sub: c.archivo ? `Archivo ${c.archivo}` : '' };
    else recurso = { titulo: caso ? caso.titulo : (sinAsteriscos(c.titulo_articulo) || id), sub: '' };

    const licOriginal = txt(c.licencia);
    const licTexto = /^cc by$/i.test(licOriginal)
      ? 'CC BY (versión no indicada en el registro)'
      : (licOriginal || (caso && caso.licencia) || 'Sin dato');

    filas.push({
      recurso,
      origenes: esNFFA ? ['NFFA'] : ['Artículo PMC'],
      autores: txt(c.autores) || (caso ? txt(caso.credito).split(' (')[0] : '') || 'Sin dato en el paquete',
      anio: txt(c.anio) || anioDe(caso && caso.credito) || 'Sin dato',
      figura: (caso && caso.figura) || parentesisFig(c.modificacion) || figUso(c.uso) || '—',
      pmcids: unicos([c.pmcid]),
      dois: unicos([normDoi(c.doi), ...doiDe(caso && caso.credito)]),
      licTexto,
      licClave: claveLicencia(licTexto),
      modificacion: caso
        ? (txt(c.modificacion) ? `${txt(c.modificacion)}; superposición de segmentación` : 'recorte y superposición de segmentación')
        : (txt(c.modificacion) || '—'),
      usoSitio: caso
        ? `Visor de máscaras (segmentacion.html): ${caso.titulo}`
        : (txt(c.uso).replace(/\s*\(uso en el sitio\)/, '') || '—'),
    });
  }
  return { filas, casosUsados };
}

function filasDeManifiesto(manifiesto) {
  const filas = [];
  for (const m of manifiesto) {
    const cred = txt(m.credito);
    const lic = txt(m.licencia);
    if (RE_BLOQUEADO.test([cred, lic].join(' '))) continue;
    const pmcids = pmcDe(cred);
    const origenes = ['Propio'];
    if (/NFFA/i.test(cred)) origenes.push('NFFA');
    if (pmcids.length) origenes.push('Artículo PMC');
    const mod = lic.match(/modificadas?\s*\(([^)]+)\)/i);
    filas.push({
      recurso: { titulo: txt(m.archivo_base).replace(/_/g, ' '), sub: `${txt(m.tipo) || 'recurso'} del módulo ${txt(m.modulo)}` },
      origenes,
      autores: cred || 'Nano2Predict',
      anio: /Nano2Predict/.test(cred) ? '2026' : 'Sin dato',
      figura: '—',
      pmcids,
      dois: doiDe(cred),
      licTexto: lic || 'Sin dato',
      licClave: claveLicencia(lic),
      modificacion: mod ? mod[1] : (/modificad/i.test(lic) ? 'modificada' : '—'),
      usoSitio: PAGINA_DE_MODULO[txt(m.modulo)] || `Módulo ${txt(m.modulo)}`,
    });
  }
  return filas;
}

function filasDeCasosSinCredito(casos, casosUsados) {
  return casos
    .filter((k) => !casosUsados.has(k.pmcid))
    .map((k) => ({
      recurso: { titulo: sinAsteriscos(k.titulo), sub: '' },
      origenes: ['Artículo PMC'],
      autores: txt(k.credito).split(' (')[0] || 'Sin dato en el paquete',
      anio: anioDe(k.credito) || 'Sin dato',
      figura: txt(k.figura) || '—',
      pmcids: unicos([k.pmcid]),
      dois: doiDe(k.credito),
      licTexto: txt(k.licencia) || 'Sin dato',
      licClave: claveLicencia(k.licencia),
      modificacion: 'recorte y superposición de segmentación',
      usoSitio: `Visor de máscaras (segmentacion.html): ${sinAsteriscos(k.titulo)}`,
    }));
}

/* ---------- Render ---------- */
function enlace(href, texto) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = texto;
  return a;
}

function celda(tag, contenido) {
  const el = document.createElement(tag);
  if (contenido instanceof Node) el.append(contenido);
  else el.textContent = contenido;
  return el;
}

function construirFila(f) {
  const tr = document.createElement('tr');

  const th = document.createElement('th');
  th.scope = 'row';
  th.textContent = f.recurso.titulo;
  if (f.recurso.sub) {
    const s = document.createElement('span');
    s.className = 'pequeno';
    s.textContent = f.recurso.sub;
    th.append(document.createElement('br'), s);
  }
  tr.append(th);

  tr.append(celda('td', f.origenes.join(' · ')));
  tr.append(celda('td', f.autores));
  tr.append(celda('td', f.anio));
  tr.append(celda('td', f.figura));

  const ids = document.createElement('td');
  const partes = [
    ...f.pmcids.map((p) => enlace(`https://pmc.ncbi.nlm.nih.gov/articles/${p}/`, p)),
    ...f.dois.map((d) => enlace(`https://doi.org/${d}`, `doi:${d}`)),
  ];
  if (!partes.length) ids.textContent = '—';
  partes.forEach((el, i) => { if (i) ids.append(document.createElement('br')); ids.append(el); });
  tr.append(ids);

  if (f.licClave === 'CC BY 4.0') tr.append(celda('td', enlace(LICENCIA_CC_BY_40, f.licTexto.includes('4.0') ? 'CC BY 4.0' : f.licTexto)));
  else tr.append(celda('td', f.licTexto));

  tr.append(celda('td', f.modificacion));
  tr.append(celda('td', f.usoSitio));
  return tr;
}

function construirTabla(filas) {
  const contenedor = document.createElement('div');
  contenedor.className = 'tabla-contenedor';
  contenedor.setAttribute('role', 'region');
  contenedor.setAttribute('aria-label', 'Tabla de créditos (se desplaza en horizontal)');
  contenedor.tabIndex = 0;

  const tabla = document.createElement('table');
  tabla.className = 'tabla';
  const cap = document.createElement('caption');
  cap.textContent = 'Créditos de imágenes, datos y ejemplos usados en el sitio';
  tabla.append(cap);

  const cabeza = document.createElement('thead');
  const trH = document.createElement('tr');
  ['Recurso', 'Origen', 'Autores', 'Año', 'Figura o panel', 'PMCID / DOI', 'Licencia', 'Modificación', 'Dónde se usa'].forEach((t) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = t;
    trH.append(th);
  });
  cabeza.append(trH);
  tabla.append(cabeza);

  const cuerpo = document.createElement('tbody');
  const nodos = filas.map((f) => {
    const tr = construirFila(f);
    cuerpo.append(tr);
    return { tr, f };
  });
  tabla.append(cuerpo);
  contenedor.append(tabla);
  return { contenedor, nodos };
}

function llenarSelect(select, valores) {
  for (const v of valores) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = v;
    select.append(o);
  }
}

/* ---------- Inicio ---------- */
async function iniciarCreditos() {
  const zona = document.querySelector('#zona-carga');
  const conteo = document.querySelector('#conteo');
  const selLic = document.querySelector('#filtro-licencia');
  const selOrg = document.querySelector('#filtro-origen');
  try {
    const [creditos, casosDoc, manifiesto] = await Promise.all([
      cargarJSON('datos/creditos.json'),
      cargarJSON('datos/mascaras/casos.json'),
      cargarJSON('assets/img/manifiesto_imagenes.json'),
    ]);
    const casos = casosDoc.casos || [];
    const { filas: filasCreditos, casosUsados } = filasDeCreditos(creditos, casos);
    const filas = [
      ...filasCreditos,
      ...filasDeManifiesto(manifiesto),
      ...filasDeCasosSinCredito(casos, casosUsados),
    ];

    const { contenedor, nodos } = construirTabla(filas);
    llenarSelect(selLic, unicos(filas.map((f) => f.licClave)).sort());
    llenarSelect(selOrg, ORIGENES.filter((o) => filas.some((f) => f.origenes.includes(o))));

    const aplicar = () => {
      const lic = selLic.value;
      const org = selOrg.value;
      let visibles = 0;
      for (const { tr, f } of nodos) {
        const ver = (!lic || f.licClave === lic) && (!org || f.origenes.includes(org));
        tr.hidden = !ver;
        if (ver) visibles += 1;
      }
      conteo.textContent = `Mostrando ${visibles} de ${nodos.length} recursos.`;
    };
    selLic.addEventListener('change', aplicar);
    selOrg.addEventListener('change', aplicar);
    zona.replaceWith(contenedor);
    aplicar();
  } catch (e) {
    console.error('[creditos]', e);
    const err = document.createElement('div');
    err.className = 'error-carga';
    err.setAttribute('role', 'alert');
    err.textContent = `No se pudieron cargar los créditos (${e.message}). Recargue la página. Si sigue fallando, revise que existan los archivos de datos.`;
    zona.replaceWith(err);
    conteo.textContent = '';
  }
}

iniciarCreditos();
