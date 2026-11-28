/* Página Segmentación (Visión). Monta el visor de máscaras precalculadas.
   La ruta de casos se resuelve respecto a la página (document.baseURI). */
import { montarVisor } from '../../componentes/visor_mascaras.js';

const contenedor = document.getElementById('visor-mascaras');
if (contenedor) {
  montarVisor(contenedor, { casos: 'datos/mascaras/casos.json' })
    .catch((e) => console.warn('[segmentacion] visor no disponible:', e.message));
}
