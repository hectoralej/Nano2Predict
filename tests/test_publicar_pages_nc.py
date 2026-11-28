"""Detección de identificadores de filas NC en scripts/publicar_pages.py (DOI escrito como URL, etc.)."""
import importlib.util
from pathlib import Path

_ruta = Path(__file__).resolve().parents[1] / "scripts" / "publicar_pages.py"
_spec = importlib.util.spec_from_file_location("publicar_pages", _ruta)
pp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pp)

DOI = "10.1016/j.abc.2020.123"
FILAS = [
    {"id_fila": "DOI:" + DOI.upper(), "licencia_original": "CC BY-NC 4.0"},
    {"id_fila": "10.1000/abierto.2021.1", "licencia_original": "CC BY 4.0"},
]


def test_normalizar_id():
    for v in (DOI, "https://doi.org/" + DOI, "http://dx.doi.org/" + DOI.upper(), "doi:" + DOI, "/" + DOI):
        assert pp.normalizar_id(v) == DOI


def test_doi_como_url_se_detecta_como_nc():
    nc = pp.ids_nc_desde_filas(FILAS)
    assert DOI in nc and "10.1000/abierto.2021.1" not in nc
    assert pp.ids_nc_en_texto(f'<a href="https://doi.org/{DOI}">x</a>', nc) == {DOI}
    assert pp.ids_nc_en_texto(f"ver (doi: {DOI}).", nc) == {DOI}
    assert not pp.ids_nc_en_texto("https://doi.org/10.1000/abierto.2021.1", nc)


def test_doi_mas_largo_no_coincide_por_subcadena():
    assert not pp.contiene_doi((DOI + "9").lower(), DOI)


def test_excluidos_en_texto_plano():
    assert pp.doi_excluido_en(f"ver https://doi.org/{DOI}", {DOI}) == DOI
    assert pp.doi_excluido_en("nada", {DOI}) is None
