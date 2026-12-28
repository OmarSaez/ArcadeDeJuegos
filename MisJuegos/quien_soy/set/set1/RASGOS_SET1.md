# Set 1 — Vecindario Clásico (Tabla de Rasgos)

Documento base del **Set 1** de **¿Quién Soy?** (`MisJuegos/quien_soy/set/set1/`).
Sirve como referencia de equilibrio matemático para diseñar futuros sets (Set 2, Set 3, sets temáticos o personalizados).

---

## 📊 Resumen de equilibrio (24 personajes)

La regla de oro para que el juego sea justo y divertido es:
1. **Ningún rasgo debe ser único** (ideal: entre `4` y `12` personajes por categoría).
2. **Los 24 personajes deben tener combinaciones únicas** (ninguna huella de rasgos repetida).
3. **Imágenes cuadradas (`384×384` WebP)**, estilo cartoon limpio, fondo pastel liso de borde a borde y sin texto.

| Categoría | Clave JSON | Distribución (Total = 24) |
|---|---|---|
| Género | `gender` | `12` hombre (`male`) · `12` mujer (`female`) |
| Color de pelo | `hairColor` | `4` negro · `4` castaño · `4` rubio · `4` pelirrojo · `4` canoso · `4` calvo |
| Largo de pelo | `hairLength` | `12` corto (`short`) · `8` largo (`long`) · `4` calvo (`bald`) |
| Lentes | `glasses` | `6` sí · `18` no |
| Sombrero / Gorra / Gorro | `hat` | `6` sí · `18` no |
| Barba o Bigote | `facialHair` | `3` barba (`beard`) · `3` bigote (`mustache`) · `18` ninguno (`none`) |
| Aretes | `earrings` | `6` sí · `18` no |
| Pecas | `freckles` | `6` sí · `18` no |
| Sonrisa con dientes | `teethSmile` | `12` sí · `12` no |
| Color de ropa | `shirtColor` | `6` roja · `6` azul · `6` verde · `6` amarilla |

---

## 📋 Tabla completa de los 24 personajes

| # | Archivo | Nombre | Género | Color pelo | Largo pelo | Lentes | Sombrero | Vello facial | Aretes | Pecas | Dientes | Ropa |
|---:|---|---|---|---|---|:---:|:---:|---|:---:|:---:|:---:|---|
| 01 | `01_mateo.webp` | Mateo | Hombre | Negro | Corto | Sí | No | Barba | No | No | Sí | Roja |
| 02 | `02_sofia.webp` | Sofía | Mujer | Negro | Largo | No | Sí (boina) | No | Sí | No | Sí | Azul |
| 03 | `03_lucas.webp` | Lucas | Hombre | Castaño | Corto | No | Sí (gorra) | Bigote | No | Sí | No | Verde |
| 04 | `04_valentina.webp` | Valentina | Mujer | Castaño | Largo | Sí | No | No | No | Sí | Sí | Amarilla |
| 05 | `05_tomas.webp` | Tomás | Hombre | Rubio | Corto | No | No | No | No | Sí | Sí | Azul |
| 06 | `06_camila.webp` | Camila | Mujer | Rubio | Largo | No | No | No | Sí | No | No | Roja |
| 07 | `07_diego.webp` | Diego | Hombre | Rubio | Corto | No | Sí (gorro) | No | No | No | No | Amarilla |
| 08 | `08_elena.webp` | Elena | Mujer | Rubio | Corto | Sí | No | No | No | Sí | Sí | Verde |
| 09 | `09_bruno.webp` | Bruno | Hombre | Pelirrojo | Corto | No | No | Bigote | No | Sí | No | Roja |
| 10 | `10_lucia.webp` | Lucía | Mujer | Pelirrojo | Largo | No | Sí (pamelón) | No | Sí | Sí | Sí | Verde |
| 11 | `11_martin.webp` | Martín | Hombre | Pelirrojo | Corto | No | No | No | No | No | Sí | Azul |
| 12 | `12_paula.webp` | Paula | Mujer | Pelirrojo | Corto | No | No | No | No | No | No | Azul |
| 13 | `13_arturo.webp` | Arturo | Hombre | Canoso | Corto | Sí | No | Barba | No | No | No | Verde |
| 14 | `14_carmen.webp` | Carmen | Mujer | Canoso | Corto | Sí | Sí (boina) | No | Sí | No | Sí | Roja |
| 15 | `15_hector.webp` | Héctor | Hombre | Canoso | Corto | No | Sí (fedora) | Bigote | No | No | Sí | Amarilla |
| 16 | `16_rosa.webp` | Rosa | Mujer | Canoso | Largo | No | No | No | Sí | No | No | Azul |
| 17 | `17_ramon.webp` | Ramón | Hombre | Calvo | Calvo | No | No | No | No | No | Sí | Roja |
| 18 | `18_oscar.webp` | Óscar | Hombre | Calvo | Calvo | Sí | No | No | No | No | No | Azul |
| 19 | `19_sergio.webp` | Sergio | Hombre | Calvo | Calvo | No | No | Barba | No | No | Sí | Verde |
| 20 | `20_victor.webp` | Víctor | Hombre | Calvo | Calvo | No | No | No | No | No | No | Amarilla |
| 21 | `21_alma.webp` | Alma | Mujer | Negro | Corto | No | No | No | No | No | No | Amarilla |
| 22 | `22_nadia.webp` | Nadia | Mujer | Negro | Largo | No | No | No | Sí | No | Sí | Verde |
| 23 | `23_clara.webp` | Clara | Mujer | Castaño | Largo | No | No | No | No | No | No | Roja |
| 24 | `24_irene.webp` | Irene | Mujer | Castaño | Largo | No | No | No | No | No | No | Amarilla |

---

## 🛠️ Cómo crear un Set nuevo

1. Crea una carpeta `MisJuegos/quien_soy/set/set2/` (o el ID que prefieras).
2. Guarda las 24 imágenes cuadradas (`384×384` WebP o PNG).
3. Copia la estructura de `set1.json` y `set1.js`, registrando tu set en `window.QUIEN_SOY_SETS.push({ ... })` con `folder: "set/set2/"`.
4. Incluye `<script src="set/set2/set2.js"></script>` en `MisJuegos/quien_soy/index.html` — aparecerá automáticamente en el selector de **Set de personajes** del Lobby.
5. Revisa que cada categoría tenga entre `4` y `12` coincidencias y que ningún personaje duplique la misma combinación de rasgos.
