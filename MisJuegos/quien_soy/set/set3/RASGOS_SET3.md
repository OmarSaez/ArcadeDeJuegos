# Set 3 — Zoológico Urbano (Tabla de Rasgos)

Documento base del **Set 3** de **¿Quién Soy?** (`MisJuegos/quien_soy/set/set3/`).
Temática: **24 animales cartoon con ropa** — **sin ninguna especie única** (`6 especies × 4 personajes`).

---

## 📊 Resumen de equilibrio (24 animales)

| Categoría | Clave JSON | Distribución (Total = 24) |
|---|---|---|
| Especie | `species` | `4` perro · `4` gato · `4` oso · `4` conejo · `4` búho · `4` rana |
| Clasificación | `isMammal` | `16` mamífero · `8` no mamífero (búhos y ranas) |
| Color de cuerpo | `bodyColor` | `5` café · `5` blanco · `5` naranja · `5` gris · `4` verde (ranas) |
| Lentes | `glasses` | `6` sí · `18` no |
| Sombrero / Gorra | `hat` | `6` sí · `18` no |
| Cuello | `neckwear` | `4` corbatín · `4` bufanda · `16` ninguno |
| Bigotes | `whiskers` | `12` sí (perros, gatos, conejos) · `12` no (osos, búhos, ranas) |
| Sonrisa con dientes | `teethSmile` | `12` sí · `12` no *(búhos siempre `no` por el pico)* |
| Color de ropa | `shirtColor` | `6` roja · `6` azul · `6` verde · `6` amarilla |

- **Bot IA de entropía óptima:** aísla `24/24` personajes en un máximo de **6 preguntas**.
- **Preguntas declarativas:** 23 preguntas en `set3.questions`.

---

## 📋 Tabla completa de los 24 personajes

| # | Archivo | Nombre | Especie | Mamífero | Color cuerpo | Lentes | Sombrero | Cuello | Bigotes | Dientes | Ropa |
|---:|---|---|---|:---:|---|:---:|:---:|---|:---:|:---:|---|
| 01 | `01_max.webp` | Max | Perro | Sí | Café | Sí | No | Corbatín | Sí | Sí | Roja |
| 02 | `02_boby.webp` | Boby | Perro | Sí | Blanco | No | Sí | No | Sí | No | Azul |
| 03 | `03_rufus.webp` | Rufus | Perro | Sí | Naranja | No | No | Bufanda | Sí | Sí | Verde |
| 04 | `04_koda.webp` | Koda | Perro | Sí | Gris | No | No | No | Sí | Sí | Amarilla |
| 05 | `05_michi.webp` | Michi | Gato | Sí | Naranja | Sí | No | No | Sí | No | Azul |
| 06 | `06_luna.webp` | Luna | Gato | Sí | Blanco | No | No | Corbatín | Sí | Sí | Roja |
| 07 | `07_sombra.webp` | Sombra | Gato | Sí | Gris | No | Sí | No | Sí | No | Amarilla |
| 08 | `08_nala.webp` | Nala | Gato | Sí | Café | No | No | Bufanda | Sí | Sí | Verde |
| 09 | `09_oso.webp` | Oso | Oso | Sí | Café | No | Sí | No | No | Sí | Amarilla |
| 10 | `10_bambu.webp` | Bambú | Oso | Sí | Blanco | Sí | No | No | No | Sí | Verde |
| 11 | `11_pardo.webp` | Pardo | Oso | Sí | Naranja | No | No | Corbatín | No | No | Roja |
| 12 | `12_bruma.webp` | Bruma | Oso | Sí | Gris | No | No | No | No | Sí | Azul |
| 13 | `13_copo.webp` | Copo | Conejo | Sí | Blanco | No | Sí | No | Sí | Sí | Roja |
| 14 | `14_canela.webp` | Canela | Conejo | Sí | Naranja | Sí | No | Bufanda | Sí | Sí | Azul |
| 15 | `15_tambor.webp` | Tambor | Conejo | Sí | Gris | No | No | No | Sí | No | Verde |
| 16 | `16_miel.webp` | Miel | Conejo | Sí | Café | No | No | No | Sí | No | Amarilla |
| 17 | `17_ulises.webp` | Ulises | Búho | No | Café | Sí | No | No | No | No | Azul |
| 18 | `18_alba.webp` | Alba | Búho | No | Blanco | No | No | Bufanda | No | No | Roja |
| 19 | `19_ocre.webp` | Ocre | Búho | No | Naranja | No | Sí | No | No | No | Verde |
| 20 | `20_ceniza.webp` | Ceniza | Búho | No | Gris | No | No | No | No | No | Amarilla |
| 21 | `21_pepe.webp` | Pepe | Rana | No | Verde | No | Sí | No | No | Sí | Amarilla |
| 22 | `22_reni.webp` | Reni | Rana | No | Verde | Sí | No | Corbatín | No | Sí | Verde |
| 23 | `23_salto.webp` | Salto | Rana | No | Verde | No | No | No | No | No | Roja |
| 24 | `24_tina.webp` | Tina | Rana | No | Verde | No | No | No | No | No | Azul |
