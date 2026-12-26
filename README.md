# Al Ángulo

Penales, tiros libres y jugadas de selección en 3D, para el navegador. Se instala como app y funciona sin conexión.

## Correrlo

```bash
npm install
npm run dev       # http://localhost:5188
npm test          # física, patada, niveles, reglas y progreso
npm run build     # deja el juego listo en dist/
npm run preview   # prueba dist/ en local
```

`dist/` es un sitio estático: sirve en cualquier hosting con HTTPS, también dentro de una subcarpeta.

## Cómo se juega

La primera vez arranca un tutorial de tres pasos que se puede saltar. Después, el botón **?** del menú y **Controles** en la pausa muestran todo esto con dibujos.

Penales, tiros libres y pases se patean igual, en dos pasos:

1. **Puntería y fuerza.** Arrastrá hacia atrás desde cualquier lugar, como una gomera. Más lejos es más fuerza (0 a 100), y a los costados apuntás. Si arrastrás hacia adelante, apuntás directo. Pasando los 90 la puntería tiembla.
2. **Dónde le pegás.** Se abre la pelota de cerca. Abajo la levanta y cae, al medio sale seca, arriba va al ras. A la derecha dobla a la izquierda, y al revés. Al soltar, patea.

Los puntitos son el arranque real del tiro: salen de la misma simulación que después mueve la pelota, con efecto y viento. No hay azar escondido.

- **Tiros libres:** las flechas de la pantalla mueven al pateador.
- **Atajar:** en **6 zonas** tocás un panel; en **Toque libre**, el punto exacto del arco. Se cambia en la pausa o en Controles. La cadera dice más que los ojos, y en las rondas finales los dos mienten.
- **Pases:** al espacio, delante del compañero. El rival con el aro rojo viene a sacártela: la barra de presión muestra cuánto falta.
- **Cabezazos:** tocá la parte del arco que quieras (o deslizá hacia ella) justo cuando el aro se cierra sobre la pelota. Antes se va alta; después sale mordida.

### Teclado (opcional)

| Momento | Teclas |
| --- | --- |
| Apuntar y cargar | Flechas o WASD, y Espacio o Enter para fijar |
| Elegir el golpe | Flechas o WASD, y Espacio o Enter para patear. R o Retroceso vuelve a apuntar |
| Mover al pateador | Q y E |
| Atajar | 1 a 6, o Q W E / A S D, en el orden de los paneles |
| Cabecear | Flechas o WASD para apuntar, y Espacio o Enter en el momento justo |
| Pausa | Escape |

## Dónde está cada cosa

| Carpeta | Qué hay |
| --- | --- |
| `src/physics` | Pelota (gravedad, aire, Magnus, rebotes), cálculo de trayectorias y red deformable |
| `src/input` | `kick.ts`: fuerza, puntería y punto de impacto. `pointer.ts`: dedo y mouse. `keys.ts`: teclado |
| `src/core/voxel.ts` | Arma mallas de cubos: junta caras iguales y descarta las que no se ven |
| `src/actors` | Muñecos de bloques, cabezas, poses y arquero |
| `src/world` | Estadio, cancha, arco, pelota, camisetas (`kits.ts`), texturas y luces |
| `src/game/plays` | Las jugadas: patear, atajar, pasar y festejar. `control.ts` maneja los dos pasos y `header.ts` el cabezazo |
| `src/game/modes` | Copa, niveles, carrera y tutorial |
| `src/game/data` | Selecciones, los 30 niveles, las situaciones de partido y el vestuario |
| `src/audio` | Sonidos sintetizados |
| `src/ui` | HUD, pantallas y estilos |

## Actualizaciones

La página se pide siempre primero a la red, así que un deploy nuevo aparece en la visita siguiente. Si el juego estaba abierto, `src/pwa.ts` lo detecta y recarga recién en el menú, nunca en medio de una jugada. `vercel.json` evita que `index.html` y `sw.js` queden guardados en caché.

## Para ajustar la dificultad

- Patada: `kickSpeed`, `loftOf`, `spinOf` y `tremble` en `src/input/kick.ts`.
- Cabezazo: `headBall` y los márgenes de tiempo en `src/game/plays/header.ts`.
- Arqueros: `keeperSkill` en `src/actors/keeper.ts`.
- Penales en contra: `drawTells` (cuánto y cuándo miente el pateador) y `chooseShot` en `src/game/plays/defend.ts`.
- Niveles: `src/game/data/levels.ts` (arquero, barrera, viento, aros, tiros y estrellas).
- Pases: `guardSkill` en `src/game/plays/pass.ts` y las situaciones en `src/game/data/situations.ts`.
- Copa: `cupLevel` en `src/game/cup.ts`. Carrera: `DIVISIONS` en `src/game/career.ts`.

El progreso se guarda en `localStorage` con la clave `golazo-party`, el nombre anterior del juego. Cambiarla borraría las partidas guardadas.
