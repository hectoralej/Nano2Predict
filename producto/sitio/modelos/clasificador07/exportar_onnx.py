"""Exporta el clasificador 07 (DINOv2 ViT-B/14 + cabeza logística) a ONNX y lo cuantiza a 4 bits (MatMulNBits, bloque 32, simétrico) -> clasificador07_web.onnx.

Uso (desde cualquier carpeta):
  python exportar_onnx.py --cabeza RUTA/cabeza_final.joblib [--salida .]
Entrada del ONNX: float32 [1,3,224,224] ya normalizado con media/desv ImageNet.
Salida: probabilidades [1,7] en el orden de preprocesado.json (alfabético, el de sklearn).
"""
import argparse, hashlib, json, os, warnings
warnings.filterwarnings("ignore")
import numpy as np, torch, torch.nn as nn, timm, joblib

CLASES_ESPERADAS = ["Biological", "Fibres", "Films_Coated_Surface", "Nanowires", "Particles", "Porous_Sponge", "Powder"]
SHA_CABEZA = "7217b6689e4fe307a45e3ca69ce02365a85dc5429b9799c3a6977243b2a3606c"


class Clasificador07(nn.Module):
    def __init__(self, enc, scaler, lr):
        super().__init__()
        self.enc = enc
        self.register_buffer("mu", torch.tensor(scaler.mean_, dtype=torch.float32))
        self.register_buffer("sc", torch.tensor(scaler.scale_, dtype=torch.float32))
        self.register_buffer("W", torch.tensor(lr.coef_, dtype=torch.float32))      # [7,1536]
        self.register_buffer("b", torch.tensor(lr.intercept_, dtype=torch.float32))  # [7]

    def forward(self, x):
        t = self.enc.forward_features(x)                       # [B, 1+256, 768]
        f = torch.cat([t[:, 0], t[:, self.enc.num_prefix_tokens:].mean(1)], 1)  # [B,1536]
        z = (f - self.mu) / self.sc
        return torch.softmax(z @ self.W.T + self.b, dim=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cabeza", required=True)
    ap.add_argument("--salida", default=os.path.dirname(os.path.abspath(__file__)))
    a = ap.parse_args()
    sha = hashlib.sha256(open(a.cabeza, "rb").read()).hexdigest()
    assert sha == SHA_CABEZA, f"sha256 inesperado: {sha}"
    pipe = joblib.load(a.cabeza)["pipeline"]
    scaler, lr = pipe.steps[0][1], pipe.steps[-1][1]
    assert list(lr.classes_) == CLASES_ESPERADAS
    enc = timm.create_model("vit_base_patch14_dinov2.lvd142m", pretrained=True, num_classes=0, img_size=224).eval()
    m = Clasificador07(enc, scaler, lr).eval()
    x = torch.randn(1, 3, 224, 224)
    fp32 = os.path.join(a.salida, "clasificador07_fp32.onnx")
    torch.onnx.export(m, (x,), fp32, input_names=["entrada"], output_names=["probabilidades"],
                      opset_version=17, dynamo=False)
    # Pesos externos -> un solo archivo
    import onnx
    mod = onnx.load(fp32)
    onnx.save(mod, fp32, save_as_external_data=False)

    web = os.path.join(a.salida, "clasificador07_web.onnx")
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
    q = MatMulNBitsQuantizer(onnx.load(fp32), block_size=32, is_symmetric=True, bits=4)
    q.process(); q.model.save_model_to_file(web, use_external_data_format=False)
    tam = {"fp32_MB": round(os.path.getsize(fp32) / 1e6, 1), "web_4bit_MB": round(os.path.getsize(web) / 1e6, 1)}
    print(tam)
    prep = {
        "version": 1,
        "modelo": "vit_base_patch14_dinov2.lvd142m (congelado) + StandardScaler + regresión logística, 7 clases",
        "sha256_cabeza": SHA_CABEZA,
        "entrada": {"nombre": "entrada", "forma": [1, 3, 224, 224], "tipo": "float32", "orden": "NCHW, RGB, ya normalizado"},
        "salida": {"nombre": "probabilidades", "forma": [1, 7], "softmax": True},
        "clases": CLASES_ESPERADAS,
        "clases_es": ["Biológico", "Fibras", "Películas/superficies", "Nanocables", "Partículas", "Poroso/esponja", "Polvo"],
        "mean": [0.485, 0.456, 0.406],
        "std": [0.229, 0.224, 0.225],
        "algoritmo": [
            "1. Si hay transparencia (alfa), componer sobre fondo blanco (255,255,255).",
            "2. Convertir a RGB.",
            "3. Lado l = max(ancho, alto). Lienzo cuadrado l x l blanco; pegar la imagen centrada en (floor((l-ancho)/2), floor((l-alto)/2)).",
            "4. Redimensionar a 224 x 224 con interpolación bicúbica (PIL Image.BICUBIC; en canvas: imageSmoothingQuality='high').",
            "5. Dividir por 255, restar mean y dividir por std por canal; disponer en CHW float32.",
        ],
        "tamanos_MB": tam,
    }
    json.dump(prep, open(os.path.join(a.salida, "preprocesado.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
