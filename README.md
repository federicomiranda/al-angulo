# Al Ángulo

Penales, tiros libres y jugadas de selección en 3D, para el navegador. Se instala como app y funciona sin conexión.

## Correrlo

```bash
npm install
npm run dev       # http://localhost:5188
npm test          # física, patada, niveles, reglas, premios, progreso, calidad gráfica y service worker
npm run build     # deja el juego listo en dist/
npm run preview   # prueba dist/ en local
```

`dist/` es un sitio estático: sirve en cualquier hosting con HTTPS, también dentro de una subcarpeta.

## Cómo se juega

La primera vez arranca un tutorial de tres pasos que se puede saltar. Después, el botón **?** del menú y **Controles** en la pausa muestran todo esto con dibujos.

Penales, tiros libres y pases se patean igual, en dos pasos:

1. **Puntería y fuerza.** Arrastrá hacia atrás desde cualquier lugar, como una gomera. Más lejos es más fuerza (0 a 100), y a los costados apuntás. Si arrastrás hacia adelante, apuntás directo. Pasando los 90 la puntería tiembla.
2. **Dónde le pegás.** Se abre la pelota de cerca. Abajo la levanta y cae, al medio sale seca, arriba va al ras. A la derecha dobla a la izquierda, y al revés. Al soltar, patea.

En el paso 1 solo se ve una flecha corta en el pasto, con la dirección. El recorrido completo lo muestra la **Guía de tiro**, uno de los dos extras.

### Extras

Se compran con monedas en el Vestuario, de a uno o en pack. Se arranca con 3 guías y 1 Rebobinar.

- **Guía de tiro:** el botón está abajo, mientras apuntás. Al tocarlo se prende y dibuja el vuelo exacto de la pelota. Se gasta recién al patear: si volvés a apuntar o la apagás, no perdés nada. Con **Auto** se prende sola en cada tiro hasta que se terminen las guías o la apagues. Corre la misma simulación de 240 pasos por segundo que después mueve la pelota, con viento y efecto, así que la pelota pasa por donde marca la línea. Si cargás en la zona roja (90 a 100), la línea tiembla con la puntería y queda fija al soltar.
- **Rebobinar (↺):** aparece cuando errás un tiro o te meten un gol. La jugada vuelve atrás y se repite como si no hubiera pasado: recuperás el intento, la racha y la guía que hayas gastado. En los penales en contra, el pateador vuelve a elegir dónde patear. Está en todos los modos, menos en la práctica del Desafío del Día.

### Cada jugada

- **Tiros libres:** la pelota no se mueve del lugar de la falta. Las flechas de la pantalla, o un arrastre hacia el costado, giran la vista hasta 25° para cada lado.
- **Atajar:** en **6 zonas** tocás un panel; en **Toque libre**, el punto exacto del arco. Se cambia en la pausa o en Controles. La cadera dice más que los ojos, y en las rondas finales los dos mienten.
- **Pases:** al espacio, delante del compañero. El rival con el aro rojo viene a sacártela: la barra de presión muestra cuánto falta.
- **Cabezazos:** tocá la parte del arco que quieras (o deslizá hacia ella) justo cuando el aro se cierra sobre la pelota. Antes se va alta; después sale mordida.

### Teclado (opcional)

| Momento | Teclas |
| --- | --- |
| Apuntar y cargar | ↑ empieza a cargar. Después, flechas o WASD, y Espacio o Enter para fijar |
| Elegir el golpe | Flechas o WASD, y Espacio o Enter para patear. R o Retroceso vuelve a apuntar |
| Girar la vista | ← y → (o A y D) antes de cargar. Q y E en cualquier momento de la puntería |
| Guía de tiro | G |
| Rebobinar | R |
| Reintentar o seguir | Espacio o Enter |
| Atajar | 1 a 6, o Q W E / A S D, en el orden de los paneles |
| Cabecear | Flechas o WASD para apuntar, y Espacio o Enter en el momento justo |
| Pausa | Escape |

## Modos

- **Desafío del Día:** un gol histórico por día, el mismo para todos. Hay tres intentos y medalla de oro, plata o bronce. El resultado se comparte como texto.
- **Copa de Penales:** cuatro series a eliminación directa.
- **Tiros Libres:** 30 niveles con tres estrellas. La primera es pasar, la segunda es pasar con tiros de sobra y la tercera es meterla en el aro celeste o hacer un golazo. Cada estrella queda guardada, así que se pueden juntar en partidas distintas.
- **Modo Carrera:** partidos con jugadas, de los amistosos al Mundial.
- **Muerte Súbita:** cada gol aleja la pelota y mejora al arquero. Un error y se termina.

## Premios

- **Golazos:** Al Ángulo (×2), Palo y Adentro (×3), Rosca Pura (×2), Picada (×2) y Atajadón (×2). Si salen juntos se multiplican, hasta ×6.
- **En Llamas:** tres aciertos seguidos y las monedas valen doble hasta que falles.
- **Mejoras:** Potencia, Rosca, Control y Reflejos, con cinco niveles cada una y un tope.
- **Vestuario:** casacas retro, botines, pelotas, canchas y la vitrina con copas y récords.

## Dónde está cada cosa

| Carpeta | Qué hay |
| --- | --- |
| `src/physics` | Pelota (gravedad, aire, Magnus, rebotes), cálculo de trayectorias y red deformable |
| `src/core` | Motor (`engine.ts`), perfil de gráficos (`profile.ts`), calidad automática (`adaptive.ts`) y arranque de WebGL (`gl.ts`) |
| `src/input` | `kick.ts`: fuerza, puntería y punto de impacto. `pointer.ts`: dedo y mouse. `keys.ts`: teclado |
| `src/core/voxel.ts` | Arma mallas de cubos: junta caras iguales y descarta las que no se ven |
| `src/actors` | Muñecos de bloques, cabezas, poses y arquero |
| `src/world` | Estadio, cancha, arco, pelota, camisetas (`kits.ts`), texturas y luces |
| `src/game/plays` | Las jugadas: patear, atajar, pasar y festejar. `control.ts` maneja los dos pasos y `header.ts` el cabezazo |
| `src/game/modes` | Copa, niveles, carrera, desafío diario, muerte súbita y tutorial |
| `src/game/data` | Selecciones, los 30 niveles, los goles históricos (`goals.ts`), las situaciones de partido y el vestuario |
| `src/game` | Reglas sin gráficos: golazos (`feats.ts`), racha (`streak.ts`), mejoras (`skills.ts`), día (`daily.ts`), muerte súbita (`survival.ts`), extras (`stock.ts`) y guardado (`save.ts`). `tape.ts` filma cada jugada para poder rebobinarla |
| `src/fx` | Flecha, Guía de tiro (`flightLine.ts`), estela, fuego y papelitos de festejo |
| `src/audio` | Sonidos sintetizados |
| `src/ui` | HUD, pantallas y estilos |

## Actualizaciones

El service worker es `src/sw.js`. La página se pide siempre primero a la red, así que un deploy nuevo aparece en la visita siguiente. Si no hay conexión, o el servidor falla o tarda más de 4 segundos, responde la copia guardada. Cada build tiene su propia caché: la nueva toma el control enseguida y borra las viejas.

Si el juego estaba abierto, `src/pwa.ts` detecta el deploy y recarga recién en el menú, nunca en medio de una jugada. `vercel.json` evita que `index.html` y `sw.js` queden guardados en caché.

## Rendimiento

`src/core/profile.ts` elige el perfil antes de crear nada:

| | Celular y tablet | Computadora |
| --- | --- | --- |
| Resolución (píxeles por punto) | 1,5, y baja hasta 1 | 2, y baja hasta 1 |
| Antialias | Solo en pantallas de baja densidad | Sí |
| Sombras | 512 × 512 | 2048 × 2048 |
| Hinchada y pasto | Cerca de la mitad y un tercio | Todo |

En los dos, las sombras salen solo de los jugadores, la pelota y el arco. Si el juego baja de 50 cuadros por segundo, `src/core/adaptive.ts` lo nota en unos 45 cuadros y baja un escalón.

Los estadios, los muñecos y las camisetas se guardan y se vuelven a usar. `src/game/props.ts` tiene uno de cada objeto que aparece en juego, para compilar los shaders durante la carga: si agregás un objeto con un material nuevo, sumalo ahí.

## Goles históricos

Están en `src/game/data/goals.ts`. El gol sale de la fecha del jugador (`goalOf` en `src/game/daily.ts`): pasan todos antes de repetir, así que agregar uno cambia el calendario.

El rival, el año, el resultado y la distancia aproximada son los reales. La ubicación exacta, la barrera, el viento y el nivel del arquero están armados para que la jugada funcione en el juego. Solo hay nombres y colores: ni escudos ni marcas.

## Para ajustar la dificultad

- Patada: `kickSpeed`, `loftOf`, `spinOf` y `tremble` en `src/input/kick.ts`.
- Cabezazo: `headBall` y los márgenes de tiempo en `src/game/plays/header.ts`.
- Arqueros: `keeperSkill` en `src/actors/keeper.ts`.
- Penales en contra: `drawTells` (cuánto y cuándo miente el pateador) y `chooseShot` en `src/game/plays/defend.ts`.
- Niveles: `src/game/data/levels.ts` (arquero, barrera, viento, aros, tiros y tercera estrella).
- Muerte Súbita: `src/game/survival.ts`. Goles históricos: `keeper` en `src/game/data/goals.ts`.
- Premios y precios: `src/game/feats.ts`, `src/game/skills.ts` y `src/game/data/shop.ts`.
- Pases: `guardSkill` en `src/game/plays/pass.ts` y las situaciones en `src/game/data/situations.ts`.
- Copa: `cupLevel` en `src/game/cup.ts`. Carrera: `DIVISIONS` en `src/game/career.ts`.

El progreso se guarda en `localStorage` con la clave `golazo-party`, el nombre anterior del juego. Cambiarla borraría las partidas guardadas.
