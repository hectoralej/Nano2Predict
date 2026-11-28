#!/usr/bin/env python3
"""Prepara los casos del visor de mascaras (Nano2Predict).

Lee los PNG de origen (original RGB, instancias uint16, zona ignorada 0/1 o 0/255),
escribe por caso  <id>/original.png  y  <id>/mapa_ids.json  (RLE fila por fila,
pares [valor, longitud]) y genera casos.json. Verifica que decodificar el RLE
reproduce el 100 % de los pixeles del PNG uint16 (y de la zona ignorada).

Uso:  python preparar_mascaras.py [--origen RUTA_ejemplos_mascaras] [--zip RUTA_ejemplos_segmentados]
Solo se incluyen casos con licencia CC BY confirmada en CREDITOS_B / fibras24_fuentes_y_licencias.csv.
Si el lado mayor supera 1600 px se reescala con vecino mas cercano (mascaras) y se ajusta nm/px.
"""
import argparse, json, os, sys
import numpy as np
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
ESC = os.environ.get("NANO2PREDICT_ESCRATCH", os.path.join(AQUI, "scratch"))
ORIGEN = os.path.join(ESC, "compendio", "B_vision", "ejemplos_mascaras")
ZIPDIR = os.path.join(ESC, "zipx", "web", "ejemplos_segmentados")
MAXLADO = 1600

LIC = "CC BY 4.0"
LIC_URL = "https://creativecommons.org/licenses/by/4.0/"
REV_CARLOS = "sesión de Carlos (napari), revisión final pendiente"
REV_CODEX = "referencia provisional de Codex; confirmación humana pendiente"
REV_IA = "asistida por IA, sin sesión humana registrada; revisión pendiente"

# carpeta origen -> nombres de archivo y metadatos
CASOS = [
    dict(id="nour2023_liposoma_pg", dir="particulas_panel_01_PMC10545585", zipdir="panel_01_PMC10545585",
         f=dict(o="original.png", i="instancias.png", g="ignorar.png"),
         titulo="Liposomas PG-Lip sin fármaco (TEM)", tipo="particulas", tecnica="TEM", pmcid="PMC10545585",
         figura="Fig. 1a, recorte 1", credito="Nour et al. (2023)",
         url="https://pmc.ncbi.nlm.nih.gov/articles/PMC10545585/",
         adaptacion="Recorte del panel TEM; máscaras SAM ViT-B (micro-SAM) revisadas parcialmente.",
         barra_px=55, barra_nm=200,
         escala=("confirmada", "Barra de 200 nm = 55 px, medida por Carlos sobre el PNG recortado."),
         rev=REV_CARLOS),
    dict(id="carbone2020_nlc_cryotem", dir="particulas_panel_10_PMC7279150", zipdir="panel_10_PMC7279150",
         f=dict(o="original.png", i="instancias.png", g="ignorar.png"),
         titulo="Portador lipídico nanoestructurado, cryo-TEM (cúmulo en zona ignorada)", tipo="particulas",
         tecnica="cryo-TEM", pmcid="PMC7279150", figura="Fig. 2a, recorte 1", credito="Carbone et al. (2020)",
         url="https://pmc.ncbi.nlm.nih.gov/articles/PMC7279150/",
         adaptacion="Recorte cryo-TEM con barra conservada; máscaras SAM ViT-B (micro-SAM).",
         barra_px=76, barra_nm=1000,
         escala=("por confirmar", "Estimación independiente sobre el PNG (76 px = 1000 nm); el cierre del piloto la registra como «px no medida»."),
         rev=REV_IA),
    dict(id="vilamova2019_fibra_tem", dir="fibras_PMC6820770_Figure7_p1", zipdir=None,
         f=dict(o="PMC6820770_Figure7_p1_micro.png", i="PMC6820770_Figure7_p1_micro_instancias.png", g="PMC6820770_Figure7_p1_micro_ignorar.png"),
         titulo="Fibra aislada (TEM); toca el borde", tipo="fibras", tecnica="TEM", pmcid="PMC6820770",
         figura="Fig. 7a, panel 1", credito="Vilamová et al. (2019), Sci. Rep.",
         url="https://www.nature.com/articles/s41598-019-51642-7",
         adaptacion="Recorte del panel TEM; máscara SAM ViT-B (micro-SAM) con referencia provisional.",
         barra_px=45, barra_nm=200,
         escala=("por confirmar", "Barra de 200 nm = 45 px, medida por Codex; falta confirmación humana. La fibra toca el borde: su longitud completa es indeterminada."),
         rev=REV_CODEX),
    dict(id="acsomega2023_mn3o4_nanohilos", dir="fibras_PMC10233837_Figure3_p6", zipdir=None,
         f=dict(o="PMC10233837_Figure3_p6_micro.png", i="PMC10233837_Figure3_p6_micro_instancias.png", g="PMC10233837_Figure3_p6_micro_ignorar.png"),
         titulo="Nanohilos de Mn3O4 en contacto (TEM)", tipo="fibras", tecnica="TEM", pmcid="PMC10233837",
         figura="Fig. 3d, recorte 6", credito="ACS Omega (2023), doi:10.1021/acsomega.3c00892",
         url="https://pubs.acs.org/doi/10.1021/acsomega.3c00892",
         adaptacion="Recorte del subpanel TEM; máscaras SAM ViT-B (micro-SAM) con referencia provisional.",
         barra_px=40, barra_nm=500,
         escala=("por confirmar", "Discrepancia: 40 px para 500 nm en el CSV frente a 39 px en una lectura independiente; usar solo píxeles hasta resolverla."),
         rev=REV_CODEX),
    dict(id="biomedicines2024_au_nanohilo_sem", dir="fibras_PMC11274524_Figure1_p4", zipdir=None,
         f=dict(o="PMC11274524_Figure1_p4_micro.png", i="PMC11274524_Figure1_p4_micro_instancias.png", g="PMC11274524_Figure1_p4_micro_ignorar.png"),
         titulo="Nanoestructura alargada (SEM)", tipo="fibras", tecnica="SEM", pmcid="PMC11274524",
         figura="Fig. 1, panel 4", credito="Biomedicines (2024), doi:10.3390/biomedicines12071570",
         url="https://pmc.ncbi.nlm.nih.gov/articles/PMC11274524/",
         adaptacion="Recorte del panel SEM; máscara SAM ViT-B (micro-SAM) con referencia provisional.",
         barra_px=38, barra_nm=2000,
         escala=("por confirmar", "Barra de 2000 nm = 38 px, medida por Codex; falta confirmación humana."),
         rev=REV_CODEX),
    dict(id="peerj2017_nanofibras_tem", dir="fibras_PMC5738967_Figure4_pA", zipdir=None,
         f=dict(o="PMC5738967_Figure4_pA_micro.png", i="PMC5738967_Figure4_pA_micro_instancias.png", g="PMC5738967_Figure4_pA_micro_ignorar.png"),
         titulo="Nanofibras electrohiladas (TEM)", tipo="fibras", tecnica="TEM", pmcid="PMC5738967",
         figura="Fig. 4A", credito="PeerJ (2017), doi:10.7717/peerj.4125",
         url="https://pmc.ncbi.nlm.nih.gov/articles/PMC5738967/",
         adaptacion="Recorte del panel TEM; máscara SAM ViT-B (micro-SAM) con referencia provisional.",
         barra_px=71, barra_nm=50,
         escala=("por confirmar", "Barra de 50 nm = 71 px, medida por Codex; falta confirmación humana."),
         rev=REV_CODEX),
]
# Excluidos por licencia no verificada en el paquete: panel_05_PMC6071138, panel_11_PMC6077779.


def rle_codificar(a):
    """RLE fila por fila (orden C). Devuelve lista de [valor, longitud]."""
    v = a.reshape(-1)
    if v.size == 0:
        return []
    cambios = np.flatnonzero(np.diff(v)) + 1
    inicios = np.concatenate(([0], cambios))
    fines = np.concatenate((cambios, [v.size]))
    return [[int(v[s]), int(e - s)] for s, e in zip(inicios, fines)]


def rle_decodificar(pares, ancho, alto):
    vals = np.array([p[0] for p in pares], dtype=np.uint32)
    lens = np.array([p[1] for p in pares], dtype=np.int64)
    return np.repeat(vals, lens).reshape(alto, ancho)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--origen", default=ORIGEN)
    ap.add_argument("--zip", default=ZIPDIR)
    a = ap.parse_args()
    casos, todo_ok = [], True
    for c in CASOS:
        src = os.path.join(a.origen, c["dir"])
        orig = Image.open(os.path.join(src, c["f"]["o"])).convert("RGB")
        inst = np.array(Image.open(os.path.join(src, c["f"]["i"]))).astype(np.uint32)
        ign = (np.array(Image.open(os.path.join(src, c["f"]["g"]))) > 0).astype(np.uint8)
        w, h = orig.size
        assert inst.shape == (h, w) and ign.shape == (h, w), c["id"]
        factor = 1.0
        if max(w, h) > MAXLADO:
            factor = MAXLADO / max(w, h)
            w2, h2 = round(w * factor), round(h * factor)
            orig = orig.resize((w2, h2), Image.LANCZOS)
            inst = np.array(Image.fromarray(inst.astype(np.int32), mode="I").resize((w2, h2), Image.NEAREST)).astype(np.uint32)
            ign = np.array(Image.fromarray(ign).resize((w2, h2), Image.NEAREST))
            w, h = w2, h2
        nm_px = None
        if c["barra_px"] and c["barra_nm"]:
            nm_px = round(c["barra_nm"] / c["barra_px"] / factor, 4)
        out = os.path.join(AQUI, c["id"])
        os.makedirs(out, exist_ok=True)
        orig.save(os.path.join(out, "original.png"), optimize=True)
        mapa = {"ancho_px": w, "alto_px": h, "orden": "filas", "formato_par": ["valor", "longitud"], "fondo_id": 0,
                "instancias_rle": rle_codificar(inst), "ignorar_rle": rle_codificar(ign)}
        with open(os.path.join(out, "mapa_ids.json"), "w", encoding="utf-8") as fh:
            json.dump(mapa, fh, separators=(",", ":"))
        # verificacion: archivo escrito -> decodificar -> comparar con el PNG
        back = json.load(open(os.path.join(out, "mapa_ids.json"), encoding="utf-8"))
        di = rle_decodificar(back["instancias_rle"], w, h)
        dg = rle_decodificar(back["ignorar_rle"], w, h)
        ok_i, ok_g = bool((di == inst).all()), bool((dg == ign).all())
        extra = ""
        if c["zipdir"]:  # el mapa_ids.json del ZIP del traspaso tambien debe coincidir con el PNG
            z = json.load(open(os.path.join(a.zip, c["zipdir"], "mapa_ids.json"), encoding="utf-8"))
            zi = rle_decodificar(z["instancias_rle"], z["ancho_px"], z["alto_px"])
            zg = rle_decodificar(z["ignorar_rle"], z["ancho_px"], z["alto_px"])
            okz = bool((zi == inst).all() and (zg == ign).all())
            extra = f" | mapa del ZIP == PNG: {100.0 * ((zi == inst).mean() + (zg == ign).mean()) / 2:.2f} % {'OK' if okz else 'FALLA'}"
            todo_ok &= okz
        todo_ok &= ok_i and ok_g
        ids = [int(i) for i in np.unique(inst) if i != 0]
        print(f"{c['id']:34s} {w}x{h} n={len(ids):3d} instancias iguales {100.0 * (di == inst).mean():.2f} % "
              f"ignorada iguales {100.0 * (dg == ign).mean():.2f} %{extra}")
        estado, nota = c["escala"]
        casos.append({
            "id": c["id"], "titulo": c["titulo"], "tipo": c["tipo"], "tecnica": c["tecnica"],
            "pmcid": c["pmcid"], "figura": c["figura"], "credito": c["credito"], "licencia": LIC,
            "licencia_url": LIC_URL, "url": c["url"], "adaptacion": c["adaptacion"],
            "escala": {"nm_por_px": nm_px, "estado": estado, "nota": nota,
                       "barra_px": c["barra_px"], "barra_nm": c["barra_nm"]},
            "estado_revision": c["rev"], "n_instancias": len(ids), "ids": ids,
            "pixeles_ignorados": int(ign.sum()), "ancho": w, "alto": h,
            "archivos": {"original": f"{c['id']}/original.png", "mapa_ids": f"{c['id']}/mapa_ids.json"},
        })
    doc = {"aviso_sam": "Máscaras precalculadas con SAM ViT-B (micro-SAM); no son referencia humana final.",
           "casos": casos}
    with open(os.path.join(AQUI, "casos.json"), "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
    print("RLE 100 % idéntico al PNG uint16 en todos los casos:", "SI" if todo_ok else "NO")
    sys.exit(0 if todo_ok else 1)


if __name__ == "__main__":
    main()
