/** Carrusel "Pila 3D": las fotos siguientes esperan apiladas detrás y emergen al frente al deslizar.
 *  La misma matemática se usa en la tienda en línea (server/store/static/tienda.js). */
export const PILA = {
  depth: 260, // px de profundidad por nivel de la pila
  rotate: 10, // grados de giro por nivel
  dx: 44, // px que se asoma cada nivel hacia la derecha
  dy: 22, // px que sube cada nivel
  levels: 3, // niveles visibles
  fade: 0.18, // opacidad que pierde cada nivel
  navMs: 700, // duración al usar flechas, miniaturas o teclado
  enterMs: 1100, // entrada al abrir
} as const;

export type SlideStyle = { transform: string; opacity: number; zIndex: number };

/** d = distancia de la foto al centro, en fotos (0 = al frente, 1 = la siguiente, -1 = la anterior). step = ancho de una foto + separación. */
export function stackTransform(d: number, step: number): SlideStyle {
  const a = Math.abs(d);
  const zIndex = 100 - Math.round(Math.min(a, 9) * 10);
  if (d >= 0) {
    const k = Math.min(d, PILA.levels);
    // -d*step cancela el desplazamiento del scroll: las siguientes se quedan apiladas detrás de la del frente
    const x = -d * step + k * PILA.dx;
    return {
      transform: `translate3d(${x.toFixed(1)}px, ${(-k * PILA.dy).toFixed(1)}px, ${(-k * PILA.depth).toFixed(1)}px) rotateY(${(-k * PILA.rotate).toFixed(1)}deg)`,
      opacity: Number(Math.max(0, 1 - k * PILA.fade).toFixed(3)),
      zIndex,
    };
  }
  // la anterior sale girando hacia la izquierda, se aleja y se desvanece
  const e = Math.max(d, -1.5);
  return {
    transform: `translate3d(${(e * 50).toFixed(1)}px, 0px, ${(e * 160).toFixed(1)}px) rotateY(${(e * 38).toFixed(1)}deg)`,
    opacity: Number(Math.max(0, 1 + d * 0.9).toFixed(3)),
    zIndex,
  };
}

export const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
