# Librerie incluse

Sono copiate qui per non dipendere da CDN di terzi, così il browser non contatta altri server.

| File | Origine | Licenza |
|---|---|---|
| `mediabunny.min.mjs` | [mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8, `dist/bundles/mediabunny.min.mjs` | MPL-2.0 (`mediabunny.LICENSE`) |
| `libheif-bundle.mjs` | [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7, `libheif-wasm/libheif-bundle.mjs`: build Emscripten non modificata di [libheif](https://github.com/strukturag/libheif) | LGPL-3.0 (`libheif.LICENSE`). Il file è separato e sostituibile; il sorgente è ai link indicati. |
| `fonts/syne-*` | [Syne](https://gitlab.com/bonjour-monde/fonderie/syne-typeface) via @fontsource/syne 5.3.1 | SIL OFL 1.1 |
| `fonts/instrument-sans-*` | Instrument Sans via @fontsource/instrument-sans 5.3.1 | SIL OFL 1.1 |
| `fonts/playfair-display-*` | Playfair Display via @fontsource/playfair-display 5.3.1 | SIL OFL 1.1 |
| `fonts/archivo-black-*` | Archivo Black via @fontsource/archivo-black 5.3.1 | SIL OFL 1.1 |
| `fonts/caveat-*` | Caveat via @fontsource/caveat 5.3.1 | SIL OFL 1.1 |

Il testo della licenza OFL è in `fonts/OFL.txt`. Ogni famiglia ha i propri autori, indicati nei pacchetti @fontsource.

Per aggiornare libheif:
```sh
npm pack libheif-js@<versione> && tar xzf libheif-js-*.tgz
cp package/libheif-wasm/libheif-bundle.mjs vendor/ && cp package/libheif-wasm/LICENSE vendor/libheif.LICENSE
```

Per aggiornare Mediabunny:
```sh
npm pack mediabunny@<versione> && tar xzf mediabunny-*.tgz
cp package/dist/bundles/mediabunny.min.mjs vendor/
```
