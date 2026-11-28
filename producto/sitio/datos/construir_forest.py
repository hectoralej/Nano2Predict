"""Construye datos/tox_forest.json (forest plot de contrastes) desde el compendio.
Las cifras se leen de los CSV/JSON y se comprueban contra CIFRAS_CLAVE_VERIFICADAS.md (redondeo del md).
Uso: python construir_forest.py <ruta_compendio> [salida.json]"""
import csv, json, sys
from pathlib import Path

C = Path(sys.argv[1]); T = C / 'A_tox_mlip' / 'tablas'
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).with_name('tox_forest.json')
md = (C / 'CIFRAS_CLAVE_VERIFICADAS.md').read_text(encoding='utf-8')
rd = lambda f: list(csv.DictReader(open(T / f, encoding='utf-8')))
fl = lambda x: float(x) if x not in ('', None) else None


def coma(x, d):  # formato del md: -1,56 / +3,06 (signo menos tipografico)
    return ('%+.*f' % (d, x)).replace('.', ',').replace('-', '−')


def verifica(d, lo, hi, dec):
    for v in (d, lo, hi):
        if v is not None:
            # tolera 1 unidad en la ultima cifra (el md redondea a mano algunos limites)
            cands = [coma(v + j * 10 ** -dec, dec) for j in (0, -1, 1)]
            assert any(t in md or t.lstrip('+') in md for t in cands), ('no esta en el md', cands[0])


filas = []
td = {(r['bloque'], r['candidato'], r['referencia']): r for r in rd('cierre_tox_TABLA_DECISION.csv')}


def mtt(bloque, ref, **k):
    r = td[(bloque, 'formula', ref)]
    d, lo, hi = fl(r['delta']), fl(r['lo']), fl(r['hi'])
    n = '%d dosis, %d curvas, %d artículos' % (int(float(r['n_puntos'])), int(float(r['n_curvas'])), int(float(r['n_articulos'])))
    f = dict(delta=round(d, 3), ic_inf=round(lo, 3), ic_sup=round(hi, 3), unidad='puntos de viabilidad (MAE)',
             tarea='MTT', favorece='menor es mejor', fuente='cierre_tox_TABLA_DECISION.csv', n=n, medida=r['medida'], **k)
    return f, (d, lo, hi)


f, v = mtt('MTT · originales nuevos', 'identidad', id='mtt_formula_identidad_inedito',
           contraste='Fórmula frente a identidad, artículos inéditos', particion='3 artículos inéditos (reserva por publicación)',
           comparador='Extra Trees con identidad', decision='candidata: validar en más originales')
verifica(*v, 2); filas.append(f)
f, v = mtt('MTT · originales nuevos', 'mediana', id='mtt_formula_mediana_inedito',
           contraste='Fórmula frente a mediana, artículos inéditos', particion='3 artículos inéditos (reserva por publicación)',
           comparador='Mediana', decision='candidata: conservar como candidato (reserva pequeña)')
filas.append(f)
f, v = mtt('MTT · originales y composiciones nuevas', 'identidad', id='mtt_formula_identidad_doble',
           contraste='Fórmula frente a identidad, artículo y composición nuevos', particion='reserva doble (artículo y composición inéditos)',
           comparador='Extra Trees con identidad', decision='no se escala: la fórmula no supera a la identidad')
filas.append(f)
f, v = mtt('MTT · composición completa en histórico', 'identidad', id='mtt_formula_identidad_composicion',
           contraste='Fórmula frente a identidad, composición nueva', particion='composiciones reservadas (histórico agrupado)',
           comparador='Extra Trees con identidad', decision='se mantiene la identidad como referencia: la fórmula empeora')
verifica(*v, 2); f['n'] = '876 dosis, 158 curvas, 83 grupos, 8 composiciones'; filas.append(f)

p = json.load(open(T / 'cierre_tox_decision_mtt_protocolo.json', encoding='utf-8'))['operativa_tres_articulos']
assert coma(p['delta'], 2).lstrip('+') in md
filas.append(dict(id='mtt_protocolo', tarea='MTT', contraste='Añadir protocolo (dosis, medio, suero, control) a la fórmula',
                  delta=round(p['delta'], 3), ic_inf=round(p['ic95'][0], 3), ic_sup=round(p['ic95'][1], 3),
                  unidad='puntos de viabilidad (MAE)', n='3 artículos (4 de 6 curvas con protocolo verificado)',
                  particion='3 artículos inéditos', comparador='Fórmula sin protocolo (MAE 17,34 a 18,10)', favorece='menor es mejor',
                  fuente='cierre_tox_decision_mtt_protocolo.json; CIFRAS_CLAVE_VERIFICADAS.md', medida='MAE con igual peso por artículo',
                  decision='se mantiene la referencia; piloto archivado (efecto no estimable)'))

for ref, idd, ctr, dec in (('vigente', 'daphnia_formula_vigente', 'Oxidación + fórmula frente a referencia vigente', 'se conserva la referencia vigente (el IC incluye 0)'),
                           ('oxidacion_local', 'daphnia_formula_oxidacion_local', 'Oxidación + fórmula frente a oxidación local', 'candidata para réplica (ambos brazos con los mismos casos)')):
    r = td[('Daphnia 48 h · núcleo', 'oxidacion_formula', ref)]
    d, lo, hi = fl(r['delta']), fl(r['lo']), fl(r['hi'])
    if ref == 'vigente':
        verifica(d, lo, hi, 3)
    filas.append(dict(id=idd, tarea='Ecotox Daphnia', contraste=ctr, delta=round(d, 4), ic_inf=round(lo, 4), ic_sup=round(hi, 4),
                      unidad='log10 mg/L (MAE)', n='%d potencias, %d grupos, %d composiciones' % (int(float(r['n_puntos'])), int(float(r['n_articulos'])), int(float(r['n_composiciones']))),
                      particion='folds archivados del arnés, piloto de descriptores (tipo de partición no verificado en la fuente)', comparador=('referencia vigente' if ref == 'vigente' else 'oxidación local'),
                      favorece='menor es mejor', fuente='cierre_tox_TABLA_DECISION.csv', medida=r['medida'], decision=dec))

kb = {r['contraste']: r for r in rd('kabre_resultados_contrastes.csv')}
k = kb['K01']; d, lo, hi = fl(k['delta_material']), fl(k['ic_material_lo']), fl(k['ic_material_hi']); verifica(d, lo, hi, 3)
filas.append(dict(id='ecotox_gapvol_oxidacion', tarea='Ecotox global', contraste='Gap + volumen frente a oxidación', delta=round(d, 4), ic_inf=round(lo, 4), ic_sup=round(hi, 4),
                  unidad='nats', n='%s potencias, %s composiciones, %s grupos de publicación' % (k['n_series'], k['n_materiales'], k['n_publicaciones_o_proxy']),
                  particion='validación dejando una composición fuera (LOMO)', comparador='oxidación', favorece='menor es mejor',
                  fuente='kabre_resultados_contrastes.csv (K01); CIFRAS_CLAVE_VERIFICADAS.md', medida='diferencia de pérdida, peso igual por material', decision='no se promueve'))
k = kb['K07']; d, lo, hi = fl(k['delta_material']), fl(k['ic_material_lo']), fl(k['ic_material_hi']); verifica(d, lo, hi, 3)
filas.append(dict(id='ecotox_gamma_wulff', tarea='Ecotox global', contraste='γ de Wulff añadida a gap + volumen', delta=round(d, 4), ic_inf=round(lo, 4), ic_sup=round(hi, 4),
                  unidad='nats', n='%s potencias, %s composiciones (TiO₂ aporta 116)' % (k['n_series'], k['n_materiales']),
                  particion='validación dejando una composición fuera (LOMO), soporte Wulff', comparador='base gap + volumen (K07)', favorece='menor es mejor',
                  fuente='kabre_resultados_contrastes.csv (K07); CIFRAS_CLAVE_VERIFICADAS.md', medida='diferencia de pérdida, peso igual por material',
                  decision='no se promueve (cambia de signo al retirar Al₂O₃)'))
pb = rd('pourbaix_contrastes.csv')[0]; d, lo, hi = fl(pb['delta']), fl(pb['ic95_lo_exploratorio']), fl(pb['ic95_hi_exploratorio']); verifica(d, lo, hi, 3)
filas.append(dict(id='ecotox_pourbaix_exceso', tarea='Ecotox global', contraste='Exceso de Pourbaix frente a oxidación', delta=round(d, 4), ic_inf=round(lo, 4), ic_sup=round(hi, 4),
                  unidad='nats', n='%s potencias (%s con soporte)' % (pb['n'], pb['n_soporte']), particion='validación dejando una composición fuera (LOMO)',
                  comparador='oxidación', favorece='menor es mejor', fuente='pourbaix_contrastes.csv; CIFRAS_CLAVE_VERIFICADAS.md',
                  medida='IC exploratorio', decision='no se promueve'))

dr = [r for r in rd('d70doc_contrastes_D70.csv') if r['escenario'] == 'completo' and r['modo'] == 'ajuste_original' and r['referencia'] == 'bulk'][0]
d, lo, hi = fl(dr['delta_por_serie']), fl(dr['ic95_serie_lo']), fl(dr['ic95_serie_hi']); verifica(d, lo, hi, 3)
filas.append(dict(id='d70_a54_bulk', tarea='D70', contraste='A54 frente a bulk', delta=round(d, 4), ic_inf=round(lo, 4), ic_sup=round(hi, 4), unidad='nats',
                  n='%s series, %s composiciones, %s artículos' % (dr['n'], dr['n_materiales'], dr['n_publicaciones_v2']), particion='validación por pliegues (%s)' % dr['n_folds'],
                  comparador='bulk', favorece='menor es mejor', fuente='d70doc_contrastes_D70.csv; CIFRAS_CLAVE_VERIFICADAS.md',
                  medida='delta por serie; A46 y A54 comparten el estudio de Zhang', decision='exploratorio; sin efecto detectable'))

g = td[('Cometa clásico · protocolo acreditado', 'contexto_protocolo', 'mediana')]
d, lo, hi = fl(g['delta']), fl(g['lo']), fl(g['hi'])
filas.append(dict(id='genotox_cometa_protocolo', tarea='genotox', contraste='Contexto de protocolo frente a mediana (cometa, TiO₂)', delta=round(d, 3), ic_inf=round(lo, 3), ic_sup=round(hi, 3),
                  unidad='puntos de ADN en cola (MAE)', n='%d registros, %d curvas, %d artículos' % (int(float(g['n_puntos'])), int(float(g['n_curvas'])), int(float(g['n_articulos']))),
                  particion='protocolo acreditado, publicaciones reservadas', comparador='mediana', favorece='menor es mejor',
                  fuente='cierre_tox_TABLA_DECISION.csv', medida=g['medida'], decision='se conserva la mediana: el candidato empeora'))

json.dump({'version': 1, 'nota': 'Δ = error del candidato menos error del comparador; negativo favorece al candidato. IC 95 %. Cada unidad se dibuja en su propio eje.', 'filas': filas},
          open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(filas), 'filas ->', OUT)
