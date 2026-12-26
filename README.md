# Golazo Party

Penales, tiros libres y jugadas clave en 3D, para el navegador. Se instala como app y funciona sin conexión.

## Correrlo

```bash
npm install
npm run dev       # http://localhost:5188
npm test          # física, gesto, reglas y progreso
npm run build     # deja el juego listo en dist/
npm run preview   # prueba dist/ en local
```

`dist/` es un sitio estático: sirve en cualquier hosting con HTTPS, también dentro de una subcarpeta.

## Cómo se juega

- **Patear:** deslizá desde la pelota al arco. El final del trazo es la puntería y la altura, la velocidad es la potencia, y si curvás el trazo sale con rosca. La zona roja de potencia desvía el tiro.
- **Tiros libres:** las flechas (o ← →) mueven al pateador. La preview no tiene en cuenta el viento: compensalo vos.
- **Atajar:** tocá una zona o deslizá hacia ella (teclas Q W E / A S D). Mirá la cadera: los ojos a veces mienten.
- **Pase filtrado:** deslizá al claro, por delante del 10.
- **Escape** pausa.

## Dónde está cada cosa

| Carpeta | Qué hay |
| --- | --- |
| `src/physics` | Pelota (gravedad, aire, Magnus, rebotes), solver de tiro y red deformable |
| `src/input` | Lectura del gesto: potencia, comba y puntería |
| `src/actors` | Muñecos, poses y arquero |
| `src/world` | Estadio, cancha, arco, texturas y luces |
| `src/game/plays` | Las jugadas: patear, atajar, pasar y festejar |
| `src/game/modes` | Copa, niveles y carrera |
| `src/game/data` | Equipos, niveles y vestuario |
| `src/audio` | Sonidos sintetizados |
| `src/ui` | HUD, pantallas y estilos |

## Para ajustar la dificultad

- Arqueros: `keeperSkill` en `src/actors/keeper.ts`.
- Penales en contra: `chooseShot` y `launch` en `src/game/plays/defend.ts`.
- Niveles: `src/game/data/levels.ts` (arquero, barrera, viento, aros y tiros).
- Copa: `cupLevel` en `src/game/cup.ts`. Carrera: `DIVISIONS` en `src/game/career.ts`.
