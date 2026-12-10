# Diseño "Liquid glass azul" · Modas Andrea

**Fecha:** 2026-12-10 · **Aprobado por:** I.S.C. Francisco Javier Jiménez Witrago (prototipo animado aprobado: https://claude.ai/artifact/KBwhsR3kugjwTm2ijT2ME2)

## Intención
Que todo el sistema (punto de venta, panel y tienda en línea) se vea actual, al nivel de las apps de hoy, con estilo *liquid glass* en tonos azules, un panel moderno y un carrusel de fotos en 3D, sin perder velocidad en las tablets del mostrador.

## Decisiones del dueño
- Tonos azules. Combinar tres efectos: **vidrio con reflejos** (borde iridiscente), **resplandor interior** y **halo exterior** (solo en lo importante).
- Carrusel de fotos **"Pila 3D"**: las fotos siguientes esperan apiladas atrás y emergen al frente. Movimiento **más profundo y más suave** que el prototipo.
- Aplicar **todos** los cambios al sistema.

## Decisiones del constructor (se pueden corregir)
- **Perla azul** es el tono normal. **Noche azul** se activa cuando el dispositivo está en modo oscuro (igual que el tema oscuro actual).
- Colores por variables: se conservan los nombres de las variables (`--wine` pasa a ser el azul de acento) para no tocar cientos de clases.
- En **Vender** el vidrio es ligero (menos desenfoque) por rendimiento.
- El carrusel 3D se usa en la **tienda en línea** (ficha del producto) y en la **ficha de producto del inventario**.
- Panel nuevo: indicadores con mini gráfica y comparación (hoy contra el mismo día de la semana pasada; mes contra el mes anterior a la misma fecha), ventas por día de los últimos 30 días, ventas por departamento del mes, lo más vendido con foto, se agota pronto, stock bajo y apartados por vencer. Sin "meta del mes" ni "precio anterior" (no existen en el sistema).
- Respeta `prefers-reduced-motion`: sin movimiento 3D, cambio directo de foto.

## Fuera de alcance
- Meta de ventas, precio tachado, pago en línea (etapa aparte).

## Enfoques considerados
1. **Variables de color + utilidades de vidrio** (elegido): se cambian los colores desde la raíz y se agrega `.glass`, `.halo` a las superficies principales. Menos riesgo; todas las pantallas cambian a la vez.
2. Rehacer cada pantalla con componentes nuevos: más control, mucho más trabajo y riesgo de romper pruebas.
3. Librería de componentes externa (shadcn/21st): no encaja con el diseño propio y agrega dependencias.

## Criterios de aceptación
- Las pruebas actuales (pytest, Vitest, Playwright con accesibilidad) pasan.
- Carrusel: deslizar con el dedo, flechas, teclado y miniaturas; la siguiente foto emerge desde atrás.
- Capturas nuevas para el manual.
