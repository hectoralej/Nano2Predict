"""Convierte la relajacion Cu(111) (extxyz) a datos/cu111/relajacion.json. Uso: python convertir_cu111.py <entrada.extxyz> [salida.json]"""
import json, re, sys
from pathlib import Path

ent = Path(sys.argv[1])
sal = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).with_name('relajacion.json')
MAX_FOT = 200
L = ent.read_text(encoding='utf-8').splitlines()
i = 0; cuadros = []; celda = None
while i < len(L):
    if not L[i].strip():
        i += 1; continue
    n = int(L[i]); cab = L[i + 1]
    m = re.search(r'Lattice="([^"]+)"', cab); lat = [float(x) for x in m.group(1).split()]
    celda = [lat[0:3], lat[3:6], lat[6:9]]
    paso = int(re.search(r'Step=(\d+)', cab).group(1))
    esp, pos, ada = [], [], []
    for l in L[i + 2:i + 2 + n]:
        p = l.split(); esp.append(p[0]); pos += [round(float(x), 3) for x in p[1:4]]; ada.append(int(p[4]))
    cuadros.append((paso, pos)); i += 2 + n
idx = [k for k, a in enumerate(ada) if a]
paso_ini = list(range(len(cuadros)))
if len(cuadros) > MAX_FOT:
    k = (len(cuadros) + MAX_FOT - 1) // MAX_FOT
    cuadros = cuadros[::k]
out = {
    'sistema': 'Cu(111), losa periodica de %d atomos de Cu con un atomo de Cu adsorbido' % (n - len(idx)),
    'fuente': 'expo_cobre_Cu111_relajacion_OVITO.extxyz (relajacion MACE, optimizador FIRE, Nano2Predict)',
    'unidad_posicion': 'angstrom',
    'celda': [[round(x, 3) for x in f] for f in celda],
    'especies': esp,
    'adatomo': idx,
    'energia_eV': None,
    'fuerza_max_eV_A': None,
    'delta_energia_total_eV': -0.375,
    'nota': 'El extxyz no trae energia ni fuerzas por paso; delta_energia_total_eV viene del catalogo de la figura de relajacion (~52 pasos).',
    'pasos': [c[0] for c in cuadros],
    'fotogramas': [c[1] for c in cuadros],
}
sal.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
print(len(cuadros), 'fotogramas', n, 'atomos', sal.stat().st_size, 'bytes; adatomo', idx)
