"""Selecciona, optimiza y copia las figuras y videos del sitio Nano2Predict.

Uso: python optimizar.py
Lee el compendio (solo lectura), escribe en assets/img/<modulo>/, assets/video/
y assets/img/manifiesto_imagenes.json.

Por cada raster: <modulo>_<slug>-1600.webp, <modulo>_<slug>-800.webp (calidad 82,
sin agrandar) y <modulo>_<slug>.png de respaldo (<= 1600 px).
Los SVG se copian tal cual.
"""
import csv
import json
import os
import shutil

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
COMP = os.environ.get("NANO2PREDICT_COMPENDIO", os.path.join(HERE, "compendio"))
ORIG = {
    "A": os.path.join(COMP, "A_tox_mlip"),
    "B": os.path.join(COMP, "B_vision"),
    "C": os.path.join(COMP, "C_corpus_base"),
}
CATALOGO = {
    "A": os.path.join(COMP, "A_tox_mlip", "CATALOGO_A.csv"),
    "B": os.path.join(COMP, "B_vision", "CATALOGO_B.csv"),
    "C": os.path.join(COMP, "C_corpus_base", "CATALOGO_C.csv"),
}
IMG_DIR = HERE
VID_DIR = os.path.join(os.path.dirname(HERE), "video")
MANIFEST = os.path.join(HERE, "manifiesto_imagenes.json")

PROPIO = "Nano2Predict"
LIC_PROPIO = "Propia del equipo (Nano2Predict)"
NFFA_NOTA = " Datos de NFFA-EUROPE (CC BY 4.0)."
CREDITO_FIBRAS = ("Nano2Predict; micrografías: Vilamová et al. 2019 (PMC6820770, CC BY 4.0); "
                  "ACS Omega 2023 (PMC10233837, CC BY 4.0)")
LIC_FIBRAS = "Máscaras propias; micrografías CC BY 4.0 de sus artículos, modificadas (recorte y anotación)"

# (modulo, slug, origen 'A'|'B'|'C', ruta relativa al origen, alt, pie, credito, licencia)
IMAGENES = [
    # base (corpus y curación, fase 1 y 2)
    ("base", "cooc_fig1_matriz_p_b_dado_a", "C", "figuras/corpus_tecnicas/cooc__fig1_matriz_P_B_dado_A.png",
     "Matriz de probabilidad P(B|A) de co-ocurrencia entre técnicas de caracterización, por familia de nanomateriales.",
     "Probabilidad condicional de cada técnica dado otra, por familia. Corpus de 2.025 artículos en alcance.",
     PROPIO, LIC_PROPIO),
    ("base", "cooc_fig2_divergente_lift_logor", "C", "figuras/corpus_tecnicas/cooc__fig2_divergente_lift_logOR.png",
     "Gráfico divergente de lift y log OR de Mantel-Haenszel para pares de técnicas, con corrección FDR.",
     "Asociaciones entre pares de técnicas: lift y odds ratio de Mantel-Haenszel con FDR.",
     PROPIO, LIC_PROPIO),
    ("base", "cooc_fig3_red_tecnicas", "C", "figuras/corpus_tecnicas/cooc__fig3_red_de_tecnicas.png",
     "Red de técnicas de caracterización con aristas según la asociación phi entre ellas.",
     "Red de co-ocurrencia de técnicas, con aristas por coeficiente phi.",
     PROPIO, LIC_PROPIO),
    ("base", "cooc_fig6_fila_em", "C", "figuras/corpus_tecnicas/cooc__fig6_fila_EM_para_la_base.png",
     "Técnicas que acompañan a la micrografía electrónica en el corpus, con prevalencias.",
     "Qué técnicas acompañan a la micrografía electrónica: criterio para la fila EM de la base.",
     PROPIO, LIC_PROPIO),
    ("base", "flujo_curacion_figuras_es", "C", "figuras/flujo_proyecto/figuras__flujo_calidad_figuras_es.png",
     "Diagrama del flujo de curación de figuras, desde la clasificación hasta el recorte de paneles.",
     "Flujo de calidad de figuras: clasificación, verificación y recorte de paneles.",
     PROPIO, LIC_PROPIO),
    ("base", "embudo_curacion_fase2", "C", "figuras/corpus_tecnicas/curation__grafico_embudo.png",
     "Embudo de la curación de la fase 2: de 273 candidatos con extracción a 87 artículos en el repositorio.",
     "Embudo de la curación de la fase 2 del repositorio de alta calidad.",
     PROPIO, LIC_PROPIO),
    ("base", "sankey_articulo_recorte", "C", "figuras/flujo_proyecto/figuras_modelos__fig_hero_flujo_es.png",
     "Diagrama Sankey del paso de artículo a figura y de figura a recorte de micrografía, con cifras clave.",
     "Del artículo al recorte: flujo de la base v0.1 con sus cifras principales.",
     PROPIO, LIC_PROPIO),
    ("base", "tarjetas_kpi_base", "C", "figuras/flujo_proyecto/video__figura_1.png",
     "Tarjetas con las cifras de la base v0.1: artículos, artículos con evidencia, paneles, descriptores y espectros.",
     "Cifras de cobertura de la base v0.1 (1.824 artículos, 2.726 paneles, 4.015 espectros).",
     PROPIO, LIC_PROPIO),
    ("base", "panorama_datos_toxicidad", "C", "figuras/base_materiales/busqtox__figura_datos_toxicologia.png",
     "Panorama de datos públicos de toxicidad de nanomateriales inorgánicos, por endpoint y familia.",
     "Datos públicos de toxicidad disponibles por tipo de ensayo y familia de materiales.",
     PROPIO, LIC_PROPIO),

    # vision (clasificador 07 y segmentación; péptidos solo como matriz)
    ("vision", "arquitectura_clasificador_07", "B", "figuras/clasificador_07/01_arquitectura_clasificador.png",
     "Arquitectura del clasificador morfológico 07: DINOv2 ViT-B/14 congelado y regresión logística.",
     "Clasificador 07: encoder congelado y cabeza logística sobre el esquema NFFA de 7 clases.",
     PROPIO, LIC_PROPIO),
    ("vision", "f1_macro_tecnica_brazo", "B", "figuras/clasificador_07/03_f1_macro_por_tecnica_y_brazo.png",
     "F1 macro por técnica y brazo experimental del clasificador 07, con intervalos de confianza.",
     "F1 macro fuera de pliegue por técnica y brazo, con IC 95 %.",
     PROPIO, LIC_PROPIO),
    ("vision", "bosque_diferencias_exp3", "B", "figuras/clasificador_07/04_bosque_diferencias_exp3.png",
     "Diagrama de bosque con las diferencias entre brazos del Experimento 3 del clasificador 07.",
     "Diferencias entre brazos (Experimento 3), con intervalos de confianza.",
     PROPIO, LIC_PROPIO),
    ("vision", "matrices_confusion_modelo_final", "B", "figuras/clasificador_07/06_matrices_confusion_modelo_final.png",
     "Matrices de confusión del modelo final del clasificador 07 para micrografías TEM y SEM.",
     "Matrices de confusión del modelo final, TEM y SEM, en las particiones fuera de pliegue.",
     PROPIO, LIC_PROPIO),
    ("vision", "f1_por_clase_modelo_final", "B", "figuras/clasificador_07/05_f1_por_clase_modelo_final.png",
     "F1 por clase del modelo final del clasificador 07, con el número de recortes de cada clase.",
     "F1 por clase del modelo final, junto con su soporte.",
     PROPIO, LIC_PROPIO),
    ("vision", "tsne_mapa_rasgos", "B", "figuras/clasificador_07/08_tsne_mapa_rasgos.png",
     "Mapa t-SNE de los rasgos del clasificador, con la brecha entre recortes NFFA y TEM propios.",
     "Mapa de rasgos (t-SNE): los recortes propios TEM se separan de los de NFFA.",
     PROPIO, LIC_PROPIO),
    ("vision", "curva_aprendizaje_tamano_muestra", "B", "figuras/clasificador_07/07_curva_aprendizaje_tamano_muestra.png",
     "Curva de aprendizaje del clasificador 07 según el tamaño de la muestra de entrenamiento.",
     "Curva de aprendizaje: F1 frente al porcentaje de artículos de entrenamiento.",
     PROPIO, LIC_PROPIO),
    ("vision", "matriz_confusion_exp1_nffa", "B", "figuras/clasificador_07/02_nffa_matriz_confusion_exp1.png",
     "Matriz de confusión 10 por 10 del Experimento 1 en el conjunto de prueba de NFFA-EUROPE.",
     "Experimento 1 sobre NFFA-EUROPE (n = 4.227): referencia frente a predicción.",
     PROPIO + " (datos NFFA-EUROPE, CC BY 4.0)", "Propia (gráfica); datos NFFA-EUROPE CC BY 4.0"),
    ("vision", "transferencia_vecinos_nffa", "B", "figuras/clasificador_07/09_transferencia_por_vecinos.png",
     "Fracción de recortes propios cuya clase coincide con la mayoría de sus cinco vecinos NFFA, por clase y técnica.",
     "Transferencia por vecinos NFFA: solo Particles en TEM conserva la clase con un 92 %.",
     PROPIO, LIC_PROPIO),
    ("vision", "matriz_confusion_peptidos", "B", "figuras/clasificador_07/matrices_confusion/exp4_confusion_peptidos.png",
     "Matriz de confusión del Experimento 4 sobre 32 péptidos, con referencia de clase Nanowires.",
     "Experimento 4: predicción del clasificador sobre 32 péptidos del laboratorio del Prof. Zamora (uso interno).",
     PROPIO + " (péptidos: datos internos del laboratorio, uso interno)",
     "Propia (gráfica); datos internos del laboratorio, no publicar las micrografías"),

    # segmentacion (fibras TEM con SAM; referencias provisionales)
    ("segmentacion", "fibras_tem_preflight_sam", "B", "figuras/segmentacion_fibras/Comparacion_TEM_preflight.png",
     "Dos paneles TEM de fibras: original, referencia provisional y propuesta de SAM ViT-B.",
     "Comparación TEM preflight: máscaras provisionales, no ground truth humana.",
     CREDITO_FIBRAS, LIC_FIBRAS),
    ("segmentacion", "fibra_tem_sam_id3", "B", "figuras/segmentacion_fibras/Fibra_TEM_SAM_seleccion_ID3.png",
     "Tres pasos sobre una fibra TEM: original, propuestas de SAM ViT-B y la etiqueta 3 seleccionada.",
     "Fibra ID3 (PMC6820770): de la micrografía original a la etiqueta seleccionada.",
     CREDITO_FIBRAS, LIC_FIBRAS),

    # mlip (cobre)
    ("mlip", "cu111_3d_mace", "A", "figuras/exposicion_web/expo_web_Cu111_3D.png",
     "Render 3D de la losa Cu(111) de 144 átomos con un adátomo, relajada con MACE.",
     "Losa Cu(111) relajada con MACE: vista oblicua y vista normal al plano.",
     PROPIO, LIC_PROPIO),
    ("mlip", "energia_por_cara_cu111", "A", "figuras/exposicion_web/expo_web_Cu_energia_por_cara.png",
     "Losa Cu(111) y energía superficial de las caras (111), (100) y (110) con ORB y MACE.",
     "Energía superficial de caras limpias de Cu: (111) < (100) < (110) con ambos modelos.",
     PROPIO, LIC_PROPIO),
    ("mlip", "control_termico_cu111", "A", "figuras/exposicion_web/expo_web_control_termico.png",
     "Temperatura y energía potencial frente al tiempo en la dinámica corta de Cu(111) a 300 K.",
     "Control térmico de la dinámica corta (0 a 2,5 ps). Demostración, no producción.",
     PROPIO, LIC_PROPIO),
    ("mlip", "gamma_orb_mace", "A", "figuras/mlip_cobre/hpc_fig2_gamma_orb_mace.png",
     "Energía superficial media de 31 materiales con ORB v3 y MACE, comparada con DFT-PBE de referencia.",
     "Gamma medio por material: ORB y MACE frente a DFT (Tran et al. 2016). Exploratorio.",
     PROPIO + " (referencia DFT: Tran et al. 2016)", LIC_PROPIO),
    ("mlip", "alignn_vs_hse", "A", "figuras/mlip_cobre/hpc_fig3_alignn_vs_hse.png",
     "Dispersión del gap ALIGNN frente al gap HSE06 de referencia, con la línea de identidad.",
     "ALIGNN frente a HSE06 (n = 63, RMSE 1,18 eV): el gap no sirve como descriptor fuerte.",
     PROPIO + " (referencia HSE06: Kim et al. 2020)", LIC_PROPIO),

    # tox
    ("tox", "mtt_reserva_protocolo", "A", "figuras/exposicion_web/pres_MTT_reserva_y_protocolo.svg",
     "Barras de MAE del MTT a 24 h según reserva y protocolo, con identidad frente a fórmula de composición.",
     "MTT 24 h (Extra Trees): identidad frente a fórmula, reserva doble y composición nueva.",
     PROPIO, LIC_PROPIO),
    ("tox", "cambio_mae_ridge", "A", "figuras/toxicologia/v3expo_cambio_mae.png",
     "Forest de cuatro paneles con el cambio de MAE al añadir protocolo y núcleo, por reserva y ensayo.",
     "Cambio de MAE (modelo Ridge, según el cierre de toxicidad). Δ = aumento menos referencia.",
     PROPIO, LIC_PROPIO),
    ("tox", "generalizacion_materiales_07", "A", "figuras/toxicologia/cierre_tox_07_generalizacion_materiales.png",
     "MAE en publicación nueva frente a material nuevo para mediana, SVR y RF en cuatro endpoints.",
     "Generalización: el error sube al pasar de publicación nueva a material nuevo.",
     PROPIO, LIC_PROPIO),
    ("tox", "ecotox_resultados_06", "A", "figuras/toxicologia/cierre_tox_06_ecotoxicidad_resultados.png",
     "MAE y R² fuera de muestra con intervalos para mediana, SVR y RF en LC50, EC50 e IC50.",
     "Ecotoxicidad: resultados fuera de muestra con IC (log10 mg/L), partición por publicación.",
     PROPIO, LIC_PROPIO),
    ("tox", "kabre_delta_por_material", "A", "figuras/toxicologia/kabre_delta_por_material.png",
     "Barras del cambio en la pérdida ordinal por material, con gap más volumen y γ de Wulff.",
     "Contrastes de Kabré por material. Efectos dominados por 1 a 3 series: no concluyentes.",
     PROPIO, LIC_PROPIO),
    ("tox", "kabre_cobertura", "A", "figuras/toxicologia/kabre_cobertura.png",
     "Barras de series Ecotox por composición y cuántas tienen gap más volumen o γ de Wulff.",
     "Cobertura de descriptores de Kabré: series por composición con enlace estricto.",
     PROPIO, LIC_PROPIO),
    ("tox", "pourbaix_contrastes", "A", "figuras/toxicologia/pourbaix_contrastes_fuera_de_muestra.png",
     "Forest del cambio de pérdida fuera de muestra al añadir exceso, impulso o ambos, según Pourbaix.",
     "Pourbaix fuera de muestra: no mejora frente a oxidación (Δ positivo = peor).",
     PROPIO, LIC_PROPIO),
    ("tox", "d70_censura", "A", "figuras/toxicologia/v2_01_d70_censura.png",
     "Forest del cambio en la pérdida D70 censurada al añadir ensayo, familia, oxidación y bulk.",
     "D70 con censura: contrastes por partición de publicación y de material.",
     PROPIO, LIC_PROPIO),
    ("tox", "d70_curvas_ejemplo", "A", "figuras/toxicologia/v1_muestra_curvas_semilla_fija.png",
     "Doce curvas dosis-viabilidad de ejemplo con ajuste Hill y la línea del 70 % de viabilidad.",
     "Cómo se deriva D70: ajuste Hill por curva y cruce con la línea del 70 %.",
     PROPIO, LIC_PROPIO),
    ("tox", "tiers_modelos_kappa", "A", "figuras/toxicologia/v1_01_tiers_modelos.png",
     "Kappa cuadrático por modelo M0 a M3 en particiones por publicación, por material y doble.",
     "Kappa cuadrático por modelo y partición: la pérdida cae al reservar el material.",
     PROPIO, LIC_PROPIO),
    ("tox", "lomo_por_material", "A", "figuras/toxicologia/v2_03_lomo_material.png",
     "Barras del cambio en la pérdida por tier al dejar fuera cada material (LOMO), con foco en Au y Se.",
     "Leave-one-material-out: el empeoramiento se concentra en Au y Se.",
     PROPIO, LIC_PROPIO),
    ("tox", "contrastes_ion_disuelto", "A", "figuras/toxicologia/v3_01_contrastes.png",
     "Forest del cambio de pérdida al añadir ion disuelto o total en Ecotox y D70.",
     "Ningún brazo cumple los criterios; la mayoría de los IC incluyen 0.",
     PROPIO, LIC_PROPIO),
    ("tox", "cobertura_observaciones", "A", "figuras/toxicologia/v3expo_cobertura_observaciones.png",
     "Mapa de calor de la disponibilidad de campos experimentales por observación en la base de toxicidad.",
     "Disponibilidad de campos por observación: el contexto experimental falta en buena parte de la base.",
     PROPIO, LIC_PROPIO),
]

# (modulo, slug, origen, ruta relativa, descripcion corta)
VIDEOS = [
    ("mlip", "expo_web_01_relajacion_cu111_3d", "A", "videos/expo_web_01_relajacion_Cu111_3D.mp4",
     "Relajación 3D de Cu(111) con adátomo, MACE."),
    ("mlip", "expo_web_02_dinamica_cu111_3d", "A", "videos/expo_web_02_dinamica_Cu111_3D.mp4",
     "Dinámica corta de Cu(111), 2,5 ps a 300 K, en vacío."),
    ("mlip", "seminario_relajacion_cu111", "A", "videos/cu111sem_relajacion.mp4",
     "Versión del seminario de la relajación de Cu(111)."),
    ("mlip", "seminario_termico_cu111", "A", "videos/cu111sem_termico.mp4",
     "Versión del seminario de la dinámica térmica de Cu(111)."),
]


def leer_catalogos():
    tabla = {}
    for clave, ruta in CATALOGO.items():
        with open(ruta, encoding="utf-8-sig", newline="") as fh:
            for fila in csv.DictReader(fh):
                tabla[(clave, fila["ruta_relativa"].replace("\\", "/"))] = fila
    return tabla


def dims_y_salidas(origen_abs, mod, slug):
    im = Image.open(origen_abs)
    im.load()
    w, h = im.size
    modo = "RGBA" if ("A" in im.getbands() or im.mode in ("RGBA", "LA", "P")) else "RGB"
    base = im.convert(modo)
    salidas = []
    for ancho in (1600, 800):
        destino_w = min(ancho, w)
        destino_h = round(h * destino_w / w)
        rec = base if destino_w == w else base.resize((destino_w, destino_h), Image.LANCZOS)
        nombre = f"{mod}_{slug}-{ancho}.webp"
        rec.save(os.path.join(IMG_DIR, mod, nombre), "WEBP", quality=82, method=6)
        salidas.append(nombre)
    respaldo_w = min(1600, w)
    respaldo = base if respaldo_w == w else base.resize((respaldo_w, round(h * respaldo_w / w)), Image.LANCZOS)
    nombre_png = f"{mod}_{slug}.png"
    respaldo.save(os.path.join(IMG_DIR, mod, nombre_png), "PNG", optimize=True)
    salidas.append(nombre_png)
    return (w, h), salidas


CRED_ARQ = 'Nano2Predict; micrografía de ejemplo: Huq et al. 2023, Royal Society Open Science (PMC10598446, fig. 3, doi:10.1098/rsos.230796, CC BY 4.0)'
LIC_ARQ = 'Esquema propio; micrografía CC BY 4.0 de su artículo, modificada (recorte, rejilla y recuadro). https://creativecommons.org/licenses/by/4.0/'
PORTADA = {'archivo_base': 'general_portada', 'modulo': 'general', 'tipo': 'imagen', 'variantes': ['img/general/portada-800.webp', 'img/general/portada.png'], 'ancho': 804, 'alto': 804, 'descripcion': 'Mosaico de portada con cuatro micrografías TEM segmentadas.', 'cifras_clave': '', 'alt_sugerido': 'Mosaico de cuatro micrografías TEM con instancias coloreadas.', 'pie_sugerido': 'Micrografías TEM con las instancias que separa el segmentador SAM.', 'credito': 'Recortes de Nour et al. 2023 (PMC10545585, doi:10.1007/s13346-023-01353-4), Martinez de la Torre et al. 2023 (PMC10233837, doi:10.1021/acsomega.3c00892), Vilamová et al. 2019 (PMC6820770, doi:10.1038/s41598-019-51642-7) y Hudecki et al. 2017 (PMC5738967, doi:10.7717/peerj.4125), CC BY 4.0; superposición de máscaras: Nano2Predict', 'licencia': 'Micrografías CC BY 4.0 de sus artículos, modificadas (recorte, mosaico y máscaras de color). https://creativecommons.org/licenses/by/4.0/'}


def main():
    catalogo = leer_catalogos()
    # Datos internos del laboratorio: no se generan sin permiso escrito (ver docs/LICENCIAS_Y_COMPONENTES.md).
    permiso = os.environ.get("N2P_PUBLICAR_PEPTIDOS") == "con-permiso-escrito"
    for mod in {m for m, *_ in IMAGENES} | {m for m, *_ in VIDEOS}:
        os.makedirs(os.path.join(IMG_DIR, mod), exist_ok=True)
    os.makedirs(VID_DIR, exist_ok=True)

    manifiesto = []
    for mod, slug, org, rel, alt, pie, credito, licencia in IMAGENES:
        if "peptid" in slug and not permiso:
            continue
        if slug == "arquitectura_clasificador_07":
            credito, licencia = CRED_ARQ, LIC_ARQ
        origen_abs = os.path.join(ORIG[org], rel.replace("/", os.sep))
        fila = catalogo.get((org, rel), {})
        base_nombre = f"{mod}_{slug}"
        if rel.lower().endswith(".svg"):
            nombre_svg = f"{base_nombre}.svg"
            shutil.copyfile(origen_abs, os.path.join(IMG_DIR, mod, nombre_svg))
            variantes = [nombre_svg]
            ancho = alto = None
        else:
            (ancho, alto), variantes = dims_y_salidas(origen_abs, mod, slug)
            variantes = variantes
        manifiesto.append({
            "archivo_base": base_nombre,
            "modulo": mod,
            "tipo": "imagen",
            "variantes": [f"img/{mod}/{v}" for v in variantes],
            "ancho": ancho,
            "alto": alto,
            "descripcion": fila.get("descripcion", ""),
            "cifras_clave": fila.get("cifras_clave", ""),
            "alt_sugerido": alt[:140],
            "pie_sugerido": pie,
            "credito": credito,
            "licencia": licencia,
        })

    for mod, slug, org, rel, desc in VIDEOS:
        origen_abs = os.path.join(ORIG[org], rel.replace("/", os.sep))
        nombre = f"{mod}_{slug}.mp4"
        shutil.copyfile(origen_abs, os.path.join(VID_DIR, nombre))
        fila = catalogo.get((org, rel), {})
        manifiesto.append({
            "archivo_base": f"{mod}_{slug}",
            "modulo": mod,
            "tipo": "video",
            "variantes": [f"video/{nombre}"],
            "ancho": None,
            "alto": None,
            "descripcion": fila.get("descripcion", desc),
            "cifras_clave": fila.get("cifras_clave", ""),
            "alt_sugerido": desc[:140],
            "pie_sugerido": desc,
            "credito": PROPIO,
            "licencia": LIC_PROPIO,
        })

    manifiesto.append(PORTADA)

    with open(MANIFEST, "w", encoding="utf-8") as fh:
        json.dump(manifiesto, fh, ensure_ascii=False, indent=2)

    total = 0
    for raiz, _, archivos in os.walk(os.path.join(HERE)):
        for a in archivos:
            total += os.path.getsize(os.path.join(raiz, a))
    for raiz, _, archivos in os.walk(VID_DIR):
        for a in archivos:
            total += os.path.getsize(os.path.join(raiz, a))
    print(f"entradas: {len(manifiesto)}  bytes img+video: {total}")


if __name__ == "__main__":
    main()
