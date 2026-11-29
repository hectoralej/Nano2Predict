# Nano2Predict

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24640600.svg)](https://doi.org/10.5281/zenodo.24640600)

**Unir lo que solemos mirar por separado: hasta dónde generalizan los modelos de nanotoxicidad, hasta dónde generalizan los modelos de visión de micrografías, y cómo se pueden enlazar.**

*A project that tests where nanotoxicity models and microscopy-vision models stop generalizing, and how the two can be linked through provenance keys, material–phase links and a per-sample record.*

> **Herramienta académica y exploratoria.** No sustituye ensayos de laboratorio ni una evaluación regulatoria.

Curso de Quimioinformática, Universidad Nacional, Costa Rica. Héctor Rojas, Carlos Abarca y Bryan Rodríguez. Investigador principal: Prof. William Zamora. Cómputo en el clúster Kabré (CeNAT).

**Sitio:** <https://hectoralej.github.io/Nano2Predict/> · predictor de toxicidad y clasificador de micrografías que corren en el navegador.

**Datos y modelos en Zenodo:** [doi:10.5281/zenodo.24640600](https://doi.org/10.5281/zenodo.24640600) · base de toxicidad CC BY / CC0 (28.126 filas), corpus de visión, descriptores de Kabré, clasificador ONNX, ensamble de toxicidad y figuras.

<p align="center">
  <img src="producto/sitio/assets/img/general/portada.png" alt="Micrografías TEM con las instancias que separa el segmentador SAM, cada una en un color." width="720">
  <br><sub>Micrografías TEM con las instancias que separa el segmentador SAM. Recortes de Nour et al. 2023 (PMC10545585), Martinez de la Torre et al. 2023 (PMC10233837), Vilamová et al. 2019 (PMC6820770) y Hudecki et al. 2017 (PMC5738967), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; superposición de máscaras: Nano2Predict.</sub>
</p>

## La idea

Un modelo de nanotoxicidad entrenado con varias filas del mismo estudio puede parecer bueno solo porque reconoce las condiciones de ese laboratorio. Un modelo de visión entrenado con micrografías SEM anotadas por especialistas puede fallar en TEM, o en una morfología con pocos ejemplos. Son dos problemas de **generalización**, y en la literatura de nanomateriales suelen tratarse en trabajos distintos.

Nano2Predict los pone en el mismo marco:

1. **Límites de los modelos de nanotoxicidad.** Se evalúan reservando artículos y composiciones completas, no filas.
2. **Límites de los modelos de visión.** Se evalúan reservando artículos y modalidades (SEM, TEM) y mirando las clases con poco soporte.
3. **Cómo se entrelazan.** Una micrografía dice cómo se ve un material; un ensayo dice qué le hace a una célula o a un organismo. Para usarlas juntas hay que saber que hablan de la **misma preparación**.

```mermaid
flowchart LR
    M["Conjunto de visión<br/>imágenes, espectros, descriptores"] --> V["Modelos de visión<br/>clase y segmentación"]
    T["Base de toxicidad<br/>28.607 filas, 74 fuentes"] --> P["Modelos de toxicidad<br/>predictor con fiabilidad"]
    K["Puente: claves de procedencia<br/>pmcid / DOI / publicación<br/>material y fase"]
    M -.-> K
    T -.-> K
    V --> F["Ficha de muestra"]
    P --> F
    K --> F
    F -. "falta: micrografía, fase y ensayo<br/>de la misma preparación" .-> X["Cadena completa<br/>(sin validar)"]
```

**Qué ya está enlazado.** Cada fila de ambas bases conserva su procedencia (artículo, depósito, licencia). Las claves permiten reconstruir particiones por artículo. El catálogo de materiales une las filas de toxicidad con descriptores calculados por fórmula y fase (20.769 de 28.607 filas tienen algún descriptor, pero a solo 44 vectores distintos, y 1.430 con enlace de confianza alta). La **ficha de muestra** del sitio muestra los dos caminos uno junto al otro.

**Qué falta.** Una muestra que reúna micrografía con escala, fase o recubrimiento y ensayo toxicológico de la misma preparación. Mientras no exista, la cadena micrografía → predicción toxicológica **nunca se validó** y la ficha solo ilustra cada módulo por separado.

## Dos conjuntos de datos, cada uno útil por sí solo

| | Conjunto de visión (imágenes y espectros) | Base de toxicidad |
|---|---|---|
| **Contiene** | Micrografías recortadas por panel con clase, algunos espectros y descriptores de morfología, tamaño y potencial zeta | Mediciones en formato largo: viabilidad in vitro, ecotoxicidad aguda, genotoxicidad y otros, con licencia por fila |
| **Tamaño** | 1.824 artículos leídos, 5.539 figuras, 8.108 paneles, 4.670 recortes con clase, 3.558 pares imagen–espectro fuertes | 28.607 filas de 74 fuentes (Zenodo, Dryad, eNanoMapper, Figshare, JRC y literatura de PMC) |
| **Sirve para** | Probar y adaptar clasificadores y segmentadores de micrografías de nanopartículas y nanoestructuras. Nació para probar un clasificador y luego se reetiquetó con el esquema NFFA-EUROPE: es el conjunto de visión del proyecto con otras anotaciones, no una base de microscopía completa | Entrenar y evaluar modelos de nanotoxicidad con particiones por artículo |
| **Estado** | Corte v0.1 con evidencia citada; etiquetas mayormente asistidas por modelos de lenguaje, sin referencia humana final | Copia de trabajo, marcada `simulacion_sin_aprobacion` en todas las filas |
| **En este repositorio** | `curation/` (incluye `measurements.csv`, ahora con la licencia de cada artículo) y los recortes con créditos en el sitio | **No se versiona completa.** Se incluyen la lista de publicaciones usadas por el predictor ([`docs/ATRIBUCION_ENTRENAMIENTO.csv`](docs/ATRIBUCION_ENTRENAMIENTO.csv)) y el libro [`docs/ATRIBUCION_Y_LICENCIAS.xlsx`](docs/ATRIBUCION_Y_LICENCIAS.xlsx) con las 74 fuentes |

Una capa intermedia, la **base de materiales** (694 entradas material × polimorfo con descriptores trazados por columna), conecta las dos por fórmula y fase.

## Qué hay aquí

| Módulo | Qué hace | Dónde |
|---|---|---|
| **Corpus y curación** | Artículos de acceso abierto, evidencia citada por código y licencias | `curation/`, `modelos/descriptores_v02/`, `modelos/flujo_figuras/` |
| **Visión: clasificador morfológico** | DINOv2 ViT-B/14 congelado y regresión logística, 7 clases del esquema NFFA-EUROPE; corre en el navegador | `producto/sitio/clasificador.html`, `producto/sitio/modelos/clasificador07/` |
| **Visión: segmentación** | Visor de máscaras de SAM precalculadas, con medidas por instancia | `producto/sitio/segmentacion.html` |
| **Predictor de toxicidad** | Ensemble (Extra Trees, Random Forest y vecinos) en el navegador, con tiers, error y fiabilidad por material y ensayo | `producto/sitio/predictor.html`, `producto/sitio/modelos/toxicidad/` |
| **Ficha de muestra** | Une la clase morfológica, la segmentación y una predicción guardada, con su procedencia | `producto/sitio/ficha.html` |
| **Física y descriptores** | Superficies de Cu con ORB y MACE; visor 3D y videos | `producto/sitio/mlip.html` |
| **Análisis inicial** | Co-ocurrencia de técnicas de caracterización | `src/`, `data/`, `figuras_coocurrencia_tecnicas/`, `README_ANALISIS_ORIGINAL.md` |
| **Atlas anterior (exploratorio, secundario)** | Explorador anterior de artículos, figuras y paneles. Funcionan la portada, figuras, construcción y modelos; la galería va sin miniaturas y la demo anterior sin su modelo | `producto/exploratorio/atlas_anterior/` |

## Verlo en tu computadora

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory producto
```

Abre <http://localhost:8000/sitio/index.html>. No abras los HTML con doble clic: las páginas cargan datos por HTTP.

**En línea:** <https://hectoralej.github.io/Nano2Predict/> (GitHub Pages; la raíz redirige al sitio, `producto/sitio/index.html`).

El Atlas anterior se conserva como sección exploratoria en `producto/exploratorio/atlas_anterior/` (<http://localhost:8000/exploratorio/atlas_anterior/index.html>). Ya no es el foco del proyecto: sus miniaturas y el modelo de su demo no se copiaron.

## Resultados y límites

La conclusión que se repite en los dos lados: **la partición realista cambia la conclusión.**

### Nanotoxicidad

| Ensayo del predictor (artículos reservados) | Modelo | Referencia simple | Con un material no visto |
|---|---|---|---|
| Viabilidad MTT 24 h, MAE en puntos (R²) | 19,8 (0,23) | 22,5 | 24,5 (R² −0,13) |
| EC50 en *Daphnia magna* 48 h, MAE en log₁₀ mg/L (R²) | 0,87 (0,47) | 1,30 | 0,99 (R² 0,31) |
| Tier de D70, κ ordinal | 0,39 | −0,30 | ≈ 0 |
| Cometa en TiO₂, MAE en % de ADN en cola | 7,65 | 6,93 | no se puede estimar |

> **De dónde salen estas cifras.** Son las del predictor publicado (`producto/sitio/datos/predictor/metricas.json`): media de Extra Trees, Random Forest y kNN, evaluada con GroupKFold por artículo. La página de toxicidad del sitio muestra además contrastes de pilotos anteriores (por ejemplo, *Daphnia* 0,962 → 0,909 y cometa 7,97 frente a 7,18), con otras cohortes, particiones y ponderaciones: no son comparables directamente con esta tabla.

- En cometa el modelo **no supera** a predecir la mediana.
- La fiabilidad depende del material: la página muestra el error de cada uno y se abstiene si no hay datos.
- Prueba externa de viabilidad: con los 2 artículos CC BY (32 dosis), MAE 10,8 frente a 12,9 de la mediana. Son muy pocos artículos.
- Los tiers usan fronteras de 1, 10 y 100 mg/L y son provisionales.

### Visión de micrografías

| Prueba del clasificador 07 | n | F1 macro (IC 95 %) |
|---|---|---|
| NFFA–SEM, prueba interna, diez clases | 4.227 imágenes | 0,937 |
| NFFA directo a TEM propio | 519 paneles, 223 artículos | 0,186 |
| NFFA directo a SEM propio | 419 paneles, 156 artículos | 0,306 [0,240; 0,362] |
| TEM propio, reserva por artículo | 519 paneles, 223 artículos | 0,369 [0,265; 0,429] |
| SEM propio, reserva por artículo | 419 paneles, 156 artículos | 0,619 [0,500; 0,686] |
| Todas las modalidades, ajuste propio | 1.058 paneles, 351 artículos | 0,424 [0,352; 0,477] |

- En TEM, ajustar con datos propios mejora al transferir directo desde NFFA en +0,183 [0,103; 0,248].
- El error se concentra en clases con poco soporte.
- Una parte de las etiquetas propias fue asistida por modelos de lenguaje y falta la referencia humana.
- **Segmentación:** SAM propuso 1.187 regiones y Fiji 588 objetos sobre los mismos 12 paneles de partículas. Las referencias son provisionales y esperan confirmación humana.

### Física y descriptores

Con Quantum ESPRESSO en Kabré, ninguna fracción HSE evaluada pasó la prueba conjunta para ZnO y anatasa. ORB y MACE relajaron losas en 766 combinaciones de entrada, cara y espesor. Estos descriptores no mejoraron de forma clara la predicción frente a un comparador que ya incluye el contexto.

### Límites generales

- La base de toxicidad es una **copia de trabajo**.
- No hay todavía una muestra que enlace micrografía, nanoforma y ensayo.
- Las etiquetas de entrenamiento del clasificador fueron en su mayoría asistidas por modelos de lenguaje.

## Galería

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="producto/sitio/assets/img/base/base_sankey_articulo_recorte.png" alt="Diagrama de flujo desde 5.539 figuras clasificadas hasta 4.670 recortes que entran al modelo." width="100%">
      <br><b>Del artículo al recorte.</b> Curación del conjunto de visión: de 5.539 figuras clasificadas a 4.670 recortes con clase.
    </td>
    <td width="50%" valign="top">
      <img src="producto/sitio/assets/img/tox/tox_lomo_por_material.png" alt="Cambio en la pérdida por material al dejar cada material fuera; Au y Se empeoran." width="100%">
      <br><b>Error por material nuevo (ecotoxicidad).</b> Cambio en la pérdida al añadir el estado de oxidación, dejando fuera cada material (12 con más series). Casi todos mejoran; Au (+0,66) y Se (+0,42) empeoran: el oro es inerte y hace falta un descriptor de disolución.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="producto/sitio/assets/img/vision/vision_f1_macro_tecnica_brazo.png" alt="F1 macro por técnica (TEM, SEM, HRTEM, TEM negstain y todas) para cuatro brazos de entrenamiento." width="100%">
      <br><b>Clasificador morfológico por técnica.</b> F1 macro con artículos reservados: ajustar con recortes propios mejora, pero TEM sigue siendo modesto.
    </td>
    <td width="50%" valign="top">
      <img src="producto/sitio/assets/img/segmentacion/segmentacion_fibra_tem_sam_id3.png" alt="Fibra TEM: micrografía original, propuestas automáticas de SAM y la instancia seleccionada." width="100%">
      <br><b>Segmentación con SAM.</b> De la micrografía TEM a la instancia de la fibra. Micrografía de Vilamová et al. 2019 (PMC6820770), <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="producto/sitio/assets/img/mlip/mlip_cu111_3d_mace.png" alt="Losa de Cu(111) de 144 átomos con un átomo adsorbido, relajada con MACE." width="100%">
      <br><b>Superficie de Cu(111) relajada con MACE.</b> Potenciales interatómicos universales (ORB y MACE) para energías superficiales, calculados en Kabré.
    </td>
    <td width="50%" valign="top">
      <b>Más figuras</b>
      <ul>
        <li>Co-ocurrencia de técnicas: <a href="figuras_coocurrencia_tecnicas/"><code>figuras_coocurrencia_tecnicas/</code></a></li>
        <li>Flujo de curación y modelos: <a href="figuras_curacion_y_modelos/"><code>figuras_curacion_y_modelos/</code></a></li>
        <li>Todas las del sitio, con sus datos y créditos: <a href="https://hectoralej.github.io/Nano2Predict/">el sitio del proyecto</a></li>
      </ul>
    </td>
  </tr>
</table>

## Reproducir

- **Análisis inicial:** `README_ANALISIS_ORIGINAL.md`. En `config/families.yaml` y en los scripts de descarga hay que poner un correo de contacto propio.
- **Predictor:** `producto/sitio/modelos/toxicidad/entrenar.py` necesita los paquetes de datos del equipo, que no se versionan aquí. `node verificar.mjs` comprueba que el navegador reproduce a Python.
- **Alcance de la reproducción:** `curation/` y `modelos/` leen carpetas de trabajo (`curation/work/`, `producto/imagenes/`) que no se versionan. Desde este repositorio se puede auditar el corpus y la atribución, reproducir el predictor con sus paquetes de datos y probar el sitio, pero no regenerar todo desde cero.
- **Copia publicable:** `scripts/publicar_pages.py` prepara una carpeta local con una lista blanca de recursos. Requiere la ruta de la base completa en la variable `N2P_CSV_BASE` para comprobar que no se cuele ninguna fila NC. No ejecuta git.

## Datos, licencias y atribución

- **Licencias del proyecto.** El código y los modelos de IA propios (la cabeza logística del clasificador 07 y el ensamble de toxicidad) usan [MIT](LICENSE). El ONNX derivado de DINOv2 conserva Apache-2.0 con su aviso. Los datos propios (anotaciones, tablas curadas y la base de toxicidad compilada) usan [CC BY 4.0](LICENSE-DATA.md), con excepciones: las filas con fuente no comercial (incluidas las de depósitos CC BY cuyo artículo original es NC), las imágenes de terceros, que conservan su licencia, y las micrografías de péptidos del Prof. Zamora, que son preliminares y quedan aparte. Los modelos, datos y bibliotecas de terceros conservan sus licencias. Qué cubre exactamente la licencia MIT está en [`LICENSE-ALCANCE.md`](LICENSE-ALCANCE.md). El inventario está en [`docs/LICENCIAS_Y_COMPONENTES.md`](docs/LICENCIAS_Y_COMPONENTES.md).
- **Predictor.** Se ajustó con filas de depósitos CC BY 4.0. Las 241 publicaciones usadas están en [`docs/ATRIBUCION_ENTRENAMIENTO.csv`](docs/ATRIBUCION_ENTRENAMIENTO.csv), con el artículo (si se pudo identificar), el depósito de datos y la licencia de ambos. En 22 de las 241, el artículo original tiene cláusula no comercial; los datos vienen del depósito CC BY y no se redistribuye texto ni figuras de esos artículos.
- **Corpus curado de nanoportadores** (`curation/measurements.csv`, 2.588 mediciones). Cada fila trae ahora la licencia de su artículo, consultada en Europe PMC: 181 artículos, 127 CC BY y 54 con cláusula NC. Las 742 mediciones de los artículos NC conservan valores y condiciones; la cita textual se retiró en todas. Las filas se pueden filtrar por `licencia_clase`.
- **Imágenes.** Las micrografías de artículos que se redistribuyen proceden de artículos CC BY o CC0 según los inventarios del proyecto. Los créditos están en `producto/sitio/creditos.html` y `producto/sitio/datos/creditos.json`.
- **No todo el repositorio procede de CC BY.** El análisis inicial de co-ocurrencia y su repositorio curado incluyen además artículos NC y ND. Algunas cifras y figuras históricas se calcularon con filas que incluyen artículos NC. De esos artículos, `data/articles.csv` y `data/articles_all.csv` redistribuyen solo metadatos bibliográficos (identificadores, título, revista, licencia) y las banderas de técnicas detectadas; no se redistribuye su texto: las citas textuales de `data/evidence.csv` y `curation/measurements.csv` se retiraron. La licencia de `data/` está en [`LICENSE-DATA.md`](LICENSE-DATA.md).
- **Lectura humana.** El libro [`docs/ATRIBUCION_Y_LICENCIAS.xlsx`](docs/ATRIBUCION_Y_LICENCIAS.xlsx) reúne la atribución del predictor, las 74 fuentes de toxicidad, los 181 artículos del corpus curado y las mediciones con su licencia.
- Los datos de péptidos del laboratorio del Prof. Zamora son internos: no están en este repositorio y no se difunden sin su permiso escrito.

## Cómo citar

Si usa los datos o los modelos, cite el registro de Zenodo:

> Rojas Valdes, H. A., Rodriguez Zamora, B., & Abarca Ureña, J. C. (2026). *Nano2Predict: datos, modelos y figuras* (v1.0) [Data set]. Zenodo. <https://doi.org/10.5281/zenodo.24640600>

Si reutiliza una imagen o una fila de terceros, cite también su fuente original, que figura en los índices y archivos de atribución.

## Procedencia de este repositorio

Se compiló a partir del repositorio de trabajo del curso (`nanotech-technique-cooccurrence`, privado), que conserva el historial completo. Aquí el historial empieza de cero. Quedaron fuera los intermedios de trabajo, las notas internas, las direcciones de correo de terceros y las rutas locales.
