# Lumen

Reproductor web minimalista para listas **M3U/M3U8**, streams **HLS** y archivos de
video locales. Funciona 100 % en el cliente: no hay backend, base de datos ni
servicios en la nube.

## Requisitos

- Node.js 18 o superior.
- pnpm 12.11.2 (el proyecto fija esta versión en el campo `packageManager`).

## Instalación y uso

Este proyecto se gestiona con **pnpm**; no uses `npm install` ni `yarn`.

    pnpm install
    pnpm dev

Abre la URL que imprime Vite (por defecto `http://localhost:5173`).

Para generar la versión de producción:

    pnpm build
    pnpm preview

Si pnpm bloquea los scripts de build, ejecuta `pnpm approve-builds` para
autorizarlos de forma interactiva. En este repositorio ya están permitidos en
`pnpm-workspace.yaml` mediante `allowBuilds`.

## Funcionalidad

- **Cargar listas**: archivo local `.m3u/.m3u8`, URL remota (`fetch`, con aviso
  amigable si el servidor bloquea por CORS) o videos locales.
- **Lista lateral**: búsqueda por nombre, agrupación por categoría
  (`group-title` o `#EXTGRP`) y navegación por teclado.
- **Reproducción**: Video.js 8 con VHS para HLS y MP4/MKV locales; controles de
  play/pausa, volumen, seek y pantalla completa.
- **Persistencia**: las listas M3U (nombre, origen e ítems) y la última lista
  activa se guardan en `localStorage`; también el último elemento y su posición
  aproximada, el volumen, el silencio y el idioma.
- **Temas**: claro y oscuro, conmutables desde la cabecera y persistidos en
  `localStorage` (`lumen.theme`), oscuro por defecto.
- **Favoritos y recientes**: marca canales con estrella (persistido en
  `lumen.favorites`) y accede a los últimos 10 reproducidos (`lumen.recents`);
  pestañas Todos / Favoritos / Recientes en el panel lateral.
- **Gestión de almacenamiento**: papelera junto al selector de listas para
  borrar una lista o un canal, botón "Borrar Todo" con confirmación y toast
  con opción de deshacer.
- **Pistas de audio y subtítulos**: selector de pistas de audio y subtítulos
  (incluyendo archivos locales `.vtt`/`.srt`, con conversión SRT→VTT en el
  cliente) para Video.js y movi-player; preferencias persistidas en
  `lumen.audioLang` / `lumen.subLang`.
- **PiP**: botón en la barra de controles y atajo `P`. Si el navegador no lo
  soporta, el botón no se muestra.
- **i18n**: español por defecto e inglés, con selector en la cabecera.
- **Búsqueda difusa**: ignora tildes y mayúsculas y tolera letras intermedias
  (`espn` encuentra `ESPN 2`).
- **Guía EPG**: si la cabecera `#EXTM3U` declara `url-tvg` (o `x-tvg-url`), se
  descarga el XMLTV y se muestran «Ahora» y «Después» del canal activo.
- **Ocultar canales y grupos**: botón de ojo por canal y por grupo, guardado en
  `lumen.hidden`, con un conmutador para revelarlos y volver a mostrarlos.
- **Arrastrar y soltar**: suelta archivos `.m3u/.m3u8` o videos sobre la ventana.
- **Copia de seguridad JSON**: exporta e importa listas, favoritos, recientes,
  ocultos, tema y color de acento (los archivos locales quedan fuera).
- **Compartir por QR**: genera un código QR de la URL del canal actual.
- **Acentos**: cinco paletas (índigo, esmeralda, rosa, ámbar y cielo) con
  variante propia para cada tema.
- **PWA**: instalable, con precache de la aplicación y actualización automática.

### Atajos de teclado

| Tecla | Acción |
| --- | --- |
| `Espacio` / `K` | Reproducir / pausar |
| `←` / `→` | Retroceder / avanzar 10 s |
| `↑` / `↓` | Subir / bajar volumen 10 % |
| `F` | Pantalla completa |
| `M` | Silenciar |
| `P` | Imagen en imagen |
| `?` | Mostrar / ocultar la ayuda |

Dentro de la lista, las flechas mueven el foco, `Inicio`/`Fin` saltan al
extremo y `Enter`/`Espacio` reproducen. Los atajos globales no se disparan
mientras se escribe en un campo o se navega la lista.

## Notas

- Los archivos de video locales se sirven con `ObjectURL` y viven solo en la
  sesión actual: **nunca** se guardan en `localStorage`.
- Si al cargar una URL aparece un error de red, normalmente es CORS del servidor;
  prueba a descargar el archivo `.m3u` y abrirlo localmente.
- Video.js se carga de forma diferida para mantener pequeño el bundle inicial;
  `movi-player` (FFmpeg/WebCodecs) solo se descarga cuando un formato no nativo
  lo necesita, y `qrcode` al abrir el diálogo del QR.
- El service worker solo se registra en la build de producción:
  `pnpm build && pnpm preview` permite probar la instalación como PWA.

## Estructura

    lumen/
    ├── index.html
    ├── package.json
    ├── pnpm-workspace.yaml
    ├── vite.config.js
    ├── public/
    │   ├── favicon.svg
    │   ├── favicon.ico
    │   ├── apple-touch-icon-180x180.png
    │   ├── maskable-icon-512x512.png
    │   ├── pwa-64x64.png
    │   ├── pwa-192x192.png
    │   └── pwa-512x512.png
    └── src/
        ├── main.js
        ├── App.svelte
        ├── lib/
        │   ├── stores/
        │   │   ├── playlist.svelte.js
        │   │   ├── player.svelte.js
        │   │   ├── i18n.svelte.js
        │   │   └── toasts.svelte.js
        │   ├── components/
        │   │   ├── Player.svelte
        │   │   ├── PlaylistPanel.svelte
        │   │   ├── Toolbar.svelte
        │   │   ├── LanguageSwitcher.svelte
        │   │   ├── Toasts.svelte
        │   │   └── ShortcutsHelp.svelte
        │   ├── utils/
        │   │   ├── m3uParser.js
        │   │   ├── keyboard.js
        │   │   ├── dialog.js
        │   │   ├── storage.js
        │   │   └── videoCapabilities.js
        │   └── locales/
        │       ├── es.json
        │       └── en.json
        └── styles/
            └── global.css
