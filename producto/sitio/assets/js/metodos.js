/* Métodos y datos (H8). Solo controla los acordeones de metodos.html.
   Las cifras las rellena nucleo.js desde datos/cifras.json. */

const acordeones = () => Array.from(document.querySelectorAll('details.metodo'));

function fijarTodos(abierto) {
  acordeones().forEach((d) => { d.open = abierto; });
}

function abrirPorHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const destino = document.getElementById(id);
  if (!destino) return;
  // Abre el acordeón que contiene el destino, o el destino mismo si es un acordeón.
  const acordeon = destino.matches('details') ? destino : destino.closest('details');
  if (acordeon) acordeon.open = true;
  destino.scrollIntoView({ block: 'start' });
}

function iniciar() {
  const abrir = document.getElementById('abrir-todo');
  const cerrar = document.getElementById('cerrar-todo');
  if (abrir) abrir.addEventListener('click', () => fijarTodos(true));
  if (cerrar) cerrar.addEventListener('click', () => fijarTodos(false));
  abrirPorHash();
  window.addEventListener('hashchange', abrirPorHash);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
