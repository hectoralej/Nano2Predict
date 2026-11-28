"""Verifica el ONNX frente al modelo original (timm + joblib) y genera precalculado.json.

Uso: python verificar.py --cabeza RUTA/cabeza_final.joblib
Lee ejemplos/ejemplos_meta.json (metadatos de las imágenes de prueba) y usa las JPG de ejemplos/
tal como las verá el navegador. Escribe verificacion.json y precalculado.json.
"""
import argparse, json, os, warnings
warnings.filterwarnings("ignore")
import numpy as np, torch, timm, joblib, onnxruntime as ort
from PIL import Image

AQUI = os.path.dirname(os.path.abspath(__file__))
CLASES = ["Biological", "Fibres", "Films_Coated_Surface", "Nanowires", "Particles", "Porous_Sponge", "Powder"]
MEDIA = np.array([0.485, 0.456, 0.406], np.float32).reshape(1, 3, 1, 1)
DESV = np.array([0.229, 0.224, 0.225], np.float32).reshape(1, 3, 1, 1)


def preparar(ruta):  # idéntico a USO_DEL_MODELO.md
    im = Image.open(ruta)
    if im.mode in ("RGBA", "LA", "PA") or "transparency" in im.info:
        im = im.convert("RGBA"); f = Image.new("RGBA", im.size, (255, 255, 255, 255)); im = Image.alpha_composite(f, im)
    im = im.convert("RGB"); w, h = im.size; l = max(w, h)
    c = Image.new("RGB", (l, l), (255, 255, 255)); c.paste(im, ((l - w) // 2, (l - h) // 2))
    return np.asarray(c.resize((224, 224), Image.BICUBIC), dtype=np.uint8)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--cabeza", required=True); a = ap.parse_args()
    meta = json.load(open(os.path.join(AQUI, "ejemplos", "ejemplos_meta.json"), encoding="utf8"))
    rutas = [os.path.join(AQUI, "ejemplos", e["archivo"]) for e in meta]
    cab = joblib.load(a.cabeza)["pipeline"]
    assert list(cab.classes_) == CLASES
    enc = timm.create_model("vit_base_patch14_dinov2.lvd142m", pretrained=True, num_classes=0, img_size=224).eval()
    u8 = np.stack([preparar(r) for r in rutas])
    x = ((u8.transpose(0, 3, 1, 2).astype(np.float32) / 255) - MEDIA) / DESV
    with torch.inference_mode():
        t = enc.forward_features(torch.from_numpy(x))
        f = torch.cat([t[:, 0], t[:, enc.num_prefix_tokens:].mean(1)], 1).numpy()
    p_py = cab.predict_proba(f.astype(np.float64))
    res = {"n": len(rutas)}
    salidas = {"python": p_py}
    for nombre in ("fp32", "web"):
        s = ort.InferenceSession(os.path.join(AQUI, f"clasificador07_{nombre}.onnx"), providers=["CPUExecutionProvider"])
        salidas[nombre] = np.concatenate([s.run(None, {"entrada": x[i:i + 1]})[0] for i in range(len(x))])
    for nombre in ("fp32", "web"):
        d = np.abs(salidas[nombre] - p_py)
        res[nombre] = {"dif_abs_media": float(d.mean()), "dif_abs_max": float(d.max()),
                       "acuerdo_top1": int((salidas[nombre].argmax(1) == p_py.argmax(1)).sum()),
                       "acuerdo_top1_de": len(rutas)}
    ok = res["web"]["acuerdo_top1"] >= 23 and res["web"]["dif_abs_media"] < 0.03
    res["criterio"] = "web (MatMulNBits 4 bits, bloque 32, simétrico): acuerdo top-1 >= 23/24 y dif. media < 0,03"
    res["web_cumple"] = bool(ok)
    res["modelo_en_uso"] = "clasificador07_web.onnx" if ok else "clasificador07_fp32.onnx"
    json.dump(res, open(os.path.join(AQUI, "verificacion.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(json.dumps(res, indent=1))

    ej = []
    for e, p in zip(meta, p_py):
        ej.append({**e, "probabilidades": {c: round(float(v), 5) for c, v in zip(CLASES, p)},
                   "clase_predicha_python": CLASES[int(p.argmax())]})
    tam = os.path.getsize(os.path.join(AQUI, res["modelo_en_uso"])) / 1e6
    json.dump({"descripcion": "Probabilidades del modelo original (timm + joblib, Python) sobre las JPG de ejemplos/. Respaldo cuando el modelo no se carga en el navegador.",
               "modelo": res["modelo_en_uso"], "tamano_modelo_MB": round(tam, 1), "clases": CLASES, "ejemplos": ej},
              open(os.path.join(AQUI, "precalculado.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
