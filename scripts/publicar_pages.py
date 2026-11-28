"""Prepara una carpeta LOCAL nueva con lo que se podría publicar en GitHub Pages.

Nunca ejecuta git ni usa la red externa: solo copia archivos y revisa el resultado.
Copia únicamente lo que está en la lista blanca producto/sitio/datos/publicacion_recursos.json
(más sus patrones opcionales). Si alguna revisión falla, la carpeta de salida no se crea.

Uso:
  python scripts/publicar_pages.py DESTINO [--anterior COPIA_DE_GH_PAGES] [--peptidos retirar]

--anterior es una carpeta con el sitio ya publicado (web/, presentacion/, imagenes/...), por ejemplo
extraída a mano de la rama gh-pages. Sin ella, los enlaces a ../web/ quedan rotos y la copia no se acepta.
"""
import argparse
import csv
import fnmatch
import functools
import json
import os
import posixpath
import re
import shutil
import sys
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITIO = Path(__file__).resolve().parents[1] / "producto" / "sitio"
MANIFIESTO = SITIO / "datos" / "publicacion_recursos.json"
# La base completa (con filas NC) no se versiona: indique su ruta en N2P_CSV_BASE.
CSV_BASE = Path(os.environ.get("N2P_CSV_BASE", SITIO / "datos" / "fuentes" / "base_BASE_INTEGRADA_COPIA_V3.csv"))
DEMO = "modelos/clasificador07/"
TEXTO = {".html", ".js", ".mjs", ".css", ".json", ".txt", ".svg", ".csv", ".md"}

# Rastros del contenido interno de péptidos. La palabra «péptido» sola es legítima (tipo de ligando).
RE_PEPTIDOS = re.compile(
    r"c07_peptid|peptidos_profesor|PEPTIDOS-PROFESOR|matriz_confusion_peptid|exp4_confusion|"
    r"p[eé]ptidos del (profesor|laboratorio)|micrograf[ií]as (TEM )?de (nanocables )?p[eé]pt", re.I)
RE_RUTA_LOCAL = re.compile(r"[A-Za-z]:(?:\\{1,2}|/)Users(?:\\{1,2}|/)")


class Rechazo(Exception):
    pass


def leer(ruta):
    return json.loads(Path(ruta).read_text(encoding="utf-8-sig"))


def guardar(ruta, datos):
    Path(ruta).write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def coincide(rel, patrones):
    nombre = posixpath.basename(rel)
    return any(fnmatch.fnmatch(rel if "/" in p else nombre, p) for p in patrones)


def copiar(origen, destino):
    destino.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(origen, destino)


def archivos(raiz):
    return sorted(p for p in raiz.rglob("*") if p.is_file())


# ------------------------------------------------------------------ sitio nuevo
def copiar_sitio(man, sitio, peptidos):
    nunca = [p for p in man["nunca_copiar"] if not (peptidos != "retirar" and p == "*peptid*")]
    copiados = set()
    for r in man["recursos"]:
        rel = r["ruta"]
        if r["estado"] != "permitido":
            continue
        origen = (SITIO / rel).resolve()
        if not origen.is_relative_to(SITIO) or not origen.is_file():
            raise Rechazo(f"Falta un recurso de la lista blanca: {rel}")
        if coincide(rel, nunca):
            raise Rechazo(f"La lista blanca contiene un recurso prohibido: {rel}")
        copiar(origen, sitio / rel)
        copiados.add(rel)
    opcionales = []
    for patron in man["patrones_opcionales"]:
        for origen in sorted(SITIO.glob(patron)):
            rel = origen.relative_to(SITIO).as_posix()
            if origen.is_file() and rel not in copiados and not coincide(rel, nunca):
                copiar(origen, sitio / rel)
                copiados.add(rel)
                opcionales.append(rel)
    return copiados, opcionales


def limpiar_rutas_locales(raiz):
    """Quita rutas absolutas del equipo (nombre de usuario) de los JSON de la copia."""
    def limpia(v):
        if isinstance(v, dict):
            return {k: limpia(x) for k, x in v.items() if not (k == "origen" and isinstance(x, str) and RE_RUTA_LOCAL.search(x))}
        if isinstance(v, list):
            return [limpia(x) for x in v]
        if isinstance(v, str) and RE_RUTA_LOCAL.search(v):
            partes = re.split(r"nanotech-technique-cooccurrence[\\/]+", v)
            if len(partes) > 1:
                return partes[-1].replace("\\", "/")
            return re.split(r"[\\/]+", v)[-1]
        return v

    cambiados = []
    for p in raiz.rglob("*.json"):
        if RE_RUTA_LOCAL.search(p.read_text(encoding="utf-8-sig", errors="replace")):
            guardar(p, limpia(leer(p)))
            cambiados.append(p.relative_to(raiz).as_posix())
    return cambiados


def filtrar_mtt(sitio, excluidos):
    ruta = sitio / "datos" / "mtt_casos.json"
    doc = leer(ruta)
    permitido = lambda f: f["articulo_doi"].lower().replace("doi:", "") not in excluidos
    antes = len(doc["filas"])
    doc["filas"] = [f for f in doc["filas"] if permitido(f)]
    doc["casos_destacados"] = [f for f in doc["casos_destacados"] if permitido(f)]
    doc["nota"] = ("Esta copia no redistribuye las filas por dosis de un artículo con licencia CC BY-NC-ND. "
                   "Las métricas agregadas (MAE) se calcularon con los 3 artículos.")
    guardar(ruta, doc)
    return antes - len(doc["filas"])


def retirar_peptidos(sitio):
    """Segunda barrera: aunque se regeneren las fuentes con permiso, por defecto no se exporta."""
    for nombre in ("cifras", "clasificador07"):
        ruta = sitio / "datos" / (nombre + ".json")
        guardar(ruta, {k: v for k, v in leer(ruta).items() if "peptid" not in k.lower()})
    ruta = sitio / "datos" / "creditos.json"
    guardar(ruta, [r for r in leer(ruta) if "peptid" not in r["id"].lower()])
    for pagina in sitio.glob("*.html"):
        if re.search(r'data-(cifra|contexto-de)="[^"]*peptid', pagina.read_text(encoding="utf-8"), re.I):
            raise Rechazo(f"{pagina.name} todavía pide cifras de péptidos; hay que restaurar la nota neutra.")


# ------------------------------------------------------------------ sitio anterior
def copiar_anterior(man, anterior, raiz):
    cfg = man["sitio_anterior"]
    for nombre in ("web", "presentacion"):
        if not (anterior / nombre / "index.html").is_file():
            raise Rechazo(f"Falta {nombre}/index.html en --anterior.")
    articulos = {a["pmcid"]: a for a in leer(anterior / "web" / "data" / "articulos.json")}
    licencias = {k: a.get("license_epmc", "") for k, a in articulos.items()}
    for f in leer(anterior / "web" / "data" / "figuras.json"):
        if str(f.get("license_allows_image")) == "True":
            licencias.setdefault(f["pmcid"], f.get("license", ""))
    aceptadas = set(cfg["licencias_de_imagen_aceptadas"])
    resumen = {"copiados": 0, "imagenes_sin_licencia": [], "omitidos": 0}
    for carpeta in cfg["carpetas"]:
        base = anterior / carpeta
        if not base.is_dir():
            continue
        for p in archivos(base):
            rel = p.relative_to(anterior).as_posix()
            if coincide(rel, cfg["no_copiar"]):
                resumen["omitidos"] += 1
                continue
            es_imagen = p.suffix.lower() in (".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".tif", ".tiff")
            if es_imagen and (carpeta in ("imagenes", "imagenes_v02") or rel.startswith("web/img/")):
                m = re.search(r"PMC\d+", rel)
                if not m or licencias.get(m.group(0), "").lower() not in aceptadas:
                    resumen["imagenes_sin_licencia"].append(rel)
                    continue
            copiar(p, raiz / rel)
            resumen["copiados"] += 1

    # Logotipo de un tercero sin permiso documentado: se sustituye por texto.
    pres = raiz / "presentacion" / "index.html"
    html, n = re.subn(r"<img[^>]*creditos/kabre\.png[^>]*>", "<strong>Kabré · CeNAT</strong>", pres.read_text(encoding="utf-8"))
    pres.write_text(html, encoding="utf-8")
    resumen["logotipos_sustituidos"] = n

    # El modelo antiguo es otro derivado de DINOv2: necesita licencia y aviso de cambios.
    onnx = raiz / "modelo_onnx"
    if onnx.is_dir():
        copiar(SITIO / DEMO / "LICENSE-DINOv2.txt", onnx / "LICENSE-DINOv2.txt")
        (onnx / "NOTICE.txt").write_text(
            "Los archivos ONNX de esta carpeta son obras derivadas MODIFICADAS de DINOv2 ViT-S/14 (Meta AI),\n"
            "pesos timm vit_small_patch14_dinov2.lvd142m, Apache License 2.0 (ver LICENSE-DINOv2.txt).\n"
            "Cambios de Nano2Predict: ajuste fino completo para 4 clases, ensamble de 3 semillas,\n"
            "exportación a ONNX y cuantización a enteros de 8 bits. Sin respaldo de Meta. Sin garantías.\n",
            encoding="utf-8")
        verif = onnx / "03_verificacion" / "verificacion_onnx.csv"
        if verif.is_file():
            with open(verif, encoding="utf-8-sig", newline="") as f, \
                    open(verif.parent / "CREDITOS_ENTRADAS.csv", "w", encoding="utf-8", newline="") as g:
                salida = csv.writer(g)
                salida.writerow(["archivo", "pmcid", "titulo", "anio", "doi", "licencia", "modificacion"])
                for fila in csv.DictReader(f):
                    pmc = fila["recorte_original"].split("/")[0]
                    a = articulos.get(pmc)
                    if not a or a.get("license_epmc", "").lower() not in aceptadas:
                        raise Rechazo(f"Recorte de verificación sin licencia registrada: {fila['archivo']} ({pmc})")
                    salida.writerow([fila["archivo"], pmc, a["title"], a["year"], a["doi"], a["license_epmc"],
                                     "recorte de panel de la figura"])
    return resumen


# ------------------------------------------------------------------ revisiones
RE_PREFIJO_ID = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:|tit:)", re.I)


def normalizar_id(x):
    """Minúsculas, sin prefijos de DOI (URL, «doi:», «tit:») ni barras iniciales ni puntuación final."""
    x = str(x).strip().lower()
    for _ in range(3):
        x = RE_PREFIJO_ID.sub("", x).lstrip("/")
    return x.rstrip(".,;:)")


def ids_nc_desde_filas(filas):
    """Identificadores (normalizados) que solo aparecen en filas con cláusula NC."""
    solo_nc, resto = set(), set()
    claves = ("id_fila", "serie_id", "grupo_publicacion", "grupo_publicacion_v2")
    for r in filas:
        destino = solo_nc if re.search(r"NC|-NC", r.get("licencia_original", "")) else resto
        destino.update(normalizar_id(r[k]) for k in claves if r.get(k))
    return {x for x in solo_nc - resto if len(x) >= 8}


def identificadores_nc():
    """Identificadores que solo aparecen en filas con cláusula NC de la base (si la copia local existe)."""
    if not CSV_BASE.is_file():
        return None
    csv.field_size_limit(10 ** 9)
    with open(CSV_BASE, encoding="utf-8-sig", newline="") as f:
        return ids_nc_desde_filas(csv.DictReader(f))


# Identificador completo: letras, dígitos y separadores propios de id/DOI/URL.
FICHA = re.compile(r"(?:https?://|doi:|tit:)?[A-Za-z0-9_./()\-:]{8,}", re.I)


def contiene_doi(texto_min, doi):
    """True si `doi` (ya normalizado) aparece en `texto_min` (minúsculas) sin ser parte de un id más largo."""
    i = texto_min.find(doi)
    while i != -1:
        j = i + len(doi)
        antes = texto_min[i - 1] if i else " "
        despues = texto_min[j] if j < len(texto_min) else " "
        if not antes.isalnum() and not despues.isalnum():
            return True
        i = texto_min.find(doi, i + 1)
    return False


def ids_nc_en_texto(t, nc):
    """Identificadores NC presentes en `t`: por token normalizado y, para DOI (10.xxxx/...), por subcadena."""
    comunes = {normalizar_id(m) for m in FICHA.findall(t)} & nc
    tl = t.lower()
    comunes |= {d for d in nc if d.startswith("10.") and "/" in d and contiene_doi(tl, d)}
    return comunes


def doi_excluido_en(texto, excluidos):
    tl = texto.lower()
    return next((d for d in excluidos if d and contiene_doi(tl, d)), None)


def valores_json(v, clave=""):
    if isinstance(v, dict):
        for k, x in v.items():
            yield k, str(k)
            yield from valores_json(x, k)
    elif isinstance(v, list):
        for x in v:
            yield from valores_json(x, clave)
    elif isinstance(v, str):
        yield clave, v


def revisar_contenido(raiz, excluidos, peptidos):
    fallos = []
    nc = identificadores_nc()
    excluidos = {normalizar_id(d) for d in excluidos}
    for p in archivos(raiz):
        rel = p.relative_to(raiz).as_posix()
        nuevo = rel.startswith("sitio/")
        if re.search(r"BASE_INTEGRADA", rel, re.I) or "/datos/fuentes/" in "/" + rel:
            fallos.append(f"archivo fuente prohibido: {rel}")
        if peptidos == "retirar" and "peptid" in rel.lower():
            fallos.append(f"archivo de péptidos: {rel}")
        if p.suffix.lower() not in TEXTO or "/vendor/" in rel:
            continue
        t = p.read_text(encoding="utf-8-sig", errors="replace")
        if peptidos == "retirar" and RE_PEPTIDOS.search(t):
            fallos.append(f"rastro de péptidos en {rel}: {RE_PEPTIDOS.search(t).group(0)}")
        if RE_RUTA_LOCAL.search(t):
            fallos.append(f"ruta local del equipo en {rel}")
        if "EN_B36" in t:
            fallos.append(f"fuente NC (EN_B36) en {rel}")
        if nc:
            comunes = ids_nc_en_texto(t, nc)
            if comunes:
                fallos.append(f"identificadores de filas NC en {rel}: {sorted(comunes)[:3]}")
        if rel == "sitio/datos/publicacion_recursos.json":
            continue
        if nuevo and p.suffix == ".json":
            for clave, valor in valores_json(json.loads(t)):
                if clave != "nota" and doi_excluido_en(valor, excluidos):
                    fallos.append(f"DOI excluido en {rel} (campo {clave})")
                    break
        elif doi_excluido_en(t, excluidos):
            fallos.append(f"DOI excluido en {rel}: {doi_excluido_en(t, excluidos)}")
    return fallos, nc is not None


class Enlaces(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []

    def handle_starttag(self, tag, attrs):
        for k, v in attrs:
            if not v:
                continue
            if k in ("href", "src", "poster", "data-src"):
                self.refs.append(v)
            elif k == "srcset":
                self.refs.extend(x.strip().split()[0] for x in v.split(",") if x.strip())


RE_CADENA = re.compile(r"""(['"`])((?:\.{1,2}/)?[\w\-./]+\.(?:json|js|mjs|css|png|jpe?g|webp|mp4|onnx|wasm|csv|txt|html|md))\1""")


def local(ref):
    return not re.match(r"^([a-z][a-z0-9+.\-]*:|//|#)", ref, re.I)


def unir(base_rel, ref):
    ref = urllib.parse.unquote(ref.split("#")[0].split("?")[0])
    if not ref:
        return None
    r = posixpath.normpath(posixpath.join(posixpath.dirname(base_rel), ref))
    return r + "/" if ref.endswith("/") else r


def recoger_enlaces(raiz):
    """Lista de (origen, [candidatos]). Basta con que responda un candidato."""
    pedidos = [("(raíz)", ["index.html"]), ("(raíz)", ["sitio/"])]
    paginas = list(raiz.glob("sitio/*.html")) + list(raiz.glob("web/*.html")) + list(raiz.glob("presentacion/*.html"))
    for p in paginas:
        rel = p.relative_to(raiz).as_posix()
        h = Enlaces()
        h.feed(p.read_text(encoding="utf-8", errors="replace"))
        pedidos += [(rel, [unir(rel, r)]) for r in h.refs if local(r) and unir(rel, r)]
    scripts = [p for d in ("sitio/assets/js", "sitio/componentes") for p in (raiz / d).glob("*.js")]
    scripts += list((raiz / "web").glob("*.js")) + list((raiz / "presentacion").glob("*.js"))
    for p in scripts:
        rel = p.relative_to(raiz).as_posix()
        pagina = rel.split("/")[0] + "/x.html"
        codigo = re.sub(r"/\*.*?\*/|^\s*//[^\n]*", "", p.read_text(encoding="utf-8", errors="replace"), flags=re.S | re.M)
        for _, ref in RE_CADENA.findall(codigo):
            if "/" not in ref and not ref.endswith((".json", ".onnx")):
                continue  # nombres sueltos: extensiones de descarga o texto
            candidatos = [unir(rel, ref), unir(pagina, ref), unir("sitio/" + DEMO + "x", ref)]
            pedidos.append((rel, [c for c in candidatos if c]))
    sitio = raiz / "sitio"
    for e in leer(sitio / DEMO / "ejemplos" / "ejemplos_meta.json"):
        pedidos.append(("ejemplos_meta.json", ["sitio/" + DEMO + "ejemplos/" + e["archivo"]]))
    for e in leer(sitio / DEMO / "precalculado.json")["ejemplos"]:
        pedidos.append(("precalculado.json", ["sitio/" + DEMO + "ejemplos/" + e["archivo"]]))
    for c in leer(sitio / "datos/mascaras/casos.json")["casos"]:
        for k in ("original", "mapa_ids"):
            pedidos.append(("casos.json", ["sitio/datos/mascaras/" + c["archivos"][k]]))
    for m in leer(sitio / "assets/img/manifiesto_imagenes.json"):
        pedidos += [("manifiesto_imagenes.json", ["sitio/assets/" + v]) for v in m["variantes"]]
    pedidos.append(("demo07.js", ["sitio/" + DEMO + "clasificador07_web.onnx"]))
    return pedidos


class Silencioso(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def revisar_enlaces(raiz, anterior=None):
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Silencioso, directory=str(raiz)))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{servidor.server_address[1]}/"
    cache = {}

    def responde(rel):
        if rel.startswith(".."):
            return False
        if rel not in cache:
            try:
                pedido = urllib.request.Request(base + urllib.parse.quote("" if rel in (".", "./") else rel), method="HEAD")
                with urllib.request.urlopen(pedido, timeout=20) as r:
                    cache[rel] = r.status == 200
            except urllib.error.URLError:
                cache[rel] = False
        return cache[rel]

    try:
        rotos = sorted({(o, c[0]) for o, c in recoger_enlaces(raiz) if not any(responde(x) for x in c)})
    finally:
        servidor.shutdown()
        servidor.server_close()

    # Referencias del sitio anterior que ya faltaban en lo publicado: se informan, no bloquean.
    heredados = []
    if anterior:
        crudos = {}
        for origen, c in recoger_enlaces(raiz):
            crudos.setdefault((origen, c[0]), set()).update(c)
        heredados = [r for r in rotos if r[0].split("/")[0] in ("web", "presentacion")
                     and not any((anterior / x).is_file() for x in crudos[r])]
        rotos = [r for r in rotos if r not in heredados]

    # Imágenes que el Atlas pide desde sus datos (son miles: se comprueba que existan en disco).
    faltan_atlas = total_atlas = 0
    for nombre, campo in (("figuras.json", "image_web"), ("paneles_recortados.json", "crop_web")):
        ruta = raiz / "web" / "data" / nombre
        if ruta.is_file():
            for fila in leer(ruta):
                valor = fila.get(campo)
                if valor:
                    total_atlas += 1
                    rel = unir("web/x.html", valor)
                    faltan_atlas += not (rel and (raiz / rel).is_file())
    return rotos, heredados, len(cache), total_atlas, faltan_atlas


def main():
    for flujo in (sys.stdout, sys.stderr):
        flujo.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("destino", type=Path, help="carpeta de salida nueva, fuera del sitio fuente")
    ap.add_argument("--anterior", type=Path, help="copia local del sitio ya publicado (rama gh-pages)")
    ap.add_argument("--peptidos", choices=["retirar", "publicar-con-permiso"], default="retirar")
    ap.add_argument("--permiso", type=Path, help="documento con el permiso escrito (obligatorio para publicar péptidos)")
    a = ap.parse_args()
    destino = a.destino.resolve()
    anterior = a.anterior.resolve() if a.anterior else None
    if destino.exists() or destino.is_relative_to(SITIO) or (anterior and destino.is_relative_to(anterior)):
        ap.error("El destino debe ser nuevo y estar fuera de las carpetas de entrada.")
    if a.peptidos != "retirar":
        if not (a.permiso and a.permiso.is_file()):
            ap.error("Para publicar péptidos hace falta --permiso con el documento escrito.")
        if not any("peptid" in k for k in leer(SITIO / "datos" / "cifras.json")):
            ap.error("Las fuentes no tienen el contenido reactivado; siga docs/LICENCIAS_Y_COMPONENTES.md.")

    man = leer(MANIFIESTO)
    excluidos = {r["doi"].lower() for r in man["doi_excluidos"]}
    destino.parent.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(dir=destino.parent, ignore_cleanup_errors=True) as tmp:
            raiz = Path(tmp) / "pages"
            sitio = raiz / "sitio"
            sitio.mkdir(parents=True)
            copiados, opcionales = copiar_sitio(man, sitio, a.peptidos)
            retiradas = filtrar_mtt(sitio, excluidos)
            if a.peptidos == "retirar":
                retirar_peptidos(sitio)
            res_ant = copiar_anterior(man, anterior, raiz) if anterior else None
            limpios = limpiar_rutas_locales(raiz)
            (raiz / ".nojekyll").write_text("", encoding="utf-8")
            (raiz / "index.html").write_text(
                '<!doctype html><html lang="es"><meta charset="utf-8"><title>Nano2Predict</title>'
                '<meta http-equiv="refresh" content="0;url=sitio/"><a href="sitio/">Abrir Nano2Predict</a></html>',
                encoding="utf-8")

            reales = {p.relative_to(sitio).as_posix() for p in archivos(sitio)}
            if reales != copiados:
                raise Rechazo(f"La copia tiene archivos fuera de la lista: {sorted(reales ^ copiados)[:10]}")
            fallos, con_nc = revisar_contenido(raiz, excluidos, a.peptidos)
            rotos, heredados, probadas, total_atlas, faltan_atlas = revisar_enlaces(raiz, anterior)

            print(f"Sitio nuevo: {len(copiados)} archivos ({len(opcionales)} por patrón opcional).")
            for r in opcionales:
                print("  opcional:", r)
            avisos = sorted(r["ruta"] for r in man["recursos"] if r.get("advertencia"))
            print(f"Recursos con decisión humana pendiente (se copian): {len(avisos)}; ver docs/LICENCIAS_Y_COMPONENTES.md.")
            print(f"Filas MTT retiradas por DOI excluido: {retiradas}")
            print(f"Péptidos: {a.peptidos}")
            print(f"Rutas locales limpiadas en: {limpios}")
            if res_ant:
                print(f"Sitio anterior: {res_ant['copiados']} copiados, {res_ant['omitidos']} omitidos, "
                      f"{len(res_ant['imagenes_sin_licencia'])} imágenes sin licencia registrada (no copiadas), "
                      f"{res_ant['logotipos_sustituidos']} logotipo(s) sustituido(s).")
                for r in res_ant["imagenes_sin_licencia"][:10]:
                    print("  sin licencia:", r)
            else:
                print("Sin --anterior: no se incluye el sitio ya publicado.")
            print(f"Cruce con filas NC de la base: {'hecho' if con_nc else 'NO HECHO (falta el CSV local)'}")
            print(f"Enlaces locales probados por HTTP: {probadas}; rotos: {len(rotos)}")
            for origen, ref in rotos[:40]:
                print(f"  roto: {origen} -> {ref}")
            if heredados:
                print(f"Referencias que ya faltaban en el sitio publicado (no bloquean): {len(heredados)}")
                for origen, ref in heredados:
                    print(f"  heredada: {origen} -> {ref}")
            if total_atlas:
                print(f"Imágenes citadas por los datos del Atlas: {total_atlas}; ausentes: {faltan_atlas}")
            for f in fallos[:40]:
                print("  FALLO:", f)
            if not con_nc:
                raise Rechazo("No se pudo cruzar con las filas NC.")
            if fallos or rotos or faltan_atlas:
                raise Rechazo(f"{len(fallos)} fallos de contenido, {len(rotos)} enlaces rotos, {faltan_atlas} imágenes ausentes.")
            raiz.rename(destino)
    except Rechazo as e:
        print("COPIA RECHAZADA:", e, file=sys.stderr)
        sys.exit(1)
    print(f"Copia preparada en {destino} (no se publicó nada).")


if __name__ == "__main__":
    main()
