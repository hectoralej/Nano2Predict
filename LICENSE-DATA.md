# Licencia de los datos del proyecto

**Resumen:** el código y los modelos propios usan MIT (ver `LICENSE`). Las contribuciones propias del equipo a los conjuntos de datos (anotaciones, tablas curadas, armonización y compilación) se publican bajo **Creative Commons Atribución 4.0 Internacional (CC BY 4.0)**: <https://creativecommons.org/licenses/by/4.0/legalcode.es>.

Esto es un inventario técnico, no asesoría legal. CC BY 4.0 solo puede cubrir lo que el equipo puede licenciar. Lo demás conserva su licencia.

## Qué cubre

- Las anotaciones del conjunto de visión (clases con el esquema NFFA-EUROPE asignadas por el equipo, recortes y metadatos de panel).
- Las tablas curadas del corpus de nanoportadores: `curation/ext_*.csv`, `curation/articles_curated.csv` y las filas de `curation/measurements.csv` cuyo artículo es CC BY o CC0 (columna `licencia_clase` = «Permitida (CC BY / CC0)»).
- La armonización y compilación de la base de toxicidad, en las filas cuya fuente es CC BY o CC0.
- Los listados de atribución (`docs/ATRIBUCION_ENTRENAMIENTO.csv`, `docs/ATRIBUCION_Y_LICENCIAS.xlsx`).
- Las tablas del análisis inicial de co-ocurrencia en `data/` (por ejemplo `articles.csv`, `articles_all.csv`, `evidence.csv`, `pairs*.csv`, `ids/`): son metadatos bibliográficos (identificadores, título, revista, licencia), banderas de técnicas detectadas por el equipo y estadísticos derivados. Incluyen artículos de cualquier licencia, también NC y ND, porque los metadatos y las banderas no reproducen el texto del artículo. Las citas textuales de artículos que no son CC BY o CC0 se retiraron de `data/evidence.csv`.

## Qué no cubre

1. **Filas con fuente no comercial.** Conservan los términos de su fuente y no se redistribuyen con esta licencia:
   - 95 filas CC BY-NC-SA 4.0 de la base de toxicidad (volúmenes de eNanoMapper);
   - 3 filas con licencia doble (artículo NC, depósito CC BY 4.0), que se tratan como NC mientras no se aclare;
   - 742 mediciones de `curation/measurements.csv` de 54 artículos CC BY-NC o CC BY-NC-ND (`licencia_clase` = «Restringida (NC)»). Los valores y las condiciones son hechos extraídos, y se retiró la cita textual.
   - 383 filas de la base de toxicidad (284 elegibles) que vienen de depósitos CC BY 4.0 pero cuyo artículo original es NC: 22 publicaciones, identificables con `licencia_articulo` que empieza por «CC BY-NC» en `docs/ATRIBUCION_ENTRENAMIENTO.csv`. Mientras no se aclare con los autores, quedan fuera de esta concesión.
2. **Imágenes y figuras de terceros.** Cada micrografía conserva la licencia de su artículo (CC BY o CC0 según los inventarios) y se acredita por panel en `producto/sitio/creditos.html` y `producto/sitio/datos/creditos.json`. Este repositorio no las relicencia.
3. **Los depósitos de origen** (Zenodo, Dryad, Figshare, eNanoMapper, JRC y artículos de PMC) conservan su propia licencia y su atribución. La lista está en `docs/ATRIBUCION_Y_LICENCIAS.xlsx`. En 22 de las 241 publicaciones del predictor el artículo original es NC y en 159 su licencia no se pudo determinar con los registros consultados: ver `licencia_articulo` en `docs/ATRIBUCION_ENTRENAMIENTO.csv`.
4. **Modelos y datos de terceros** (DINOv2, SAM, NFFA-EUROPE SEM, JARVIS-DFT, Materials Project y otros): ver `docs/LICENCIAS_Y_COMPONENTES.md`.
5. **Texto de los artículos.** Ningún archivo de `data/` ni de `curation/` concede derechos sobre el texto, las figuras o las tablas de los artículos analizados; solo se redistribuyen metadatos, banderas y valores extraídos.
6. **Micrografías de péptidos del Prof. William Zamora.** Son datos internos y preliminares. No están en este repositorio, no se concede licencia sobre ellos y su difusión requiere su permiso escrito.

## Cómo atribuir

Cita el artículo del proyecto cuando esté publicado y el repositorio: «Nano2Predict, Rojas H., Abarca C., Rodríguez B., Universidad Nacional de Costa Rica, 2026. https://github.com/hectoralej/Nano2Predict». Si reutilizas una imagen o una fila, conserva también el crédito de su fuente original.
