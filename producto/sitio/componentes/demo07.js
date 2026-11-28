// Demo del clasificador de morfología 07 (Nano2Predict). Módulo ES.
// Corre en el navegador con onnxruntime-web; nada de lo que subas sale de tu equipo.
// Uso: import { montarDemo07 } from './demo07.js'; montarDemo07(elemento, { /* opciones */ });
// Opciones: modeloUrl, ortUrl (carpeta del vendor), datosUrl (carpeta modelos/clasificador07/), aviso.

const CLASES = ["Biological", "Fibres", "Films_Coated_Surface", "Nanowires", "Particles", "Porous_Sponge", "Powder"];
const ETIQ = { Particles: "Partículas", Powder: "Polvo", Fibres: "Fibras", Nanowires: "Nanocables",
  Porous_Sponge: "Poroso/esponja", Films_Coated_Surface: "Películas/superficies", Biological: "Biológico" };
const ORDEN = ["Particles", "Powder", "Fibres", "Nanowires", "Porous_Sponge", "Films_Coated_Surface", "Biological"];
const MEDIA = [0.485, 0.456, 0.406], DESV = [0.229, 0.224, 0.225];
const TAM = 224;
const AVISO = "Resultado exploratorio: F1 macro 0,369 en TEM y 0,619 en SEM con artículos reservados; etiquetas de entrenamiento mayoritariamente asistidas por IA.";

const CSS = `
.demo07 .demo07-fila{display:flex;flex-wrap:wrap;gap:1rem;align-items:flex-start}
.demo07 .demo07-izq{flex:1 1 280px;min-width:0}
.demo07 .demo07-der{flex:1 1 320px;min-width:0}
.demo07 .demo07-miniaturas{display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0;padding:0;list-style:none}
.demo07 .demo07-mini{padding:0;border:2px solid transparent;border-radius:6px;background:none;cursor:pointer;line-height:0}
.demo07 .demo07-mini img{width:56px;height:56px;object-fit:cover;border-radius:4px;display:block}
.demo07 .demo07-mini[aria-pressed="true"]{border-color:currentColor}
.demo07 .demo07-mini:focus-visible{outline:3px solid currentColor;outline-offset:2px}
.demo07 .demo07-vista{width:100%;max-width:420px;aspect-ratio:1/1;object-fit:contain;background:#fff;border:1px solid rgba(128,128,128,.4);border-radius:6px;display:block}
.demo07 .demo07-acciones{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.6rem 0}
.demo07 progress{width:100%;max-width:420px;height:.8rem}
.demo07 .demo07-barras{list-style:none;margin:.5rem 0;padding:0}
.demo07 .demo07-barras li{display:grid;grid-template-columns:minmax(8.5rem,11rem) 1fr 3.6rem;gap:.5rem;align-items:center;margin:.25rem 0;font-size:.95rem}
.demo07 .demo07-pista{height:.9rem;background:rgba(128,128,128,.25);border-radius:4px;overflow:hidden}
.demo07 .demo07-relleno{display:block;height:100%;background:currentColor;opacity:.55;border-radius:4px;width:0;transition:width .25s}
.demo07 li.demo07-top .demo07-relleno{opacity:1}
.demo07 li.demo07-top{font-weight:600}
.demo07 .demo07-valor{text-align:right;font-variant-numeric:tabular-nums}
.demo07 .demo07-marca{display:inline-block;padding:.1rem .5rem;border:1px solid currentColor;border-radius:999px;font-size:.8125rem;margin-right:.4rem}
.demo07 .demo07-meta{font-size:.85rem;opacity:.9;margin:.3rem 0}
.demo07 .demo07-estado{min-height:1.4em;margin:.3rem 0}
@media (prefers-reduced-motion:reduce){.demo07 .demo07-relleno{transition:none}}
@media (max-width:480px){.demo07 .demo07-barras li{grid-template-columns:7rem 1fr 3.2rem;font-size:.85rem}}
`;

const fmt = (x, d = 1) => (x * 100).toFixed(d).replace(".", ",") + " %";
const mb = (b) => (b / 1e6).toFixed(0);

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v; else if (k === "texto") e.textContent = v; else e.setAttribute(k, v);
  }
  for (const h of hijos) if (h != null) e.append(h);
  return e;
}

function cargarScript(url) {
  return new Promise((ok, mal) => {
    if (window.ort) return ok();
    const s = document.createElement("script");
    s.src = url; s.onload = () => ok(); s.onerror = () => mal(new Error("No se pudo cargar onnxruntime-web"));
    document.head.append(s);
  });
}

// Preprocesado equivalente al de Python (USO_DEL_MODELO.md): relleno blanco a cuadrado -> 224 -> normalizar ImageNet.
// El lienzo escala con imageSmoothingQuality 'high'; si la reducción es grande se hace por mitades (antialias).
export function preprocesar(fuente) {
  const w = fuente.naturalWidth || fuente.width, h = fuente.naturalHeight || fuente.height;
  const l = Math.max(w, h), s = TAM / l;
  const dw = Math.max(1, Math.round(w * s)), dh = Math.max(1, Math.round(h * s));
  let actual = fuente, cw = w, ch = h;
  while (Math.max(cw, ch) >= 2 * TAM) {
    const nw = Math.ceil(cw / 2), nh = Math.ceil(ch / 2);
    const c = document.createElement("canvas"); c.width = nw; c.height = nh;
    const g = c.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.fillStyle = "#fff"; g.fillRect(0, 0, nw, nh); g.drawImage(actual, 0, 0, nw, nh);
    actual = c; cw = nw; ch = nh;
  }
  const c = document.createElement("canvas"); c.width = TAM; c.height = TAM;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = "#fff"; g.fillRect(0, 0, TAM, TAM);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(actual, Math.floor((TAM - dw) / 2), Math.floor((TAM - dh) / 2), dw, dh);
  const px = g.getImageData(0, 0, TAM, TAM).data, n = TAM * TAM, out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[k * n + i] = (px[i * 4 + k] / 255 - MEDIA[k]) / DESV[k];
  return out;
}

export function montarDemo07(contenedor, opciones = {}) {
  const base = new URL(opciones.datosUrl || "../modelos/clasificador07/", import.meta.url);
  const modeloUrl = new URL(opciones.modeloUrl || "clasificador07_web.onnx", base).href;
  const ortUrl = new URL(opciones.ortUrl || "../assets/vendor/onnxruntime-web/", import.meta.url);
  const aviso = opciones.aviso || AVISO;

  if (!document.getElementById("demo07-estilos")) document.head.append(el("style", { id: "demo07-estilos", texto: CSS }));
  contenedor.classList.add("demo07");
  contenedor.textContent = "";

  const est = { ejemplos: [], sel: null, imagen: null, sesion: null, backend: null, precalc: null, cargando: false };

  const vista = el("img", { class: "demo07-vista", alt: "Imagen seleccionada para clasificar", src: "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" });
  const lista = el("ul", { class: "demo07-miniaturas", "aria-label": "Ejemplos" });
  const meta = el("p", { class: "demo07-meta" });
  const archivo = el("input", { type: "file", accept: "image/*", id: "demo07-archivo-" + Math.random().toString(36).slice(2, 7) });
  const lblArchivo = el("label", { for: archivo.id, texto: "O sube una micrografía de tu equipo (no se envía a ningún servidor): " });
  const btnModelo = el("button", { type: "button", class: "boton demo07-btn", texto: "Cargar modelo" });
  const btnClasificar = el("button", { type: "button", class: "boton demo07-btn", texto: "Clasificar en el navegador" });
  const prog = el("progress", { max: "1", value: "0", hidden: "", "aria-label": "Progreso de descarga del modelo" });
  const estado = el("p", { class: "demo07-estado", role: "status", "aria-live": "polite" });
  const marca = el("p", { class: "demo07-meta" });
  const barras = el("ul", { class: "demo07-barras", "aria-label": "Probabilidad por clase" });
  const tiempo = el("p", { class: "demo07-meta" });
  const avisoEl = el("p", { class: "aviso", role: "note", texto: aviso });
  if (!opciones.aviso && window.N2P) {
    // En el sitio, las cifras salen de datos/cifras.json (nucleo.js las rellena).
    avisoEl.innerHTML = 'Resultado exploratorio: F1 macro <span data-cifra="c07_f1_tem"></span> en TEM y ' +
      '<span data-cifra="c07_f1_sem"></span> en SEM con artículos reservados; etiquetas de entrenamiento mayoritariamente asistidas por IA.';
  }

  contenedor.append(
    el("div", { class: "tarjeta" },
      el("div", { class: "demo07-fila" },
        el("div", { class: "demo07-izq" },
          el("p", { class: "demo07-meta", texto: "Elige un ejemplo:" }), lista, vista, meta,
          el("p", {}, lblArchivo, archivo)),
        el("div", { class: "demo07-der" },
          el("div", { class: "demo07-acciones" }, btnModelo, btnClasificar), prog, estado, marca, barras, tiempo)),
      avisoEl));

  function pintar(probs, origen) {
    barras.textContent = "";
    const top = ORDEN.reduce((a, c) => (probs[c] > probs[a] ? c : a), ORDEN[0]);
    for (const c of ORDEN) {
      const p = probs[c] ?? 0;
      barras.append(el("li", { class: c === top ? "demo07-top" : "" },
        el("span", { texto: ETIQ[c] }),
        el("span", { class: "demo07-pista", "aria-hidden": "true" }, el("span", { class: "demo07-relleno", style: `width:${(p * 100).toFixed(1)}%` })),
        el("span", { class: "demo07-valor", texto: fmt(p) })));
    }
    marca.textContent = "";
    marca.append(el("span", { class: "demo07-marca", texto: origen === "vivo" ? "en vivo" : "precalculado" }),
      origen === "vivo" ? `Ejecutado en tu navegador (${est.backend}).` : "Valores calculados de antemano con el modelo original en Python.");
    if (origen === "vivo" && !est.sel) {
      marca.append(el("br"), "El modelo solo conoce siete clases de micrografías SEM y TEM y asigna una de ellas a cualquier imagen, aunque no sea una micrografía o quede fuera de su dominio.");
    }
  }

  function mostrarPrecalc() {
    const e = est.sel;
    if (e && est.precalc?.[e.id]) { pintar(est.precalc[e.id], "precalculado"); tiempo.textContent = ""; }
    else { barras.textContent = ""; marca.textContent = ""; tiempo.textContent = ""; }
  }

  function elegir(e) {
    est.sel = e; est.imagen = null;
    for (const b of lista.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.id === e.id));
    const src = new URL("ejemplos/" + e.archivo, base).href;
    vista.alt = `Micrografía de ejemplo: ${e.nombre}`;
    const im = new Image();
    im.onload = () => { est.imagen = im; vista.src = src; };
    im.onerror = () => { estado.textContent = "No se pudo abrir la imagen del ejemplo."; };
    im.src = src;
    meta.textContent = `${e.nombre} · ${e.tecnica} · referencia: ${ETIQ[e.clase_ref] || e.clase_ref}` +
      (e.credito ? ` · ${e.credito}` : "") + (e.licencia ? ` (${e.licencia})` : "");
    mostrarPrecalc();
  }

  async function cargarModelo() {
    if (est.sesion || est.cargando) return;
    est.cargando = true; btnModelo.disabled = true; prog.hidden = false; prog.value = 0;
    try {
      estado.textContent = "Cargando el motor de inferencia…";
      await cargarScript(new URL("ort.min.js", ortUrl).href);
      window.ort.env.wasm.wasmPaths = ortUrl.href;
      estado.textContent = "Descargando el modelo…";
      const r = await fetch(modeloUrl);
      if (!r.ok) throw new Error(`El modelo no está disponible (HTTP ${r.status})`);
      const total = +r.headers.get("Content-Length") || 0, partes = []; let rec = 0;
      const lector = r.body.getReader();
      for (;;) {
        const { done, value } = await lector.read(); if (done) break;
        partes.push(value); rec += value.length;
        if (total) { prog.value = rec / total; estado.textContent = `Descargando el modelo… ${mb(rec)} de ${mb(total)} MB`; }
        else estado.textContent = `Descargando el modelo… ${mb(rec)} MB`;
      }
      const buf = new Uint8Array(rec); let o = 0; for (const p of partes) { buf.set(p, o); o += p.length; }
      estado.textContent = "Preparando el modelo…";
      let sesion = null;
      if (navigator.gpu) {
        try { sesion = await window.ort.InferenceSession.create(buf, { executionProviders: ["webgpu"] }); est.backend = "WebGPU"; } catch { sesion = null; }
      }
      if (!sesion) { sesion = await window.ort.InferenceSession.create(buf, { executionProviders: ["wasm"] }); est.backend = "WASM (CPU)"; }
      est.sesion = sesion; prog.value = 1;
      estado.textContent = `Modelo listo (${est.backend}).`;
      btnModelo.textContent = "Modelo cargado";
    } catch (err) {
      console.warn("demo07:", err);
      estado.textContent = "No se pudo cargar el modelo; se muestran las predicciones precalculadas.";
      btnModelo.disabled = false; mostrarPrecalc();
    } finally { est.cargando = false; prog.hidden = true; }
  }

  async function clasificar() {
    if (!est.imagen) { estado.textContent = "Elige un ejemplo o sube una imagen."; return; }
    if (!est.sesion) { await cargarModelo(); if (!est.sesion) return; }
    try {
      estado.textContent = "Clasificando…";
      await new Promise((r) => setTimeout(r, 30));
      const t0 = performance.now();
      const x = new window.ort.Tensor("float32", preprocesar(est.imagen), [1, 3, TAM, TAM]);
      const sal = await est.sesion.run({ entrada: x });
      const v = sal.probabilidades.data, probs = {};
      CLASES.forEach((c, i) => (probs[c] = v[i]));
      const ms = performance.now() - t0;
      pintar(probs, "vivo"); estado.textContent = "Listo.";
      tiempo.textContent = `Tiempo de inferencia: ${ms.toFixed(0)} ms (${est.backend}).`;
    } catch (err) {
      console.warn("demo07:", err); estado.textContent = "Falló la inferencia en el navegador."; mostrarPrecalc();
    }
  }

  btnModelo.addEventListener("click", cargarModelo);
  btnClasificar.addEventListener("click", clasificar);
  archivo.addEventListener("change", () => {
    const f = archivo.files && archivo.files[0]; if (!f) return;
    // Un archivo nuevo invalida la imagen anterior: si falla la lectura no debe clasificarse la previa.
    est.sel = null; est.imagen = null;
    for (const b of lista.querySelectorAll("button")) b.setAttribute("aria-pressed", "false");
    barras.textContent = ""; marca.textContent = ""; tiempo.textContent = "";
    if (est.url) URL.revokeObjectURL(est.url);
    const url = est.url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const w = im.naturalWidth, h = im.naturalHeight;
      if (!w || !h) { estado.textContent = "La imagen no tiene dimensiones válidas."; meta.textContent = ""; return; }
      if (Math.min(w, h) < 32) { estado.textContent = `La imagen es demasiado pequeña (${w}×${h} px; mínimo 32 px por lado).`; meta.textContent = ""; return; }
      est.imagen = im; vista.src = url; vista.alt = "Imagen subida por ti";
      meta.textContent = `Imagen propia: ${f.name} (se procesa solo en tu navegador).`;
      estado.textContent = est.sesion ? "Pulsa «Clasificar»." : "Carga el modelo y pulsa «Clasificar».";
    };
    im.onerror = () => { estado.textContent = "No se pudo leer ese archivo como imagen."; meta.textContent = ""; };
    im.src = url;
  });

  (async () => {
    try {
      const d = await (await fetch(new URL("precalculado.json", base))).json();
      est.ejemplos = d.ejemplos; est.precalc = Object.fromEntries(d.ejemplos.map((e) => [e.id, e.probabilidades]));
      if (d.tamano_modelo_MB) btnModelo.textContent = `Cargar modelo (≈${Math.round(d.tamano_modelo_MB)} MB)`;
      for (const e of est.ejemplos) {
        const b = el("button", { type: "button", class: "demo07-mini", "data-id": e.id, "aria-pressed": "false", "aria-label": `${e.nombre}, ${e.tecnica}`, title: e.nombre },
          el("img", { src: new URL("ejemplos/" + e.archivo, base).href, alt: "", loading: "lazy" }));
        b.addEventListener("click", () => elegir(e));
        lista.append(el("li", {}, b));
      }
      if (est.ejemplos.length) elegir(est.ejemplos[0]);
    } catch (err) {
      console.warn("demo07:", err); estado.textContent = "No se pudieron cargar los ejemplos.";
    }
  })();
}
