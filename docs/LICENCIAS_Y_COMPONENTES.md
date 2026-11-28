# Licencias y componentes de terceros

**Inventario técnico, no asesoría legal.**

Consultas del 25 de noviembre de 2026, salvo indicación. El informe histórico completo, con todas las evidencias, no se versiona en este repositorio. Esta tabla resume lo necesario para usar y reportar cada componente. Lo que no se pudo confirmar figura como «sin verificar».

## Componentes

| Componente | Licencia | De dónde sale | ¿Se redistribuye aquí? | Nota |
|---|---|---|---|---|
| DINOv2 ViT-B/14 (código y pesos) | Apache-2.0 | [repositorio de Meta](https://github.com/facebookresearch/dinov2): «DINOv2 code and model weights are released under the Apache License 2.0.» Pesos `timm/vit_base_patch14_dinov2.lvd142m`, ficha de [Hugging Face](https://huggingface.co/timm/vit_base_patch14_dinov2.lvd142m) con apache-2.0 | Solo como obra derivada: `clasificador07_web.onnx` | Se entrega con `LICENSE-DINOv2.txt` y `NOTICE.txt`, que marca la modificación. No se abrió una licencia propia del conjunto LVD-142M |
| Segment Anything (SAM v1) | Apache-2.0 | [README oficial](https://github.com/facebookresearch/segment-anything): «The model is licensed under the Apache 2.0 license» | No: solo se distribuyen máscaras calculadas | Pesos citados por nombre (`sam_vit_b_01ec64.pth`) y huella en el artículo |
| micro-SAM | MIT | [LICENSE](https://github.com/computational-cell-analytics/micro-sam/blob/master/LICENSE) | No | Solo se usó para calcular máscaras |
| onnxruntime-web 1.30.0 | MIT | `LICENSE.txt` incluido en el paquete; la consulta en línea del LICENSE falló (404) y una búsqueda confirmó MIT | Sí: `producto/sitio/assets/vendor/onnxruntime-web/` | Lleva su `LICENSE.txt` |
| mendeleev | MIT | [LICENSE](https://github.com/lmmentel/mendeleev/blob/master/LICENSE) | No | Fuente de propiedades elementales usadas en descriptores |
| NFFA-EUROPE SEM | CC BY («Creative Commons Attribution (CC-BY)») | Registro del conjunto en [B2SHARE / DataCite](https://doi.org/10.23728/b2share.80df8606fcdb4b2bae1656f0dc6db8ba); el artículo asociado es CC BY 4.0 | No se distribuyen sus imágenes | El registro no indica versión de la licencia: no se escribe «4.0» para el conjunto |
| Tran et al. 2016 (energías superficiales) y Kim et al. 2020 (gaps HSE06) | CC BY 4.0 (artículos, según Crossref) | [Crossref](https://api.crossref.org/works/10.1038/sdata.2016.80), [Crossref](https://api.crossref.org/works/10.1038/s41597-020-00723-8) | Solo figuras con valores, con atribución | Los registros de datos en repositorios no se abrieron |
| JARVIS-DFT (`jdft_3d`) | CC BY 4.0 en el registro de Figshare (DataCite) | [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.6815699) | No: el predictor no redistribuye sus valores | Los términos de `jarvis.nist.gov` no se pudieron verificar; NIST pide: «Please explicitly acknowledge the National Institute of Standards and Technology» |
| Materials Project | CC BY 4.0 según extractos de buscador | [Términos](https://next-gen.materialsproject.org/about/terms) | No | **Sin verificar:** los términos respondieron 403 y 503 al agente. El catálogo del equipo anota que piden contactarlos antes de redistribuir datos reempaquetados. GNoME es CC BY-NC |
| PHREEQC y `llnl.dat` | Aviso de derechos de usuario del USGS | [Aviso](https://water.usgs.gov/water-resources/software/PHREEQC/Phreeqc_UserRightsNotice.txt): «You may, without any fee or cost, use, copy, modify, or distribute this software.» | No se distribuye el archivo | Los términos originales de `llnl.dat` (datos termodinámicos de LLNL) no se leyeron: duda abierta. Los resultados propios se publican con atribución |
| PubChem (tabla periódica) | Sin restricción propia de NCBI | [Políticas de NCBI](https://www.ncbi.nlm.nih.gov/home/about/policies/) | No | Terceros podrían reclamar derechos sobre contenidos concretos |
| ORB v3 (`orb-v3-conservative-inf-omat`, orb-models 0.7.0) | Apache-2.0 (código y pesos) | [orb-models](https://github.com/orbital-materials/orb-models): README «Orb models are licensed under Apache 2.0» y `pyproject.toml`; licencia del checkpoint también declarada en el YAML de [Matbench Discovery](https://github.com/janosh/matbench-discovery/tree/main/models). Verificado el 2026-11-14 | No: solo se publican resultados (energías superficiales, losas, videos) | Pesos citados por nombre (`orb-v3-conservative-inf-omat-20250404.ckpt`) |
| MACE-MPA-0 (medium, mace-torch 0.3.17) | MIT (código y pesos) | [ACEsuit/mace](https://github.com/ACEsuit/mace) (`LICENSE.md`, MIT) y [mace-foundations](https://github.com/ACEsuit/mace-foundations); licencia del checkpoint declarada en el YAML de Matbench Discovery. Verificado el 2026-11-14 | No: solo resultados | Pesos citados por nombre (`mace-mpa-0-medium.model`). No se usaron MACE-OMAT-0 ni otros modelos con licencia ASL |
| `t0m-R/vit-sem-classification` (brazo e del clasificador) | **Sin verificar** | Hugging Face | No | Sin huella registrada ni licencia comprobada |
| Micrografías de artículos | CC BY o CC0 | Metadatos de Europe PMC guardados en los inventarios | Sí, con crédito por panel | Créditos en `producto/sitio/creditos.html`. No se revisó el pie de cada figura en busca de material de terceros |
| Artículos NC o ND (por ejemplo, el de Suthar et al., CC BY-NC-ND 4.0) | NC o NC-ND | Crossref y Europe PMC | **No:** ni texto ni figuras ni filas con su cita | En el corpus curado se retiró la cita textual de esos artículos |
| Micrografías de péptidos del laboratorio del Prof. Zamora | Datos internos, sin permiso documentado | — | **No** | Requieren su permiso escrito para cualquier difusión |

## Datos del proyecto

- **Predictor:** las filas usadas vienen de depósitos CC BY 4.0. En 22 de las 241 publicaciones el artículo original tiene cláusula NC. El detalle por publicación está en [`ATRIBUCION_ENTRENAMIENTO.csv`](ATRIBUCION_ENTRENAMIENTO.csv).
- **Corpus curado:** `curation/measurements.csv` trae la licencia del artículo en cada fila. De 181 artículos, 127 son CC BY y 54 tienen cláusula NC.
- **Fuentes de toxicidad:** las 74 fuentes y su verificación están en [`ATRIBUCION_Y_LICENCIAS.xlsx`](ATRIBUCION_Y_LICENCIAS.xlsx).
- **Licencia del proyecto:** MIT para el código y los modelos de IA propios ([`LICENSE`](../LICENSE)); CC BY 4.0 para los datos propios ([`LICENSE-DATA.md`](../LICENSE-DATA.md)), sin cubrir filas con fuente NC, imágenes de terceros ni las micrografías de péptidos del Prof. Zamora, que quedan aparte y son preliminares. El ONNX derivado de DINOv2 sigue bajo Apache-2.0.

## Cómo reportar las licencias

- **Código y modelos propios:** MIT. **Datos propios:** CC BY 4.0, con las excepciones de `LICENSE-DATA.md`.
- **Pesos de terceros que solo se referencian** (SAM, ORB, MACE y similares): basta nombrarlos con su fuente, su licencia y su huella, como hace el artículo.
- **OpenRAIL-M:** las licencias de esta familia traen restricciones de uso que hay que trasladar a quien reciba los pesos si se redistribuyen. No obligan a subir nada a Hugging Face; si solo se referencia el modelo, se declara en esta tabla. Lee el texto exacto de cada licencia antes de redistribuir.
- **Obras derivadas** (como el ONNX): se entregan con la licencia original, un aviso y la indicación de que se modificaron.
- **Zenodo:** da un DOI citable a una versión del código y a los datos agregados propios. Conviene elegir la licencia del depósito después de revisar las de las fuentes.
- **Si piden las licencias:** repórtalas tal como son, con esta tabla, incluyendo lo que está sin verificar.
