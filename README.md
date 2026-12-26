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

Penales, tiros libres y pases se patean igual, en dos pasos:

1. **Puntería y fuerza.** Arrastrá hacia atrás desde cualquier lugar, como una gomera. Más lejos es más fuerza (0 a 100), y a los costados apuntás. Si arrastrás hacia adelante, apuntás directo. Pasando los 90 la patada pierde precisión.
2. **Dónde le pegás.** Se abre la pelota de cerca. Abajo la levanta, al medio sale seca, arriba va al ras. A la derecha dobla a la izquierda, y al revés. Al soltar, patea.

- **Tiros libres:** las flechas (o ← →) mueven al pateador. La línea de puntos no tiene en cuenta el viento: compensalo vos.
- **Atajar:** tocá una zona o deslizá hacia ella (teclas Q W E / A S D). La cadera dice más que los ojos, y en las rondas finales los dos mienten.
- **Pases:** al pie es seguro, pero deja a los defensores adelante. El que rompe la línea te deja mano a mano.
- **Escape** pausa.

## Dónde está cada cosa

| Carpeta | Qué hay |
| --- | --- |
| `src/physics` | Pelota (gravedad, aire, Magnus, rebotes), cálculo de trayectorias y red deformable |
| `src/input` | `kick.ts`: fuerza, puntería y punto de impacto. `pointer.ts`: dedo y mouse |
| `src/actors` | Muñecos, peinados, poses y arquero |
| `src/world` | Estadio, cancha, arco, texturas y luces |
| `src/game/plays` | Las jugadas: patear, atajar, pasar y festejar. `control.ts` maneja los dos pasos |
| `src/game/modes` | Copa, niveles y carrera |
| `src/game/data` | Selecciones, los 30 niveles, las situaciones de partido y el vestuario |
| `src/audio` | Sonidos sintetizados |
| `src/ui` | HUD, pantallas y estilos |

## Para ajustar la dificultad

- Patada: `kickSpeed`, `loftOf`, `spinOf` y `kickError` en `src/input/kick.ts`.
- Arqueros: `keeperSkill` en `src/actors/keeper.ts`.
- Penales en contra: `drawTells` (cuánto y cuándo miente el pateador) y `chooseShot` en `src/game/plays/defend.ts`.
- Niveles: `src/game/data/levels.ts` (arquero, barrera, viento, aros, tiros y estrellas).
- Pases: `guardSkill` en `src/game/plays/pass.ts` y las situaciones en `src/game/data/situations.ts`.
- Copa: `cupLevel` en `src/game/cup.ts`. Carrera: `DIVISIONS` en `src/game/career.ts`.

El progreso se guarda en `localStorage` con la clave `golazo-party`, el nombre anterior del juego. Cambiarla borraría las partidas guardadas.
