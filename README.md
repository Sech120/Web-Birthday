# El cumple de Marina 🎂 — versión GitHub Pages

La web lista para publicar está en la carpeta **`docs/`**. Es 100 % estática: no necesita servidor, no usa ninguna API externa (ni Wikipedia ni Google Fonts) y funciona en móvil, tablet y ordenador.

- **Todas las fases y pruebas están abiertas** desde el principio (se pueden jugar en cualquier orden) y el candado final se puede intentar en cualquier momento.
- **Se empieza sin progreso.** El progreso se guarda en el navegador de cada dispositivo: si Marina juega en el móvil, sigue en el móvil aunque lo cierre.

La carpeta `CumpleMarina/` es la versión anterior en ASP.NET Core. La web publicada ya no la usa.

## 1. Publicar en GitHub Pages

1. Crea un repositorio **público** en GitHub y sube **solo `docs/` y este `README.md`**. No subas `CumpleMarina/`: sus fotos originales tienen nombres que delatan las respuestas y varias guardan la ubicación GPS en los metadatos. Las de `docs/media/` ya no la tienen. El `.gitignore` ya excluye esa carpeta si subes con Git.
2. En el repositorio: **Settings → Pages → Build and deployment**
   - *Source*: **Deploy from a branch**
   - *Branch*: `main` y carpeta **`/docs`** → **Save**.
3. En un par de minutos estará en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/`.

> Si prefieres subir solo el contenido de `docs/` a la raíz del repositorio, elige la carpeta `/ (root)` en el paso 2.

⚠️ **En la cuenta gratuita, el repositorio de GitHub Pages tiene que ser público:** cualquiera con el enlace puede ver vuestras fotos, y quien sepa abrir las herramientas de desarrollador del navegador puede leer las respuestas en `docs/data/*.json`. La web no aparece en Google (lleva `noindex`), pero no es privada.

## 2. Probarla en tu ordenador

Abrir `index.html` con doble clic **no funciona** (el navegador bloquea los ficheros locales). Usa un servidor local:

```
cd docs
python -m http.server 8000
```

y abre `http://localhost:8000`. En VS Code también vale la extensión *Live Server*.

## 3. Modo pruebas

Añade `?pruebas` a la dirección, por ejemplo `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/?pruebas`. Aparece abajo una barra con **«Completar minijuego actual»** y **«Reiniciar progreso»**. Solo afecta al navegador donde la abras; Marina no la ve si entra por la dirección normal.

## 4. Empezar de cero

- **En un dispositivo:** abre la web con `?pruebas` y pulsa «Reiniciar progreso».
- **En todos los dispositivos a la vez:** cambia el número `"version"` en `docs/data/fases.json` (por ejemplo de `1` a `2`). La próxima vez que se abra la web, cada navegador borrará su progreso.

Si pruebas en el móvil de Marina antes de dárselo, reinicia el progreso al terminar.

## 5. Configuración y contenido (`docs/data/`)

| Fichero | Qué contiene |
|---|---|
| `fases.json` | Orden de las fases, `version` (ver arriba) y `desbloquearTodo` (`true` = todo abierto; `false` = hay que superar cada prueba para pasar a la siguiente) |
| `fase1-cine.json` … `fase4-fotos.json` | Preguntas, respuestas aceptadas, crucigrama, etc. (el mismo formato que antes) |
| `final.json` | Candado y mensaje del regalo |

La combinación del candado son los `fragment` de cada fase, uno detrás de otro: **0811**.

## 6. Fotos (todas locales, en `docs/media/`)

Los ficheros tienen nombres neutros para que el nombre no delate la respuesta.

| Carpeta | Juego | Nombres |
|---|---|---|
| `media/framed/r1/` … `r8/` | Framed (fase 2) | `1.png` … `6.png`, del más difícil al más fácil. r1 Red Dead 2 · r2 BioShock · r3 Spider-Man Remastered · r4 Destiny 2 · r5 Dark Souls Remastered · r6 Elden Ring · r7 Final Fantasy XVI · r8 The Witcher 3 |
| `media/especie/` | ¿Quién es quién? (fase 3) | `especies-1.jpg` … `especies-12.jpg` (número de la pregunta). Son las fotos de Wikipedia que la versión anterior había descargado; puedes sustituirlas por las vuestras con el mismo nombre |
| `media/geo/` | ¿Dónde estábamos? (fase 4) | `p01.jpg` … `p12.jpg` (el `id` de cada foto en `fase4-fotos.json`) |
| `descargas/` | PDF de la guía de El Hierro | `guia-el-hierro.pdf` |

**Para cambiar o añadir una foto:** súbela con el nombre de la tabla. Si añades una nueva, pon su nombre en el JSON:
- Framed: lista `frames` de la ronda (`"r1/1.png"`, …, rutas dentro de `media/framed/`).
- Especies: campo `image` de la pregunta (`"especie/especies-1.jpg"`, ruta dentro de `media/`).
- Geo: campo `file` de la foto (`"p01.jpg"`, dentro de `media/geo/`).

GitHub Pages distingue mayúsculas y minúsculas: `Foto.JPG` y `foto.jpg` son ficheros distintos.

Las fotos de `media/geo/` están reducidas a 2000 px como máximo y giradas según la orientación de la cámara (los originales siguen en `CumpleMarina/CumpleMarina/Media/geo/`). Si subes fotos nuevas directamente del móvil, mejor que no pasen de 2-3 MB para que carguen rápido con datos.
