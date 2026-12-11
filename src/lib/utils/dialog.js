/**
 * Cierra un `<dialog>` modal al pulsar fuera de él en navegadores sin el
 * atributo `closedby` (Safari todavía no lo soporta). En el resto el propio
 * navegador resuelve el light-dismiss de forma declarativa.
 *
 * Devuelve la función de limpieza para poder retornarla desde un `$effect`.
 */
export function dismissOnOutsideClick(dialog) {
  if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

  let pressedOutside = false;

  // Se comprueba la posición del puntero y no `event.target`: el diálogo
  // también es el objetivo de su propio padding y huecos entre hijos.
  const isOutside = (event) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const onPointerDown = (event) => {
    pressedOutside = isOutside(event);
  };

  // Se exige pulsar y soltar fuera: arrastrar una selección de texto que
  // termina sobre el fondo no debe cerrar el diálogo.
  const onPointerUp = (event) => {
    if (pressedOutside && isOutside(event)) dialog.close();
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}
