// Comprueba que el evaluador JavaScript reproduce a scikit-learn en 50 filas por endpoint.
// Uso: node verificar.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { predecirVector } from '../../componentes/inferencia_tox.js';

const leer = (r) => JSON.parse(readFileSync(new URL(r, import.meta.url), 'utf8'));
const resumen = [];
for (const caso of leer('./verificacion_casos.json')) {
  const modelo = leer(`../../datos/predictor/${caso.endpoint}.json`);
  const difs = caso.x.map((x, i) => {
    const js = predecirVector(modelo, x).valor;
    const py = caso.python[i];
    return Array.isArray(py) ? Math.max(...py.map((v, k) => Math.abs(v - js[k]))) : Math.abs(py - js);
  });
  const fila = { endpoint: caso.endpoint, n: difs.length, max: Math.max(...difs), media: difs.reduce((a, b) => a + b, 0) / difs.length,
    exactas: difs.filter((d) => d < 1e-9).length };
  resumen.push(fila);
  console.log(fila);
}
writeFileSync(new URL('./verificacion_js.json', import.meta.url), JSON.stringify(resumen, null, 1));
