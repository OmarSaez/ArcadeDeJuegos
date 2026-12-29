# Guía Oficial de Creación y Usabilidad de Juegos — Arcade de Omar

Este documento establece los estándares obligatorios de diseño, usabilidad, conectividad y compatibilidad para todo juego nuevo que se incorpore al Arcade (`MisJuegos/<nombre_juego>/`). Su objetivo es garantizar una experiencia fluida, consistente y sin fricciones tanto en PC como en dispositivos móviles.

---

## 1. Identidad Artística Propia, Audio y Rendimiento Visual

- Cada juego debe contar con una **identidad visual única** acorde a su temática (paleta de colores, tipografías, fondos, tarjetas, botones y efectos visuales propios).
- **Evitar repetir la estética oscura/neón por defecto:** priorizar variedad real de materiales, iluminación y paletas entre juegos (madera y cartón vintage, pergamino/expedición, cerámica/botánica, papel y tinta, deportes diurnos, arcade retro solo cuando realmente encaje con la temática).
- Todas las pantallas del juego (pantalla previa de nombre, menú principal, sala de espera/lobby, tablero o arena de juego y pantalla de resultados) deben mantener **coherencia estética** entre sí.

### Audio Temático (`sounds.js`)
Los sonidos de interfaz y juego deben integrarse con el módulo compartido del arcade (`../../sounds.js`), eligiendo la familia sonora que mejor acompañe la estética del título en lugar de reutilizar siempre efectos retro/8-bit:
- **Retro / Arcade:** `click()`, `back()`, `shoot()`, `hit()`, `coin()`, `alarm()`, `victory()`, `defeat()`.
- **Juegos de mesa / Madera y dados:** `woodClick()`, `woodBack()`, `woodTap()`, `diceShake()`, `diceRoll()`, `diceLand()`, `pieceHop()`, `ladderClimb()`, `snakeSlide()`, `shieldBlock()`, `bump()`.
- **Cartas y papel:** `card()`, `cardFlip()`, `cardDeal()`, `paperRustle()`.
- **UI cálida / Acústica:** `softPop()`, `softChime()`, `marimbaNote()`, `warmVictory()`, `warmDefeat()`, `waterDrop()`, `whoosh()`.
- Para enlazar automáticamente la interfaz con el tono del juego, usar `ArcadeAudio.bindUI({ theme })` (`'wood'`, `'soft'` o `'arcade'` por defecto).

### Rendimiento Visual en Navegador (Obligatorio)
Una estética rica no debe volver lento el juego en móviles ni en navegadores modestos:
- **Pre-renderizado de capas estáticas:** dibujar tableros, marcos, texturas y decoraciones fijas una sola vez en un `<canvas>` offscreen (o en una capa estática separada) y redibujar por frame únicamente los elementos dinámicos (fichas, dados, partículas).
- **Evitar efectos costosos por frame:** no abusar de `ctx.shadowBlur` ni de animaciones CSS con `filter: blur(...)` o `backdrop-filter` dentro de `requestAnimationFrame`; usar sombras pre-renderizadas o degradados simples en su lugar.
- **Limitar el DPR del canvas:** usar `Math.min(window.devicePixelRatio || 1, 2)` para mantener nitidez sin multiplicar innecesariamente el número de píxeles en pantallas Retina/3x.
- **Render bajo demanda en juegos por turnos:** pausar el bucle `requestAnimationFrame` cuando no haya animaciones activas en pantalla y disparar frames solo cuando cambie el estado o se interactúe.

---

## 2. Capacidad de Jugadores (1 a 50 Jugadores)

- Cada juego puede diseñarse para **1 hasta 50 jugadores** (solitario, 1 vs 1, grupos medianos o salas masivas, con o sin bots IA), según lo que la mecánica necesite.
- El diseño de listas en el lobby, marcadores/HUD y sincronización de red debe contemplar el máximo de jugadores definido para el título sin romper la interfaz ni saturar la pantalla.

---

## 3. Pantalla Previa de Nombre (Obligatoria para 3+ Jugadores)

Para evitar que los jugadores entren a partidas grupales sin identificarse o con nombres genéricos repetidos:

- **Juegos de 3 o más jugadores:** es **obligatorio** iniciar en una pantalla previa dedicada exclusivamente a ingresar el nombre/apodo antes de mostrar el menú principal (referencia del proyecto: `MisJuegos/UNO/`).
- **Juegos de 1 o hasta 2 jugadores:** la pantalla previa de nombre es opcional (pueden ir directo al menú si la dinámica no requiere distinguir a varios participantes).

### Reglas de la pantalla previa de nombre
1. **Primera pantalla visible al abrir el juego:** nunca debe saltarse automáticamente hacia el menú principal, aunque exista un nombre guardado de sesiones anteriores.
2. **Pre-llenado inteligente:**
   - Si el usuario ya guardó su nombre en `localStorage`, precargarlo en el campo de texto para que pueda confirmarlo con un solo toque o editarlo.
   - Si no existe nombre guardado, dejar el campo **vacío** (no autogenerar nombres aleatorios como `Jugador42` o `Player12`).
3. **Validación obligatoria:** recortar espacios (`trim()`). Si está vacío, impedir el avance, enfocar el campo y mostrar un mensaje de error claro inline. Permitir confirmar tanto con el botón **Continuar** como presionando `Enter`.
4. **Estética propia y retorno al Arcade:** la pantalla debe usar los estilos del propio juego e incluir un botón para volver al Arcade (`../../index.html`).
5. **Menú principal limpio:** una vez confirmado el nombre, en el menú principal no se debe repetir el `<input>` de nombre; en su lugar, mostrar el nombre actual (ej. `👤 Nombre`) con un botón **Cambiar** que regrese a la pantalla de nombre. Al salir de una sala o partida, volver al menú principal (sin volver a pedir el nombre).

---

## 4. Selección de Color de Jugador en el Lobby

Si el juego utiliza colores para distinguir a los jugadores (fichas, avatares, estelas, tanques, pelotas, etc.):

- **Nunca pedir el color antes del menú ni en el menú principal** antes de ver a los demás jugadores.
- **Ubicar el selector de color dentro de la sala de espera (Lobby):** así cada jugador puede ver qué colores ya están usando los demás participantes y elegir uno único para distinguirse.
- **Accesible para Host y Clientes:** el selector de color del lobby debe quedar **fuera** de los paneles exclusivos del anfitrión (aquellos que se ocultan o reciben `pointer-events: none` para los invitados).
- **Indicador visual sin bloqueo:** en la paleta del lobby se recomienda marcar sutilmente los colores ya tomados por otros jugadores (por ejemplo con un punto central y `title`), **sin bloquear** la selección por si alguien quiere elegirlo igual.
- **Sincronización P2P en vivo:**
  - Al cambiar de color en el lobby, el cliente envía un mensaje (ej. `{ type: 'CHANGE_COLOR', color }`) al Host.
  - El Host actualiza el roster, vuelve a renderizar la lista de jugadores y emite `LOBBY_SYNC` a toda la sala para que todos vean el cambio al instante.
  - Al recibir `LOBBY_SYNC`, el cliente actualiza también su paleta y `localStorage`.

---

## 5. Conectividad Multijugador Obligatoria (`p2p.js` + `DOCUMENTACION_P2P.txt`)

Todo juego con modo multijugador online **debe** utilizar el módulo universal del Arcade y seguir los lineamientos de [`DOCUMENTACION_P2P.txt`](./DOCUMENTACION_P2P.txt):

```html
<script src="https://unpkg.com/peerjs@1.5.2/dist/peerjs.min.js"></script>
<script src="../../p2p.js"></script>
<script src="../../sounds.js"></script>
```

### Reglas clave de red
- Usar `ArcadeP2P.createHost({ game: 'MI_JUEGO', ... })` para crear salas y `ArcadeP2P.joinRoom(code, { game: 'MI_JUEGO', ... })` para unirse.
- Definir un identificador `game` único en mayúsculas para aislar el namespace (`ARCD_<JUEGO>_<CODIGO>`) y mostrar siempre códigos de sala limpios de 4 caracteres.
- No instanciar servidores STUN/TURN propios ni saltarse `p2p.js` (el módulo centraliza STUN, TURN/TURNS para redes con *AP Isolation*, watchdog de conexión y reinicio ICE automático).
- Manejar siempre `onClose` y `onError` para informar desconexiones con claridad y permitir regresar limpiamente al lobby o menú.
- Para reiniciar partidas, reutilizar la conexión activa mediante mensajes de estado en lugar de recargar la página cuando sea posible.
- Inicializar variables globales de estado (`currentMode`, `myId`, `lobbyRoster`, etc.) **antes** de invocar funciones de renderizado inicial para evitar errores `ReferenceError` (TDZ).

---

## 6. Multiplataforma (PC, iOS y Android) y Orientación (Vertical y Horizontal)

Todo juego debe poder jugarse cómodamente en **PC**, **iOS (Safari/WebKit)** y **Android (Chrome/WebView)**, tanto en **formato vertical (portrait)** como **horizontal (landscape)**:

- **Controles duales cuando aplique:** soportar teclado/ratón en PC y controles táctiles cómodos en móvil (gestos `PointerEvents`/`TouchEvents` o botonera táctil ergonómica).
- **Layout fluido y `100dvh`:** usar `height: 100dvh` (en lugar de depender solo de `100vh`) para evitar recortes por las barras dinámicas de Safari iOS y navegadores móviles.
- **Área segura (`safe-area`):** incluir `viewport-fit=cover` y respetar `env(safe-area-inset-*)` en HUDs o barras pegadas a los bordes en teléfonos con notch.
- **Adaptación de orientación:**
  - En pantallas de menú y lobby, permitir scroll vertical fluido (`overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;`) para que nunca queden botones inaccesibles en móviles pequeños o en horizontal.
  - En el lienzo/arena de juego, escalar dinámicamente el `<canvas>` o tablero al cambiar entre portrait y landscape (`resize`, `orientationchange`, `visualViewport`).

---

## 7. Bloqueo del Doble Toque para Zoom en iOS (Obligatorio)

En iOS Safari, tocar rápido dos veces durante una partida provoca zoom accidental que arruina el control del juego. Todo juego nuevo debe deshabilitar el doble toque para zoom y gestos accidentales de la siguiente forma:

### A. Meta Viewport en `<head>`
```html
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
```

### B. Reglas CSS base
```css
html, body {
    touch-action: manipulation; /* Evita double-tap zoom en botones y UI */
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    overscroll-behavior: none;
}

/* En el canvas o zona de juego interactiva: */
canvas, .game-area {
    touch-action: none; /* Evita zoom, scroll y pull-to-refresh durante el juego */
}

/* En contenedores de menús/lobbies que necesiten scroll: */
.menu-screen, .lobby-screen {
    touch-action: pan-y;
}

/* Permitir selección y escritura normal dentro de inputs: */
input, textarea {
    -webkit-user-select: text;
    user-select: text;
    touch-action: manipulation;
}
```

### C. Respaldo JavaScript para iOS Safari (doble toque y pellizco)
En juegos de acción rápida o toques repetidos, añadir además prevención explícita en `document` sin bloquear el enfoque de `<input>`/`<textarea>`/`<select>`:

```javascript
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });

let lastTouchEndAt = 0;
document.addEventListener('touchend', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const now = Date.now();
    if (now - lastTouchEndAt <= 300) {
        e.preventDefault();
    }
    lastTouchEndAt = now;
}, { passive: false });
```

---

## 8. Módulo Universal de Sensores Móviles (`sensors.js`)

Cuando un juego se beneficie de inclinación/giroscopio, detección de sacudida, brújula, vibración háptica o bloqueo de suspensión de pantalla en **iOS** y **Android**, debe utilizar el módulo compartido del Arcade (`../../sensors.js`) en lugar de registrar listeners y permisos manualmente:

```html
<script src="../../sensors.js"></script>
```

### API principal (`ArcadeSensors`)
- **Capacidades y contexto seguro:** `getCapabilities()`, `isMobile()`, `isSecureContext()`, `supportsOrientation()`, `supportsMotion()`, `supportsVibration()`, `supportsWakeLock()`, `needsPermission()`.
- **Permisos unificados (iOS 13+ / Android):** `await ArcadeSensors.requestPermission('orientation' | 'motion' | 'all')` (siempre disparado desde un gesto del usuario, como un toque o clic).
- **Giroscopio / Inclinación:** `startTilt({ maxAngle, deadzone, smoothing, adaptOrientation, onTilt })`, `getTilt()`, `recalibrateTilt()`, `isTiltActive()`, `stopTilt()`.
- **Acelerómetro / Sacudida:** `startShake({ threshold, cooldownMs, minPeaks, windowMs, onMotion, onShake })`, `isShakeActive()`, `stopShake()`.
- **Brújula:** `startCompass(onHeading)`, `stopCompass()`.
- **Vibración háptica:** `vibrate(pattern)`, `vibratePreset('tap' | 'light' | 'medium' | 'heavy' | 'double' | 'success' | 'error' | 'dice')`.
- **Wake Lock y limpieza:** `requestWakeLock()`, `releaseWakeLock()`, `stopAll()`.

### Regla obligatoria de degradación elegante
- **Los sensores son siempre mejora progresiva:** nunca bloquear el juego si el dispositivo no tiene sensores, está en HTTP sin HTTPS o el usuario deniega el permiso.
- **Respaldo táctil/ratón silencioso:** todo juego con sensores debe seguir siendo 100% jugable con toque o ratón de forma natural.
- **Referencia viva del proyecto:** [`MisJuegos/dual/index.html`](./dual/index.html) implementa el uso estándar de `ArcadeSensors` para inclinación en iOS y Android.

---

## 9. Integración y Checklist Rápido antes de Publicar

### Registro en el menú principal (`/index.html`)
Al agregar una nueva tarjeta `.card` en la grilla `.game-grid` del menú principal:
- **Ubicación:** colócala **donde mejor encaje junto a sus pares** (juegos de mesa, acción, cartas, puzzles, deportes, trivia, etc.), en lugar de añadirla siempre al final.
- **Descripción (`<p>`):** breve y atractiva, **máximo 7 palabras**, resumiendo de qué trata o qué ofrece el juego.
- **Etiquetas de modos (`<div class="card-tags">`):** refleja los modos y límites **reales** implementados en el código del juego:
  - `.tag.solo` (**verde**, `Solo`): **únicamente** si se puede jugar totalmente solo, sin otros jugadores ni bots.
  - `.tag.bots` (**celeste/azul**, `Bots`): si permite jugar contra IA / bots.
  - `.tag.multi` (**violeta**, `Multi 2`, `Multi 2 a X`, `Multi 3 a X`): rango real de jugadores online/multijugador; si la conexión P2P no impone límite duro, usar tope **`Multi 2 a 50`**.

```html
<a href="MisJuegos/mi_juego/" class="card">
    <div class="icon">🎲</div>
    <h2>Nombre del Juego</h2>
    <p>Descripción atractiva de máximo siete palabras</p>
    <div class="card-tags">
        <span class="tag solo">Solo</span>
        <span class="tag bots">Bots</span>
        <span class="tag multi">Multi 2 a 4</span>
    </div>
</a>
```

### Checklist rápido
Antes de dar por terminado un nuevo juego e incorporarlo a la grilla de `/index.html`:

- [ ] Tiene su propia carpeta en `MisJuegos/<juego>/` y una estética visual propia y variada (sin caer en neón por defecto).
- [ ] El audio usa `../../sounds.js` con la familia sonora acorde a la temática (y `ArcadeAudio.bindUI({ theme })` si aplica).
- [ ] Optimizado para navegador: capas estáticas pre-renderizadas, DPR limitado (`<= 2`), sin `shadowBlur` ni filtros pesados por frame, y render bajo demanda en juegos por turnos.
- [ ] Permite volver al menú principal del Arcade (`../../index.html`).
- [ ] Registrado en `/index.html` junto a sus pares, con descripción de máximo 7 palabras y etiquetas reales (`Solo` / `Bots` / `Multi ...`, tope `50` si no hay límite duro).
- [ ] Si admite **3 o más jugadores**, inicia obligatoriamente en la pantalla previa de nombre (sin nombres aleatorios precargados y validando vacío).
- [ ] Si usa **colores de jugador**, la selección se realiza en el **lobby** viendo los colores de los demás y sincronizada por P2P.
- [ ] El multijugador usa `../../p2p.js` siguiendo [`DOCUMENTACION_P2P.txt`](./DOCUMENTACION_P2P.txt).
- [ ] Si utiliza sensores móviles, usa `../../sensors.js` con permisos iOS/Android desde gesto del usuario y respaldo táctil/ratón.
- [ ] Funciona en **PC**, **iOS** y **Android**, tanto en **vertical** como en **horizontal**.
- [ ] Tiene deshabilitado el **zoom por doble toque en iOS** (`viewport`, `touch-action` y respaldo JS).
- [ ] Probado sin errores de consola ni excepciones al iniciar, confirmar nombre, abrir lobby y cambiar de color/modo.
