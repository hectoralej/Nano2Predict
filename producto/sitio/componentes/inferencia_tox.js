// Evaluador en el navegador del ensemble (Extra Trees + Random Forest + kNN) exportado por modelos/toxicidad/entrenar.py.
// Funciones puras: no usan el DOM, para poder verificarlas con Node.

const NIVELES = ['Baja', 'Media', 'Alta'];

export function hojaDe(arbol, x) {
  let i = 0;
  // scikit-learn compara la variable en float32 contra el umbral.
  while (arbol.izquierda[i] !== -1) {
    i = Math.fround(x[arbol.variable[i]]) <= arbol.umbral[i] ? arbol.izquierda[i] : arbol.derecha[i];
  }
  return arbol.valor[i];
}

export function distancias(matriz, x) {
  return matriz.map((fila, i) => {
    let d = 0;
    for (let j = 0; j < fila.length; j++) d += (fila[j] - x[j]) ** 2;
    return [Math.sqrt(d), i];
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Predice sobre un vector ya transformado. Devuelve un número (regresión) o 4 probabilidades (tiers). */
export function predecirVector(modelo, x) {
  const clas = modelo.tipo === 'clasificacion';
  const suma = (a, b, w = 1) => (clas ? a.map((v, k) => v + w * b[k]) : a + w * b);
  const cero = () => (clas ? [0, 0, 0, 0] : 0);
  const miembros = modelo.bosques.map((bosque) => {
    let acc = cero();
    for (const arbol of bosque) acc = suma(acc, hojaDe(arbol, x));
    return clas ? acc.map((v) => v / bosque.length) : acc / bosque.length;
  });
  const orden = distancias(modelo.knn.x, x);
  const corte = orden[modelo.knn.k - 1][0] + 1e-9;
  const vecinos = orden.filter(([d]) => d <= corte); // incluye todos los empates
  const exactos = orden.filter(([d]) => d <= 1e-9);
  const usados = exactos.length ? exactos : vecinos;
  let acc = cero(), total = 0;
  for (const [d, i] of usados) {
    const w = exactos.length ? 1 : 1 / d;
    const y = modelo.knn.y[i];
    acc = suma(acc, clas ? [1, 2, 3, 4].map((c) => (c === y ? 1 : 0)) : y, w);
    total += w;
  }
  miembros.push(clas ? acc.map((v) => v / total) : acc / total);
  let fin = cero();
  miembros.forEach((m, i) => { fin = suma(fin, m, modelo.pesos[i]); });
  return { valor: fin, miembros };
}

export function codificar(transformacion, fila) {
  const v = transformacion.numericas.map((c) => Number(fila[c]));
  for (const [campo, niveles] of Object.entries(transformacion.categoricas)) {
    const actual = fila[campo] ?? 'sin_dato';
    for (const n of niveles) v.push(n === String(actual) ? 1 : 0);
  }
  return v.map((u, i) => (u - transformacion.media[i]) / transformacion.escala[i]);
}

export const tierPotencia = (mgL) => 1 + (mgL > 1) + (mgL > 10) + (mgL > 100);
export const TIERS = [
  null,
  { nivel: 1, rango: '≤ 1 mg/L', texto: 'potencia muy alta' },
  { nivel: 2, rango: '1–10 mg/L', texto: 'potencia alta' },
  { nivel: 3, rango: '10–100 mg/L', texto: 'potencia moderada' },
  { nivel: 4, rango: '> 100 mg/L', texto: 'potencia baja' },
];

export function normalizarMaterial(texto, catalogo) {
  const limpio = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))).toLowerCase().trim().replace(/\s+/g, ' ');
  const q = limpio(texto);
  if (!q) return null;
  return catalogo.find((m) => limpio(m.composicion) === q)
    || catalogo.find((m) => (m.nombres || []).some((n) => limpio(n) === q))
    || catalogo.find((m) => q === `${limpio(m.composicion)} metalica` || q === `${limpio(m.composicion)} metalico` || q === `nano ${limpio(m.composicion)}`)
    || null;
}

const coma = (v) => String(v).replace('.', ',');
const bajar = (nivel, pasos = 1) => NIVELES[Math.max(0, NIVELES.indexOf(nivel) - pasos)];

/** Calcula un endpoint para un material. `cond`: { dosis, tiempo, linea, oxidacion }. */
export function evaluarEndpoint(clave, material, cond, modelo, meta) {
  const soporte = material.endpoints[clave];
  const base = { clave, nombre: meta.nombre, unidad: meta.unidad, soporte };
  const no = (motivos) => ({ ...base, predecible: false, fiabilidad: 'No predecible', motivos });
  if (!soporte || !soporte.soporte) return no(soporte?.motivos || ['Sin datos de entrenamiento de esta composición.']);
  const motivos = [...soporte.motivos];
  let fiab = soporte.fiabilidad;
  const necesitaDosis = meta.variables.numericas.includes('log_dosis');
  const necesitaTiempo = meta.variables.numericas.includes('log_tiempo');
  if (necesitaDosis && !(Number.isFinite(cond.dosis) && cond.dosis > 0)) return no(['Escribe una dosis mayor que cero (mg/L) para calcular este endpoint.']);
  const tiempo = Number.isFinite(cond.tiempo) && cond.tiempo > 0 ? cond.tiempo : null;
  if (necesitaTiempo && !tiempo) return no(['Escribe el tiempo de exposición (h) para calcular este endpoint.']);
  if (clave === 'mtt' && tiempo && tiempo !== 24) return no(['El modelo de viabilidad solo cubre 24 h.']);
  if (clave === 'ecotox' && tiempo && tiempo !== 48) return no(['El modelo ecotoxicológico solo cubre 48 h.']);

  const fila = { ...material.vector, material_grupo: material.composicion };
  const oxRef = material.vector.oxidacion;
  if (cond.oxidacion != null && Number.isFinite(cond.oxidacion) && Math.abs(cond.oxidacion) > 8) {
    return no(['El estado de oxidación debe estar entre −8 y +8.']);
  }
  if (cond.oxidacion != null && Number.isFinite(cond.oxidacion) && meta.variables.numericas.includes('oxidacion')) {
    fila.oxidacion = cond.oxidacion;
    if (Math.abs(cond.oxidacion - oxRef) > 1e-6) {
      fiab = 'Baja';
      motivos.push('Cambiaste el estado de oxidación respecto de la fórmula: es un escenario hipotético sin validación.');
    }
  }
  if (meta.variables.numericas.some((c) => c !== 'log_dosis' && c !== 'log_tiempo' && !Number.isFinite(fila[c]))) {
    return no(['Faltan descriptores de esta composición.']);
  }
  if (necesitaDosis) {
    fila.log_dosis = Math.log1p(cond.dosis);
    if (soporte.dosis && (cond.dosis < soporte.dosis[0] || cond.dosis > soporte.dosis[1])) {
      fiab = 'Baja';
      motivos.push(`La dosis está fuera del rango estudiado para este material (${coma(soporte.dosis[0])}–${coma(soporte.dosis[1])} mg/L).`);
    }
  }
  if (necesitaTiempo) {
    fila.log_tiempo = Math.log1p(tiempo);
    if (soporte.tiempo && (tiempo < soporte.tiempo[0] || tiempo > soporte.tiempo[1])) {
      fiab = 'Baja';
      motivos.push(`El tiempo está fuera del rango estudiado para este material (${coma(soporte.tiempo[0])}–${coma(soporte.tiempo[1])} h).`);
    }
  }
  if (meta.variables.categoricas.includes('linea')) {
    const lineas = modelo.transformacion.categoricas.linea || [];
    const linea = String(cond.linea || '').trim().toLowerCase();
    fila.linea = linea || 'sin_dato';
    if (!linea) motivos.push('Sin línea celular: la predicción no se ajusta a ningún tipo celular concreto.');
    else if (!lineas.includes(linea)) { fiab = bajar(fiab); motivos.push(`La línea «${linea}» no está en el ajuste.`); }
    else if (!(soporte.organismos || []).includes(linea)) { fiab = bajar(fiab); motivos.push(`No hay datos de este material en la línea «${linea}».`); }
  }

  const x = codificar(modelo.transformacion, fila);
  const { valor, miembros } = predecirVector(modelo, x);
  const cercana = distancias(modelo.knn.x, x)[0][0];
  const percentil = modelo.distancias_entrenamiento.filter((d) => d < cercana - 1e-9).length / modelo.distancias_entrenamiento.length;
  if (percentil > 0.95) { fiab = bajar(fiab); motivos.push('La combinación pedida está lejos de los datos de ajuste (más que el 95 % de ellos).'); }

  const out = { ...base, predecible: true, fiabilidad: fiab, motivos, percentil };
  if (modelo.tipo === 'clasificacion') {
    const mejor = valor.indexOf(Math.max(...valor)) + 1;
    Object.assign(out, { probabilidades: valor, tier: TIERS[mejor] });
  } else {
    let v = valor;
    if (clave !== 'ecotox') v = Math.min(120, Math.max(0, v));
    const r = modelo.intervalo?.radio;
    out.valor = v;
    out.desacuerdo = [Math.min(...miembros), Math.max(...miembros)];
    if (r != null) out.banda = clave === 'ecotox' ? [v - r, v + r] : [Math.max(0, v - r), Math.min(120, v + r)];
    if (clave === 'ecotox') { out.mgL = 10 ** v; out.tier = TIERS[tierPotencia(out.mgL)]; if (out.banda) out.tiersBanda = out.banda.map((b) => tierPotencia(10 ** b)); }
    if (clave === 'mtt') out.citotoxico = v < 70;
  }
  return out;
}

/** Curva predicha de viabilidad frente a dosis dentro del rango estudiado para el material. */
export function curvaDosis(material, cond, modelo, meta, puntos = 48) {
  const s = material.endpoints.mtt;
  if (!s?.soporte || !s.dosis) return [];
  const [a, b] = [Math.max(s.dosis[0], 0.01), s.dosis[1]];
  if (!(b > a)) return [];
  const rejilla = Array.from({ length: puntos }, (_, i) => a * (b / a) ** (i / (puntos - 1)));
  if (cond.dosis >= a && cond.dosis <= b) rejilla.push(cond.dosis);
  return rejilla.sort((p, q) => p - q).map((dosis) => {
    const r = evaluarEndpoint('mtt', material, { ...cond, dosis }, modelo, meta);
    return r.predecible ? [dosis, r.valor] : null;
  }).filter(Boolean);
}
