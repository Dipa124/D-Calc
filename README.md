# D-Calc

Calculadora de precios para impresión 3D. Pruébala en **https://dipa124.github.io/D-Calc/**

![D-Calc: el formulario a la izquierda y, a la derecha, el precio con la pieza cortada en una franja por coste](public/og.png)

Abre un STL, 3MF o G-code, o escribe el peso y el tiempo, y D-Calc te dice cuánto cobrar. Cuenta el material, la máquina, la luz, tu tiempo, los fallos, los gastos fijos, el envío, las comisiones y los impuestos.

- **Lee tu perfil.** De un 3MF de Bambu Studio, OrcaSlicer, Anycubic Slicer Next o PrusaSlicer saca filamento, color, relleno, paredes y velocidad. Si está laminado, usa el peso y el tiempo exactos; si no, los estima.
- **Tu pieza, cortada por costes.** Cada franja mide lo que pesa ese coste en el precio.
- **Sin cuenta ni servidor.** Los trabajos se guardan en tu navegador; puedes descargar y restaurar una copia.
- **Tu precio.** Escribe a cuánto quieres vender y te dice lo que ganas, o lo que pierdes.
- **Presupuesto para el cliente** en un enlace que no lleva tus costes ni tu margen.
- **Funciona sin conexión** después de la primera visita.
- **Cuatro idiomas**: español, inglés, euskera y chino. Tema claro y oscuro.

## Cómo está hecha

| Parte | Dónde | Con qué |
|---|---|---|
| Cálculo de precios y lectura de archivos | `core/` | Rust compilado a WebAssembly |
| Interfaz | `src/` | React, TypeScript y CSS propio |
| Páginas para buscadores, una por idioma | `src/seo/pages.ts` | HTML escrito al compilar |
| La pieza en 3D | `src/three/` | three.js, cargado aparte cuando el navegador está libre |

El 3D solo dibuja mientras algo se mueve. Sin WebGL, la calculadora funciona igual.

## Desarrollo

```sh
npm ci
npm run dev
```

| Orden | Qué hace |
|---|---|
| `npm test` | Pruebas de la interfaz |
| `npm run test:e2e` | Pruebas en un navegador real, con accesibilidad (antes, `npm run build`) |
| `cargo test --manifest-path core/Cargo.toml` | Pruebas del cálculo |
| `npm run core` | Recompila el núcleo; hace falta Rust con `wasm32-unknown-unknown` |

`npm run build` deja en `dist/` una web estática que sirve cualquier alojamiento. `npm run publish:pages` la compila y la sube a GitHub Pages.
