# 💡 Ideas de Juegos — Arcade de Omar

Lista de juegos clásicos y de mesa pensados para ir agregando al Arcade como hobby. Cada título busca una **estética propia y ligera** (evitando repetir el estilo neón por defecto), aprovechando los módulos compartidos (`p2p.js`, `sounds.js` y `sensors.js`) y siguiendo [`MisJuegos/GUIA_CREACION_JUEGOS.md`](./MisJuegos/GUIA_CREACION_JUEGOS.md).

---

## 🎯 Próximo en cola

### 1. Reversi / Othello
- [x] Realizado
- **Jugadores:** 2 jugadores *(con variante opcional de hasta 4 jugadores en tablero `10×10`)* — Local, vs Bot IA y Online P2P.
- **De qué trata:** En un tablero `8×8`, cada jugador coloca fichas de su color para encerrar y voltear las del rival en línea recta (horizontal, vertical o diagonal). Gana quien tenga más fichas de su color al llenarse el tablero.
- **Estética sugerida:** Club clásico de mesa — marco de madera nogal, paño verde esmeralda texturizado, discos reversibles tipo resina/baquelita (crema marfil y ébano, o colores elegibles en lobby) con sonido `woodTap()` y `cardFlip()` al voltear.

---

## ♟️ Clásicos de Mesa y Estrategia

### 2. Ludo / Parchís
- [ ] Realizado
- **Jugadores:** 2 a 4 jugadores *(variante opcional de hasta 6 en tablero hexagonal)* — Local, vs Bot IA y Online P2P.
- **De qué trata:** Carrera clásica con 4 fichas por jugador alrededor del tablero hasta llegar al centro. Tiras el dado, sacas fichas, formas bloqueos/puentes y envías al rival de vuelta a casa al caer en su casilla.
- **Estética sugerida:** Tablero de madera esmaltada vintage — colores primarios cálidos sobre crema, fichas torneadas, cubilete físico con `sensors.js` (agitar móvil/ratón) y sonidos de madera/dados (`diceShake`, `diceRoll`, `pieceHop`, `bump`).

### 3. Dominó Clásico
- [x] Realizado
- **Jugadores:** 2 a 4 jugadores *(individual o por parejas 2 vs 2)* — Local, vs Bot IA y Online P2P.
- **De qué trata:** Cada jugador recibe fichas con dos valores numéricos y las encadena haciendo coincidir los extremos. Gana la ronda quien se quede sin fichas o tenga menos puntos si se cierra el juego.
- **Estética sugerida:** Mesa de cantina / sobremesa cálida — tablero de madera oscura pulida, fichas de hueso/marfil con puntos grabados en relieve y golpe seco `woodTap()` / `diceLand()`.

### 4. Timbiriche (Puntos y Cajas)
- [ ] Realizado
- **Jugadores:** 2 a 6 jugadores — Local, vs Bot IA y Online P2P.
- **De qué trata:** En una cuadrícula de puntos, los jugadores trazan una línea por turno; quien cierre el cuarto lado de un cuadrado se queda con la caja (sumando su inicial/color) y gana otro turno.
- **Estética sugerida:** Cuaderno escolar cuadriculado — hoja de papel crema con líneas celestes suaves, margen rojo vertical, trazos estilo bolígrafo/marcador (azul, rojo, verde, morado, etc.) y sonido `paperRustle()` / `softPop()`.

### 5. Mancala
- [ ] Realizado
- **Jugadores:** 2 jugadores — Local, vs Bot IA y Online P2P.
- **De qué trata:** Juego milenario de siembra: recoges todas las piedras de un hoyo de tu lado y las repartes una a una en sentido antihorario buscando llenar tu almacén y capturar las del rival.
- **Estética sugerida:** Madera tallada a mano y piedras pulidas — tonos cálidos de roble/acacia, hoyos con sombra suave pre-renderizada, semillas/canicas brillantes de colores naturales y sonidos `woodTap()` / `softChime()`.

### 6. Rummikub *(nombre sugerido: "Tríos y Escaleras" / "Fichas Numéricas")*
- [ ] Realizado
- **Jugadores:** 2 a 4 jugadores — vs Bot IA y Online P2P.
- **De qué trata:** Similar a un Scrabble pero con números (1 al 13) y colores: armas grupos (mismo número, distinto color) y escaleras (mismo color consecutivo), pudiendo reorganizar las jugadas ya puestas en la mesa.
- **Estética sugerida:** Atriles de madera cálida y fichas de cerámica esmaltada — paño beige/verde oliva suave, números en tipografía clara y sonidos `woodTap()` / `woodClick()`.

### 7. ¿Quién es Quién? *(nombre sugerido: "Rostros Ocultos" / "¿Quién Soy?")*
- [x] Realizado
- **Jugadores:** 2 jugadores — Online P2P *(y modo rápido con pistas vs Bot IA)*.
- **De qué trata:** Cada jugador elige un personaje secreto y, haciendo preguntas de sí/no por turnos, va abatiendo las tarjetas que no coinciden hasta adivinar el personaje del rival.
- **Estética sugerida:** Tablero plegable retro de tarjetas ilustradas — plástico cálido mate (rojo/azul clásico), retratos vectoriales simpáticos y efecto `cardFlip()` al tumbar cada ficha.

---

## 🎲 Dados y Cartas

### 8. Generala / Yahtzee
- [ ] Realizado
- **Jugadores:** 1 a 8 jugadores — Local, vs Bot IA y Online P2P.
- **De qué trata:** Lanzas 5 dados (hasta 3 tiros por turno, apartando los que te sirvan) para completar combinaciones en la hoja de puntaje (escalera, full, póker, generala). Gana quien sume más puntos al final.
- **Estética sugerida:** Tapete de bar vintage y cubilete de cuero — ideal para lucir `sensors.js` sacudiendo el móvil para tirar los 5 dados a la vez, hoja tipo libreta de puntaje y sonidos `diceShake()`, `diceRoll()` y `diceLand()`.

### 9. Blackjack / 21
- [ ] Realizado
- **Jugadores:** 1 a 6 jugadores *(todos contra la banca / Crupier IA)* — Solo, Local y Online P2P.
- **De qué trata:** Sumas cartas buscando acercarte a 21 sin pasarte, decidiendo si pedir otra carta, plantarte o doblar apuesta con fichas virtuales.
- **Estética sugerida:** Mesa de casino clásica cálida — paño verde botella con borde de cuero y madera, cartas ilustradas nítidas, fichas de cerámica apilables y sonidos `cardDeal()`, `cardFlip()` y `softChime()`.

---

## 📝 Fiesta y Palabras

### 10. Letras Cruzadas *(estilo Scrabble)*
- [ ] Realizado
- **Jugadores:** 2 a 4 jugadores — vs Bot IA y Online P2P *(opción de tablero Clásico `15×15` y Turbo `11×11`)*.
- **De qué trata:** Cada jugador tiene 7 fichas con letras y forma palabras conectadas como un crucigrama aprovechando casillas multiplicadoras de letra y palabra. Gana quien tenga más puntos al agotarse las fichas.
- **Estética sugerida:** Madera de escritorio / biblioteca cálida — atril de roble, fichas de marfil/madera con valor numérico grabado, tapete en tonos salvia y crema, y sistema de validación de diccionario en español (o modo *Desafío/Impugnar*).

### 11. Código Secreto *(estilo Codenames)*
- [ ] Realizado
- **Jugadores:** 4 a 16 jugadores *(2 equipos: Maestro de Espías + Agentes)* — Online P2P.
- **De qué trata:** En una matriz `5×5` de palabras, el jefe de cada equipo da una pista de una sola palabra y un número para que su equipo descubra sus agentes sin tocar los del rival ni al asesino.
- **Estética sugerida:** Carpeta de espía / archivo confidencial — papel manila, tarjetas de cartón crema con sellos de tinta (rojo carmín, azul tinta, gris expediente y negro asesino) y sonidos `paperRustle()`, `cardFlip()` y `stamp/woodTap()`.

---

## 🗺️ Retos Grandes (Para más adelante)

### 12. Magnate Express *(estilo Monopoly)*
- [ ] Realizado
- **Jugadores:** 2 a 6 jugadores — Local, vs Bot IA y Online P2P.
- **De qué trata:** Versión ágil de tablero de compraventa de propiedades (`24` casillas en vez de `40`, sin hipotecas eternas) para partidas de 10–15 minutos comprando calles, construyendo y cobrando alquileres.
- **Estética sugerida:** Tablero de ciudad ilustrada vintage — cartón crema, billetes pastel retro, casas/hoteles de madera y dado interactivo con `sensors.js`.

### 13. Colonos / Catán *(proyecto ambicioso)*
- [ ] Realizado
- **Jugadores:** 3 a 6 jugadores — Online P2P *(y bots IA básicos si se aborda)*.
- **De qué trata:** Isla hexagonal donde los jugadores recolectan recursos según los dados, comercian entre sí y construyen caminos, poblados y ciudades para sumar puntos de victoria.
- **Estética sugerida:** Mapa de isla artesanal en acuarela/madera — hexágonos de bosque, trigo, arcilla, ovejas y montaña con mar cálido. *Nota: alta complejidad de reglas, UI y testeo; conviene dejarlo para cuando el Arcade tenga más juegos por turnos pulidos.*
