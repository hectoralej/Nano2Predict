// Aviso del Atlas anterior: es una sección exploratoria y secundaria.
// La versión principal de Nano2Predict es el sitio nuevo (../../sitio/index.html).
(() => {
  const pagina = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const extra = {
    'galeria.html': ' Esta copia no incluye las miniaturas de los paneles, así que la galería se ve sin imágenes.',
    'demo.html': ' Esta copia no incluye el modelo anterior ni su runtime: usa el clasificador del sitio principal.',
  }[pagina] || '';
  const aviso = document.createElement('div');
  aviso.setAttribute('role', 'note');
  aviso.style.cssText = 'background:#fff7e0;color:#3a2a00;border-bottom:1px solid #e6cf8a;padding:10px 16px;font:14px/1.45 system-ui,sans-serif;text-align:center';
  const texto = document.createElement('span');
  texto.textContent = 'Atlas anterior · exploratorio. Se conserva como referencia y ya no es el foco del proyecto.' + extra + ' ';
  const enlace = document.createElement('a');
  enlace.href = pagina === 'demo.html' ? '../../sitio/clasificador.html' : '../../sitio/index.html';
  enlace.textContent = pagina === 'demo.html' ? 'Ir al clasificador actual →' : 'Ir al sitio principal →';
  enlace.style.cssText = 'color:#1c4fa0;font-weight:600';
  aviso.append(texto, enlace);
  document.body.prepend(aviso);
})();
