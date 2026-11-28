"""Entrena el predictor estático sin modificar los insumos de Bryan.

Reproducción: python entrenar.py --archivo-cierre RUTA_ZIP --repo-fuentes RUTA_REPO
Los insumos son ZIP versionados y la copia CSV; no requiere red ni pickles.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import platform
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import cohen_kappa_score, mean_absolute_error, r2_score, roc_auc_score
from sklearn.model_selection import GroupKFold
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor, NearestNeighbors

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1]
OUT = SITE / 'datos/predictor'
SEED = 20261125
C = ['nuc_frac_atom_O', 'nuc_n_elementos', 'nuc_Z_medio', 'nuc_grupo_medio',
     'nuc_periodo_medio', 'nuc_en_pauling_media', 'nuc_en_pauling_rango']
INPUTS = []


def sha(data):
    return hashlib.sha256(data).hexdigest()


def clean(v):
    if isinstance(v, dict):
        return {str(k): clean(x) for k, x in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [clean(x) for x in v]
    if isinstance(v, (np.integer,)): return int(v)
    if isinstance(v, (np.bool_,)): return bool(v)
    if isinstance(v, (float, np.floating)):
        return float(v) if np.isfinite(v) else None
    if pd.isna(v): return None
    return v


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(clean(value), ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')


def member(z, name, origin):
    data = z.read(name)
    INPUTS.append({'archivo': origin + '::' + name, 'sha256': sha(data), 'bytes': len(data)})
    return data


def csvzip(z, name, origin):
    return pd.read_csv(io.BytesIO(member(z, name, origin)), low_memory=False)


def readfile(path):
    data = path.read_bytes()
    try:
        rel = path.resolve().relative_to(HERE.parents[3]).as_posix()
    except ValueError:
        rel = path.name
    INPUTS.append({'archivo': rel, 'sha256': sha(data), 'bytes': len(data)})
    return pd.read_csv(io.BytesIO(data), low_memory=False)


class VecinosConEmpates:
    """kNN ponderado por 1/distancia que incluye todos los empates en la k-ésima distancia.
    El de scikit-learn elige arbitrariamente entre filas idénticas, frecuentes en ecotox."""
    def __init__(self, k, clasificador):
        self.k, self.clasificador = k, clasificador

    def fit(self, x, y):
        self.x, self.y = np.asarray(x, float), np.asarray(y)
        if self.clasificador:
            self.classes_ = np.unique(self.y)
        return self

    def _pesos(self, q):
        d = np.sqrt(((self.x - q) ** 2).sum(axis=1))
        corte = np.partition(d, self.k - 1)[self.k - 1]
        cero = d <= 1e-9
        if cero.any():
            return cero.astype(float)
        return np.where(d <= corte + 1e-9, 1 / np.where(d > 0, d, 1), 0.0)

    def predict(self, x):
        out = []
        for q in np.asarray(x, float):
            w = self._pesos(q)
            out.append(float(w @ self.y / w.sum()))
        return np.array(out)

    def predict_proba(self, x):
        out = []
        for q in np.asarray(x, float):
            w = self._pesos(q)
            out.append([w[self.y == c].sum() / w.sum() for c in self.classes_])
        return np.array(out)


def encode_fit(d, numeric, categorical):
    spec = {'numericas': numeric, 'categoricas': {c: sorted(d[c].fillna('sin_dato').astype(str).unique()) for c in categorical}}
    a = encode_raw(d, spec)
    spec['media'] = a.mean(axis=0).tolist()
    sd = a.std(axis=0)
    spec['escala'] = np.where(sd > 1e-12, sd, 1).tolist()
    return spec, encode(d, spec)


def encode_raw(d, spec):
    values = [d[spec['numericas']].to_numpy(dtype=float)]
    for c, levels in spec['categoricas'].items():
        v = d[c].fillna('sin_dato').astype(str).to_numpy()
        values.append(np.column_stack([v == level for level in levels]).astype(float))
    return np.column_stack(values)


def encode(d, spec):
    return (encode_raw(d, spec) - np.array(spec['media'])) / np.array(spec['escala'])


def fit(d, numeric, categorical, classifier=False):
    spec, x = encode_fit(d, numeric, categorical)
    shared = dict(n_estimators=64, max_depth=10, min_samples_leaf=5, random_state=SEED, n_jobs=1)
    if classifier:
        estimators = [ExtraTreesClassifier(**shared), RandomForestClassifier(**shared),
                      VecinosConEmpates(min(15, len(d)), True)]
    else:
        estimators = [ExtraTreesRegressor(**shared), RandomForestRegressor(**shared),
                      VecinosConEmpates(min(15, len(d)), False)]
    for e in estimators: e.fit(x, d.objetivo.to_numpy())
    return spec, estimators, x


def predict(estimators, x, classifier=False):
    if not classifier: return np.mean([e.predict(x) for e in estimators], axis=0)
    preds = []
    for e in estimators:
        p = np.zeros((len(x), 4))
        for j, c in enumerate(e.classes_): p[:, int(c)-1] = e.predict_proba(x)[:, j]
        preds.append(p)
    return np.mean(preds, axis=0)


def score(y, p, classifier):
    if classifier:
        pred = np.argmax(p, axis=1) + 1
        auc = roc_auc_score(np.array(y) == 4, p[:, 3]) if len(set(np.array(y) == 4)) > 1 else np.nan
        return {'kappa': cohen_kappa_score(y, pred, weights='quadratic', labels=[1,2,3,4]), 'auc': auc,
                'acierto': float(np.mean(y == pred))}
    return {'mae': mean_absolute_error(y, p), 'r2': r2_score(y, p)}


def bootstrap(d, p, classifier):
    # Cada remuestreo conserva todas las observaciones de cada artículo.
    idx = [np.flatnonzero(d.publicacion.to_numpy() == g) for g in sorted(d.publicacion.unique())]
    rng = np.random.default_rng(SEED)
    vals = []
    for _ in range(1000):
        use = np.concatenate([idx[i] for i in rng.integers(0, len(idx), len(idx))])
        vals.append(score(d.objetivo.to_numpy()[use], p[use], classifier))
    return {k: np.nanquantile([v[k] for v in vals], [.025, .975]).tolist() for k in vals[0]}


def validate(d, numeric, categorical, classifier, group):
    groups = d[group].to_numpy()
    if len(set(groups)) < 2:
        return {'estado': 'no_estimable', 'motivo': 'Solo una composición; no existe validación dejando una composición fuera.'}, None
    p = np.zeros((len(d), 4)) if classifier else np.zeros(len(d))
    null = np.zeros_like(p)
    foldid = np.zeros(len(d), dtype=int)
    for fold, (tr, te) in enumerate(GroupKFold(min(5, len(set(groups)))).split(d, groups=groups)):
        a, b = d.iloc[tr], d.iloc[te]
        assert not set(a[group]) & set(b[group])
        spec, estimators, _ = fit(a, numeric, categorical, classifier)
        p[te] = predict(estimators, encode(b, spec), classifier)
        foldid[te] = fold
        if classifier:
            prior = a.objetivo.value_counts(normalize=True)
            null[te] = [prior.get(k, 0) for k in range(1, 5)]
        else: null[te] = a.objetivo.median()
    metrics = {'estado': 'calculado', **score(d.objetivo.to_numpy(), p, classifier),
               'n': len(d), 'series': d.serie_id.nunique(), 'articulos': d.publicacion.nunique(),
               'composiciones': d.material_grupo.nunique(), 'ic95': bootstrap(d, p, classifier),
               'comparador': {'nombre': 'frecuencia de tiers del ajuste' if classifier else 'mediana del ajuste',
                              **score(d.objetivo.to_numpy(), null, classifier)},
               'particion': f'GroupKFold ({min(5,len(set(groups)))} particiones), grupos por ' + ('artículo' if group == 'publicacion' else 'composición'),
               'ponderacion': 'Cada observación tiene igual peso; IC por remuestreo de artículos (1000 remuestras).',
               'semilla': SEED}
    if not classifier:
        art = pd.DataFrame({'articulo': d.publicacion, 'error': np.abs(d.objetivo.to_numpy() - p)}).groupby('articulo').error.mean()
        metrics['mae_por_articulo'] = art.mean()
    details = d[['id_fila', 'serie_id', 'publicacion', 'material_grupo', 'objetivo']].copy()
    details['fold'] = foldid
    details['prediccion'] = np.argmax(p, axis=1)+1 if classifier else p
    details['referencia'] = np.argmax(null, axis=1)+1 if classifier else null
    for i in range(4) if classifier else []: details[f'p{i+1}'] = p[:, i]
    metrics['_p'], metrics['_null'] = p, null
    return metrics, details


def export_tree(estimator, classes=None):
    t = estimator.tree_
    value = t.value[:, 0, :]
    if classes is not None:
        val = np.zeros((t.node_count, 4))
        for j, c in enumerate(classes): val[:, int(c)-1] = value[:, j]
        sums = val.sum(axis=1, keepdims=True)
        value = np.divide(val, sums, out=np.zeros_like(val), where=sums != 0)
    else: value = value[:, 0]
    return {'izquierda': t.children_left.tolist(), 'derecha': t.children_right.tolist(),
            'variable': t.feature.tolist(), 'umbral': t.threshold.tolist(), 'valor': value.tolist()}


def export_model(spec, estimators, x, d, classifier):
    trees = []
    for e in estimators[:2]:
        # sklearn usa índices 0..k-1 en árboles de bosques clasificadores.
        trees.append([export_tree(t, e.classes_ if classifier else None) for t in e.estimators_])
    nn = NearestNeighbors(n_neighbors=min(2, len(d))).fit(x)
    distances = nn.kneighbors(x)[0][:, -1]
    return {'version': 1, 'tipo': 'clasificacion' if classifier else 'regresion',
            'transformacion': spec, 'pesos': [1/3,1/3,1/3], 'bosques': trees,
            'knn': {'k': min(15,len(d)), 'x': x.tolist(), 'y': d.objetivo.tolist()},
            'distancias_entrenamiento': np.sort(distances).tolist(),
            'intervalo': None}


def descriptor(value=None, unit='', source='sin dato', state='ausente', confidence='sin dato', note=''):
    if pd.isna(value): value = None
    return {'valor': value, 'unidad': unit, 'origen': source, 'estado': state if value is not None else 'ausente',
            'confianza': confidence if value is not None else 'sin dato', 'nota': note}


def reserve(outer):
    """Reserva congelada: 47 dosis, 6 curvas, 3 artículos que ningún ajuste ve."""
    frozen = json.loads(member(outer, '01_toxicologia/reserva_congelada.json', 'cierre'))
    mtt = zipfile.ZipFile(io.BytesIO(member(outer, '01_toxicologia/NANO2PREDICT_MTT_PROTOCOLO_2026-11-25.zip', 'cierre')))
    original = member(mtt, 'reserva_original/mtt_externo_curvas.csv', 'mtt_protocolo')
    assert sha(original) == frozen['huellas']['mtt_externo_curvas.csv'], 'La reserva congelada cambió.'
    raw = pd.read_csv(io.BytesIO(original), encoding='utf-8', encoding_errors='replace')
    paired = csvzip(mtt, 'predicciones_pareadas.csv', 'mtt_protocolo')
    test = raw[raw.id_fila.isin(paired.id_fila)].reset_index(drop=True)
    assert len(test) == 47 and test.publicacion.nunique() == 3
    test['log_dosis'] = np.log1p(test.dosis_mg_L)
    test['log_tiempo'] = np.log1p(24.0)
    return test


def curve_mae(test, p):
    """MAE por curva y después con peso igual por artículo (convención de Bryan)."""
    z = test[['publicacion', 'serie_id']].copy()
    z['e'] = np.abs(test.objetivo.to_numpy() - p)
    return float(z.groupby(['publicacion', 'serie_id']).e.mean().groupby('publicacion').mean().mean())


def reconstruct(train, test, core):
    """Configuración del código v3 de Bryan (validar.py): Extra Trees de 160 árboles,
    hoja mínima 5, sin pesos, con dosis, tiempo y línea como contexto."""
    test = test.copy()
    for c in C:
        test[c] = test.material_grupo.map(core[c])
    out = {'mediana': curve_mae(test, np.full(len(test), train.objetivo.median()))}
    for name, nums, cats in [('identidad', [], ['material_grupo']), ('formula', C, [])]:
        a = train.dropna(subset=nums) if nums else train
        runs = []
        for seed in (20261121, 20261125, 42):
            spec = {'numericas': ['log_dosis', 'log_tiempo'] + nums,
                    'categoricas': {c: sorted(a[c].fillna('sin_dato').astype(str).unique()) for c in ['linea'] + cats}}
            m = ExtraTreesRegressor(n_estimators=160, min_samples_leaf=5, max_features=1.0, random_state=seed, n_jobs=1)
            m.fit(encode_raw(a, spec), a.objetivo)
            runs.append(curve_mae(test, m.predict(encode_raw(test, spec))))
        out[name] = runs[0]
        out[name + '_rango_semillas'] = [min(runs), max(runs)]
    return {'estado': 'reconstruccion_aproximada',
            'bryan': {'mediana': 17.719, 'identidad': 13.214, 'formula': 11.650},
            'reconstruido': out, 'n': len(test), 'curvas': int(test.serie_id.nunique()), 'articulos': 3,
            'nota': ('El script de la ronda corta de Bryan (ronda.py) no está en las entregas. Con la cohorte MTT 24 h de su paquete v3, '
                     'su codificación de la dosis y su configuración de Extra Trees se obtiene el mismo orden (fórmula < identidad < mediana) '
                     'con cifras cercanas, no idénticas. La configuración no se eligió por su parecido con la prueba.')}


def material_table(d, p, null, classifier):
    """Error fuera de muestra (artículos reservados) por composición, con la referencia en las mismas filas."""
    out = {}
    y = d.objetivo.to_numpy()
    pred = np.argmax(p, axis=1) + 1 if classifier else p
    ref = np.argmax(null, axis=1) + 1 if classifier else null
    for comp, idx in d.groupby('material_grupo').indices.items():
        yy, pp, rr = y[idx], pred[idx], ref[idx]
        row = {'n': int(len(idx)), 'articulos': int(d.publicacion.iloc[idx].nunique()),
               'series': int(d.serie_id.iloc[idx].nunique()),
               'mae': float(np.mean(np.abs(yy - pp))), 'mae_referencia': float(np.mean(np.abs(yy - rr))), 'r2': None}
        if classifier:
            row['acierto'] = float(np.mean(yy == pp))
            row['acierto_referencia'] = float(np.mean(yy == rr))
        elif len(idx) >= 10 and np.var(yy) > 1e-9:
            row['r2'] = float(r2_score(yy, pp))
        out[comp] = row
    return out


def reliability(row, classifier, global_ok):
    """Regla de fiabilidad, escrita antes de mirar los resultados por material."""
    if row is None or row['n'] < 3:
        return 'No predecible', ['Menos de tres observaciones comparables de esta composición.']
    why = [f"{row['n']} observaciones de {row['articulos']} artículos."]
    if row['articulos'] < 3:
        return 'Baja', why + ['Menos de tres artículos independientes: el error por material no es estable.']
    if row['mae'] >= row['mae_referencia']:
        return 'Baja', why + ['Con artículos reservados, el modelo no supera a la referencia simple en esta composición.']
    gain = 1 - row['mae'] / row['mae_referencia']
    why.append(f'Con artículos reservados, el error es {round(100 * gain)} % menor que el de la referencia simple.')
    fit_ok = row.get('acierto', 0) >= 0.7 if classifier else (row['r2'] or 0) >= 0.3
    if row['articulos'] >= 10 and gain >= 0.20 and fit_ok and global_ok:
        return 'Alta', why + ['Cumple el criterio exigente: diez artículos o más, mejora de 20 % o más y ajuste suficiente.']
    return 'Media', why


def importances(spec, estimators):
    """Importancia por impureza (media de Extra Trees y Random Forest), agregada por variable original."""
    names = list(spec['numericas'])
    for c, levels in spec['categoricas'].items():
        names += [c] * len(levels)
    imp = np.mean([e.feature_importances_ for e in estimators[:2]], axis=0)
    agg = {}
    for n, v in zip(names, imp):
        agg[n] = agg.get(n, 0.0) + float(v)
    return dict(sorted(agg.items(), key=lambda kv: -kv[1]))


def cytotox(y, p):
    """Citotoxicidad derivada de la regresión: viabilidad < 70 % (criterio ISO 10993-5)."""
    a, b = y < 70, p < 70
    tp, tn = int((a & b).sum()), int((~a & ~b).sum())
    fp, fn = int((~a & b).sum()), int((a & ~b).sum())
    sens = tp / (tp + fn) if tp + fn else None
    spec = tn / (tn + fp) if tn + fp else None
    return {'umbral_viabilidad_pct': 70, 'positivos': tp + fn, 'negativos': tn + fp, 'tp': tp, 'tn': tn, 'fp': fp, 'fn': fn,
            'sensibilidad': sens, 'especificidad': spec,
            'exactitud_balanceada': None if sens is None or spec is None else (sens + spec) / 2,
            'exactitud': (tp + tn) / len(y), 'exactitud_siempre_no_toxico': float((~a).mean())}


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--archivo-cierre', type=Path, required=True)
    p.add_argument('--repo-fuentes', type=Path, required=True)
    args = p.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    outer = zipfile.ZipFile(args.archivo_cierre)
    v3 = zipfile.ZipFile(io.BytesIO(member(outer, '01_toxicologia/Nano2Predict_v3_exposicion_primer_corte_2026-11-24.zip', 'cierre')))
    v2 = zipfile.ZipFile(io.BytesIO(member(outer, '01_toxicologia/BRYAN_tox_v2_entrega.zip', 'cierre')))
    v1 = zipfile.ZipFile(io.BytesIO(member(outer, '01_toxicologia/BRYAN_tox_v1_entrega.zip', 'cierre')))
    tiercode = member(v1, 'BRYAN_tox_v1/codigo/01_curvas_hill.py', 'bryan_v1').decode()
    assert 'def tier(v):return 1+int(v>1)+int(v>10)+int(v>100)' in tiercode
    test = reserve(outer)
    base = readfile(args.repo_fuentes / 'producto/sitio/datos/fuentes/base_BASE_INTEGRADA_COPIA_V3.csv')
    allowed = base.licencia_original.fillna('').str.upper().str.replace('_','-').str.match(r'^CC[ -]?0|^CC[ -]?BY(?:-| |$)') & ~base.licencia_original.fillna('').str.upper().str.contains('NC|ND')
    public_series = set(base.groupby('serie_id').apply(lambda g: bool(allowed.loc[g.index].all()), include_groups=False).loc[lambda x: x].index)
    public_ids = set(base.loc[allowed, 'id_fila'])
    data = csvzip(v3, 'datos_v3_0/cohortes_v3_0.csv', 'bryan_v3_exposicion')
    # La cohorte declara licencia CC BY; además se cruza contra la copia cuando tiene ID.
    license_ok = data.licencia.fillna('').str.match(r'^CC-BY(?:-|$)') & ~data.licencia.fillna('').str.contains('NC|ND')
    data = data[license_ok & (~data.id_fila.isin(set(base.id_fila)) | data.id_fila.isin(public_ids))].copy()
    core = csvzip(v3, 'nucleo/descriptores_nucleo.csv', 'bryan_v3_exposicion').set_index('material_grupo')
    mtt_all = data[data.dominio.eq('MTT_24h')]
    assert not set(mtt_all.publicacion) & set(test.publicacion), 'Un artículo de la reserva está en el ajuste.'
    reference = reconstruct(mtt_all, test, core)
    print('Reconstrucción:', {k: round(v, 3) for k, v in reference['reconstruido'].items() if not k.endswith('semillas')}, flush=True)
    phases = readfile(args.repo_fuentes / 'modelos/db_materiales_piloto_v2/salidas/material_fase.csv')
    phase_summary = readfile(args.repo_fuentes / 'modelos/db_materiales_piloto_v2/salidas/vista_resumen.csv')
    priors = readfile(args.repo_fuentes / 'modelos/plan_tox_modelado_v1/datos/descriptores_prioridad_v1.csv')
    oxmap = priors.groupby('composicion').mat_estado_oxidacion.first().to_dict()
    familymap = priors.groupby('composicion').mat_familia.first().to_dict()
    for _, r in phases.iterrows():
        if r.formula not in oxmap and pd.notna(r.estado_oxidacion): oxmap[r.formula] = r.estado_oxidacion
        if r.formula not in familymap: familymap[r.formula] = r.familia
    # Dos huecos que sacaban materiales del modelo; ambos son cálculos de la fórmula, no datos medidos.
    oxmap['SiO2'] = oxmap['SiO2'] if pd.notna(oxmap.get('SiO2')) else 4.0   # estequiometría con O = -2
    assert abs(core.loc['TiO2', 'nuc_grupo_medio'] - (4 + 2 * 16) / 3) < 1e-6
    for comp, valor in {'CeO2': (3 + 2 * 16) / 3, 'La2O3': (2 * 3 + 3 * 16) / 5}.items():
        if comp in core.index and pd.isna(core.loc[comp, 'nuc_grupo_medio']):
            core.loc[comp, 'nuc_grupo_medio'] = valor                          # lantánidos contados como grupo 3
            data.loc[data.material_grupo.eq(comp), 'nuc_grupo_medio'] = valor
    data['oxidacion'] = data.material_grupo.map(oxmap)
    rawphase = base.set_index('id_fila').polimorfo_fase
    data['fase'] = data.id_fila.map(rawphase).fillna('no reportada')
    d70 = csvzip(v2, 'BRYAN_tox_v2/modelado_v2/cohorte_D70.csv', 'bryan_v2')
    counts_censor = d70.censor.value_counts().to_dict()
    n_ambiguous = int(d70.lo.ne(d70.hi).sum())
    # No se convierte una cota en observación puntual. Solo etiquetas identificadas.
    d70 = d70[d70.serie_id.isin(public_series) & d70.lo.eq(d70.hi)].copy()
    d70 = d70.rename(columns={'grupo_publicacion_v2': 'publicacion'})
    d70['objetivo'] = d70.lo.astype(int)
    d70['id_fila'] = d70.serie_id
    d70['fase'] = d70.fase_clave.replace('fase_no_reportada', 'no reportada')
    for c in C: d70[c] = d70.material_grupo.map(core[c])
    d70['linea'] = 'sin_dato'
    d70['dosis_modelo_mg_L'] = np.nan
    d70['tiempo_modelo_h'] = np.nan
    domains = [('mtt','MTT_24h','Viabilidad MTT a 24 h','% viabilidad'),
               ('ecotox','Ecotox_Dmagna_48h','EC50 de inmovilización de Daphnia magna a 48 h','log₁₀ mg/L'),
               ('genotox','TiO2_cometa','Cometa de TiO₂','% ADN en cola'),
               ('d70',None,'D70: dosis al 70 % de viabilidad','tier de D70 (mg/L)')]
    metrics = {'version': 1, 'fecha': '2026-11-25', 'semilla': SEED, 'reproduccion': reference,
               'endpoints': {}, 'tiers': {'potencia': {'fronteras_mg_L':[1,10,100], 'regla':'T1 ≤1; T2 >1 y ≤10; T3 >10 y ≤100; T4 >100.',
                   'origen':'BRYAN_tox_v1/codigo/01_curvas_hill.py, función tier; fronteras confirmadas. Tiers provisionales pendientes de validación del profesor.'},
                   'mtt': {'fronteras_viabilidad_pct':[50,70,90], 'nota':'Umbrales orientativos elegidos para esta interfaz; no equivalen a D70 ni a una clasificación regulatoria.'}},
               'licencias': {'entrenamiento':'Solo CC BY sin NC ni ND; exclusión por ID y serie contra la copia base.',
                             'descriptores':'No se redistribuyen valores de Materials Project, JARVIS, PHREEQC ni prior del ion sin revisión; se presentan ausencias explícitas. Estado de oxidación y clase: anotaciones del equipo; fórmula: núcleo estequiométrico de Bryan.'}}
    cohorts = {}
    per_material = {}
    proof = []
    for key, domain, name, unit in domains:
        classifier = key == 'd70'
        d = d70.copy() if classifier else data[data.dominio.eq(domain)].copy()
        numeric = C + ['oxidacion'] if key != 'genotox' else []
        categorical = ['material_grupo'] if key in ('mtt','d70') else []
        if key in ('mtt','genotox'):
            numeric += ['log_dosis']
            categorical += ['linea']
        if key == 'genotox': numeric += ['log_tiempo']
        before = len(d)
        d = d.dropna(subset=numeric + ['objetivo','publicacion','material_grupo']).reset_index(drop=True)
        if not classifier:
            # Potencias censuradas no se tratan como puntos. Tier lo!=hi identifica ambigüedad.
            if key == 'ecotox': d = d[d.tier4_lo.eq(d.tier4_hi)].reset_index(drop=True)
        cohorts[key] = d
        limits = ['Copia de trabajo; evaluación académica exploratoria.',
                  'La fase no interviene en el modelo: no se han validado diferencias entre polimorfos.',
                  'Los intervalos por residuos OOF no garantizan cobertura para una composición nueva.']
        if key == 'mtt': limits += ['Modelo solo a 24 h; la línea ausente se codifica explícitamente. Fórmula y composición pueden fallar con material nuevo.']
        if key == 'ecotox': limits += ['Solo EC50 de inmovilización D. magna a 48 h; no LC50 ni otras especies.', 'La oxidación tiene fallos conocidos en Au y Se; no corrige disolución/liberación de ion.']
        if key == 'genotox': limits += ['Solo TiO₂ nominal, ensayo cometa sin FPG. No existe validación por composición.', 'No se define tier toxicológico para % ADN en cola.']
        if classifier: limits += ['La censura se conserva como conjunto de tiers; se excluyen etiquetas ambiguas. Probabilidades condicionadas a la selección de series con tier identificable, sin calibración externa.', 'No se estima una D70 puntual; la mezcla de tiempos y líneas del histórico limita la interpretación.']
        print(key, len(d), d.publicacion.nunique(), d.material_grupo.nunique(), flush=True)
        entry = {'nombre': name, 'unidad': unit, 'modelo':'Media de Extra Trees, Random Forest (64 árboles cada uno) y kNN (k≥15, incluye empates)',
                 'archivo':f'{key}.json', 'filas_cohorte_entrada':before, 'filas_entrenamiento':len(d), 'excluidas':before-len(d),
                 'variables':{'numericas':numeric, 'categoricas':categorical}, 'limitaciones':limits,
                 'publicacion':None, 'composicion':None}
        if classifier: entry['censura'] = {'conteos_originales':counts_censor, 'series_tier_ambiguo_excluidas':n_ambiguous, 'estrategia':'lo == hi; clasificación de tier identificado, nunca regresión de cotas'}
        pub, oof = validate(d, numeric, categorical, classifier, 'publicacion')
        comp, oof_comp = validate(d, numeric, categorical, classifier, 'material_grupo')
        by_material = material_table(d, pub['_p'], pub['_null'], classifier)
        if key == 'mtt':
            entry['citotoxicidad'] = {'publicacion': cytotox(d.objetivo.to_numpy(), pub['_p']), 'composicion': cytotox(d.objetivo.to_numpy(), comp['_p'])}
        global_ok = (pub.get('kappa', 0) > 0.4) if classifier else (pub['r2'] > 0.2 and pub['mae'] < pub['comparador']['mae'])
        for m_ in (pub, comp):
            m_.pop('_p', None); m_.pop('_null', None)
        entry['publicacion'], entry['composicion'] = pub, comp
        entry['por_material'] = by_material
        per_material[key] = (by_material, classifier, global_ok)
        oof.to_csv(HERE / f'oof_{key}_publicacion.csv', index=False)
        if oof_comp is not None: oof_comp.to_csv(HERE / f'oof_{key}_composicion.csv', index=False)
        spec, estimators, x = fit(d, numeric, categorical, classifier)
        entry['importancia'] = importances(spec, estimators)
        if key == 'mtt':
            ext = test.copy()
            for c in C: ext[c] = ext.material_grupo.map(core[c])
            ext['oxidacion'] = ext.material_grupo.map(oxmap)
            ext_p = predict(estimators, encode(ext, spec), False)
            entry['externa'] = {'descripcion': 'Reserva congelada: 47 dosis, 6 curvas y 3 artículos que no están en el ajuste de este modelo.',
                                'mae_por_articulo': curve_mae(ext, ext_p), 'mae_por_dosis': float(np.mean(np.abs(ext.objetivo - ext_p))),
                                'r2_por_dosis': float(r2_score(ext.objetivo, ext_p)),
                                'mediana_mae_por_articulo': curve_mae(ext, np.full(len(ext), d.objetivo.median())),
                                'citotoxicidad': cytotox(ext.objetivo.to_numpy(), ext_p), 'n': 47, 'curvas': 6, 'articulos': 3}
            libre = ~ext.publicacion.str.contains('s41598-025-28114-2', regex=False)
            lb, lp = ext[libre].reset_index(drop=True), ext_p[libre.to_numpy()]
            entry['externa']['solo_cc_by'] = {'n': int(len(lb)), 'curvas': int(lb.serie_id.nunique()), 'articulos': int(lb.publicacion.nunique()),
                'mae_por_articulo': curve_mae(lb, lp), 'mediana_mae_por_articulo': curve_mae(lb, np.full(len(lb), d.objetivo.median())),
                'citotoxicidad': cytotox(lb.objetivo.to_numpy(), lp)}
        model = export_model(spec, estimators, x, d, classifier)
        if not classifier:
            residual = np.abs(d.objetivo.to_numpy() - oof.prediccion.to_numpy())
            model['intervalo'] = {'tipo':'Banda descriptiva 90 % por residuo absoluto OOF agrupado por artículo; no es IC ni conformal externo.',
                                 'nivel':.90, 'radio':float(np.quantile(residual,.90,method='higher')),
                                 'origen':'Predicciones OOF del mismo modelo, artículos fuera; sin reutilizar el objetivo en cada ajuste.'}
        save(OUT / f'{key}.json', model)
        assert (OUT / f'{key}.json').stat().st_size < 20_000_000
        entry['sha256_modelo'] = sha((OUT / f'{key}.json').read_bytes())
        metrics['endpoints'][key] = entry
        # Muestra para verificación independiente del evaluador JS en 50 filas.
        selected = np.linspace(0,len(d)-1,50,dtype=int)
        proof.append({'endpoint':key, 'x': x[selected].tolist(), 'python':predict(estimators,x[selected],classifier).tolist()})
    all_comps = sorted(set(base.loc[allowed,'material_grupo'].dropna()) | {'ZnS','Au','Ag','TiO2','ZnO','CuO','CeO2','SiO2','Fe3O4'})
    materials = []
    gaps = pd.read_csv(HERE / 'gap_publicable.csv')
    for comp in all_comps:
        pp = phases[phases.formula.eq(comp)].copy()
        pp = pp[pp.observado_experimentalmente.eq('si') & ~pp.entrada_dudosa.fillna(False).astype(str).str.lower().eq('true')]
        phase_list = [{'id':'no reportada', 'nombre':'No reportada', 'fila':None}]
        seen = {'no reportada'}
        for _, r in pp.iterrows():
            phase_name = str(r.nombre_polimorfo)
            if phase_name in ('nan','sin_nombre_comun') or phase_name in seen: continue
            seen.add(phase_name)
            phase_list.append({'id':phase_name,'nombre':phase_name,'fila':r})
        phase_data = []
        for ph in phase_list:
            r = ph.pop('fila')
            ox = oxmap.get(comp)
            desc = {'oxidacion':descriptor(ox, '', 'Cálculo propio sobre la estequiometría de la fórmula', 'calculado','media', 'Promedio formal; no representa disolución ni estado superficial. Lo usan los modelos.'),
                    'clase':descriptor(familymap.get(comp),'','Etiqueta del proyecto','calculado','media', 'Informativo.'),
                    'gap':descriptor(note='Sin valor calculado publicable para esta fase.')}
            hit = gaps[gaps.composicion.eq(comp) & gaps.fase.eq(ph['nombre'])]
            if len(hit):
                h = hit.iloc[0]
                metal = float(h.valor) == 0
                desc['gap'] = descriptor(float(h.valor), 'eV', 'Regla: metal = 0 eV' if metal else 'JARVIS-DFT (CC BY 4.0)', 'calculado', 'media', 'Valor calculado, informativo. Ningún modelo lo usa: no mejoró la predicción.')
            ph['descriptores'] = desc
            phase_data.append(ph)
        supports = {}
        for key, d in cohorts.items():
            sub = d[d.material_grupo.eq(comp)]
            n, arts = len(sub), sub.publicacion.nunique()
            support = n >= 3 and arts >= 1
            table, is_class, global_ok = per_material[key]
            row = table.get(comp)
            level, reasons = reliability(row, is_class, global_ok)
            support = level != 'No predecible'
            phase_counts = sub.groupby('fase').size().to_dict()
            if key == 'genotox': phase_counts = {'no reportada':n}
            dosage = sub.dosis_modelo_mg_L.dropna()
            time = sub.tiempo_modelo_h.dropna()
            supports[key] = {'n':n, 'series':sub.serie_id.nunique(), 'articulos':arts, 'soporte':support,
                             'fiabilidad':level, 'motivos':reasons, 'error':row,
                             'fases':list(phase_counts), 'conteos_fase':phase_counts,
                             'dosis':[dosage.min(),dosage.max()] if len(dosage) else None,
                             'tiempo':[time.min(),time.max()] if len(time) else None,
                             'organismos':sorted(sub.linea.dropna().unique().tolist()) if 'linea' in sub else []}
        vector = {c:core.loc[comp,c] if comp in core.index else None for c in C}
        vector['oxidacion'] = oxmap.get(comp)
        names = {'Ag':['Ag metálica','plata','plata metálica'], 'Au':['oro'], 'ZnO':['óxido de zinc'], 'ZnS':['sulfuro de zinc'],
                 'TiO2':['dióxido de titanio','óxido de titanio'], 'CuO':['óxido de cobre'], 'CeO2':['dióxido de cerio'],
                 'SiO2':['sílice','dióxido de silicio'], 'Fe3O4':['magnetita']}.get(comp,[])
        materials.append({'composicion':comp,'nombres':names,'fases':phase_data,'endpoints':supports,'vector':vector,
                          'advertencias':['Fallo conocido: en las evaluaciones históricas la oxidación confundió Au inerte con Ag o Cu. No hay soporte de Au en EC50 D. magna a 48 h; se abstiene.'] if comp == 'Au' else []})
    save(OUT / 'materiales.json', {'version':1,'materiales':materials,'aviso':'Copia de trabajo. Cada fase conserva su identidad; el modelo no usa la fase.'})
    save(OUT / 'metricas.json', metrics)
    save(HERE / 'verificacion_casos.json', proof)
    save(HERE / 'insumos_sha256.json', {'insumos':INPUTS,'entorno':{'python':platform.python_version(),'numpy':np.__version__,'pandas':pd.__version__,'sklearn':sklearn.__version__}, 'semilla':SEED})
    print('Entrenamiento terminado. Ejecutar node verificar.mjs para cotejar el evaluador JS.', flush=True)


if __name__ == '__main__':
    main()
