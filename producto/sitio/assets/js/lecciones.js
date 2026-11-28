/* Lecciones · interruptor de vista optimista / realista.
   Resalta las columnas (data-columna) de la vista elegida y actualiza aria-pressed. */

const boton = document.getElementById('alternar-vista');
const estado = document.getElementById('estado-vista');
const columnas = document.querySelectorAll('[data-columna]');

let vista = 'optimista';

function pintar() {
  columnas.forEach((el) => el.classList.toggle('resaltada', el.dataset.columna === vista));
  if (boton) boton.setAttribute('aria-pressed', String(vista === 'realista'));
  if (estado) {
    estado.textContent = vista === 'realista'
      ? 'Mostrando la partición realista. Las columnas realistas están resaltadas.'
      : 'Mostrando la partición optimista. Las columnas optimistas están resaltadas.';
  }
}

if (boton) {
  boton.addEventListener('click', () => {
    vista = vista === 'optimista' ? 'realista' : 'optimista';
    pintar();
  });
}

pintar();
