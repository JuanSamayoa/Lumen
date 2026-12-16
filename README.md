# Lumen

Reproductor web minimalista para listas **M3U/M3U8**, streams **HLS** y archivos de
video locales. Funciona al 100 % en el cliente: no hay backend, base de datos ni
servicios en la nube. Convierte una lista que el usuario ya tiene en una
experiencia de reproducción limpia dentro del navegador, en escritorio y móvil.

## Identidad y propósito

- **Nombre:** Lumen. Lema: «Reproductor M3U».
- **Plataforma:** aplicación web de una sola página, instalable como PWA.
- **Público:** uso personal y doméstico; el usuario aporta su propia lista.
- **Propuesta:** una URL, un archivo `.m3u` o unas credenciales Xtream, y ya
  está reproduciendo. Sin registro, sin cuentas, sin telemetría.

## Propuesta de valor y funcionalidades clave

### Fuentes de contenido

- **Listas locales:** archivos `.m3u` / `.m3u8` desde el dispositivo.
- **Listas remotas:** URL cargada con `fetch`, con aviso claro cuando el
  servidor bloquea por CORS.
- **Xtream Codes:** formulario con servidor, usuario y contraseña que construye
  el endpoint `get.php` con `type=m3u_plus` y `output=m3u8`. La contraseña no se
  persiste; la identidad de la lista omite la query.
- **Videos locales:** archivos de video individuales o múltiples, servidos con
  `ObjectURL` y limitados a la sesión actual.

### Reproducción

- **Motor principal:** Video.js 8 con VHS para HLS; MP4 y WebM se reproducen de
  forma nativa.
- **Códecs y contenedores no nativos:** MKV, AVI, MOV y formatos exóticos se
  delegan a movi-player (FFmpeg/WebCodecs), que solo se descarga cuando hace
  falta.
- **Controles:** reproducción/pausa, volumen, seek, pantalla completa,
  imagen en imagen (PiP) y atajos de teclado.
- **Pistas de audio y subtítulos:** selector de pistas para ambos motores, más
  carga de subtítulos locales `.vtt` / `.srt` con conversión SRT→VTT en el
  cliente.
- **Guía EPG:** si la cabecera `#EXTM3U` declara `url-tvg`, `x-tvg-url` o
  `tvg-url`, se descarga el XMLTV y se muestran «Ahora» y «Después» del canal
  activo.
- **Media Session:** título, grupo, carátula y controles del sistema operativo.

### Organización y búsqueda

- **Lista lateral** con búsqueda por nombre, agrupación por `group-title` o
  `#EXTGRP` y navegación por teclado.
- **Búsqueda difusa:** ignora tildes y mayúsculas y tolera letras intermedias
  (`espn` encuentra `ESPN 2`).
- **Pestañas:** Todos / Favoritos / Recientes.
- **Ocultar canales y grupos:** botón de ojo por canal y por grupo, guardado en
  `lumen.hidden`, con un conmutador para revelarlos.
- **Favoritos y recientes:** marca canales con estrella (`lumen.favorites`) y
  accede a los últimos 10 reproducidos (`lumen.recents`).

### Persistencia y gestión de datos

- Las listas M3U (nombre, origen e ítems), la última lista activa, el último
  elemento y su posición aproximada, el volumen, el silencio, el idioma, el tema
  y el acento se guardan en `localStorage` con prefijo `lumen.`.
- **Límites:** hasta 5000 ítems por lista persistidos y hasta 4000 posiciones de
  reproducción.
- **Papelera:** borrar una lista o un canal, con opción de deshacer mediante
  toast.
- **Borrar todo:** con confirmación y toast de resultado.
- **Copia de seguridad JSON:** exporta e importa listas, favoritos, recientes,
  ocultos, tema y color de acento. Los archivos locales quedan fuera.
- **Compartir por QR:** genera un código QR de la URL del canal actual, con
  enmascaramiento de credenciales en el texto visible.

### Personalización y experiencia

- **Temas:** claro y oscuro, conmutables desde la cabecera y persistidos en
  `lumen.theme`, oscuro por defecto.
- **Acentos:** cinco paletas (índigo, esmeralda, rosa, ámbar y cielo), con
  variante propia para cada tema.
- **i18n:** español por defecto e inglés completo, con selector en la cabecera.
- **Arrastrar y soltar:** suelta archivos `.m3u/.m3u8` o videos sobre la
  ventana.
- **PWA:** instalable, con precache de la aplicación y actualización automática.
- **Accesibilidad:** enlace «Saltar al contenido», navegación por teclado,
  roles ARIA, diálogos nativos con foco y `Esc`, y contraste por tema.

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

## Stack tecnológico

| Tecnología | Rol |
| --- | --- |
| Svelte 5.60.1 | Interfaz reactiva con runes (`$state`, `$derived`, `$effect`) |
| Vite 8.4.1 | Bundler y servidor de desarrollo |
| @sveltejs/vite-plugin-svelte 7.3.3 | Integración de Svelte con Vite |
| vite-plugin-pwa 2.0.0 | PWA, precache y service worker con actualización automática |
| @iptv/playlist 1.2.1 | Parseo de listas M3U |
| video.js 8.24.2 + VHS | Reproducción HLS y archivos multimedia |
| movi-player 0.4.1 | Decodificador por software (FFmpeg/WebCodecs) bajo demanda |
| qrcode 1.5.4 | Generación de códigos QR |
| svelte-i18n 4.0.1 | Internacionalización (español e inglés) |

## Arquitectura y funcionamiento de carpetas

```text
lumen/
├── index.html
├── package.json
├── pnpm-workspace.yaml
├── vite.config.js
├── svelte.config.js
├── vercel.json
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
```

### Responsabilidades por parte

- **`index.html`**: documento base, metadatos PWA, carga de fuentes y aplicación
  del tema guardado antes del primer pintado.
- **`src/main.js`**: espera a que i18n esté listo y monta la aplicación.
- **`src/App.svelte`**: composición de la interfaz, tema y acento, atajos
  globales, arrastrar y soltar, copia de seguridad y instalación PWA.
- **`src/lib/stores/`**: estado global. `playlist.svelte.js` gestiona listas,
  búsqueda, favoritos, recientes, ocultos y persistencia; `player.svelte.js`
  registra el motor activo; `i18n.svelte.js` carga los diccionarios;
  `toasts.svelte.js` gestiona notificaciones.
- **`src/lib/components/`**: piezas de interfaz: reproductor, panel de lista,
  barra de fuentes, selector de idioma, toasts y ayuda de atajos.
- **`src/lib/utils/`**: parseo M3U y EPG, teclado, diálogos, almacenamiento y
  detección de capacidades de video.
- **`src/lib/locales/`**: diccionarios español e inglés.
- **`src/styles/global.css`**: estilos globales, temas y responsive.
- **`public/`**: iconos y recursos estáticos de la PWA.
- **`vite.config.js`**: build, división de chunks y configuración de la PWA.
- **`vercel.json`**: despliegue como SPA con reescrituras y cabeceras.

## Seguridad, rendimiento y calidad

### Seguridad y privacidad

- Todo ocurre en el cliente: no hay servidor, cuenta ni telemetría.
- La contraseña de Xtream no se persiste; la URL fuente se identifica sin la
  query.
- Los archivos locales usan `ObjectURL` y viven solo en la sesión; nunca se
  guardan en `localStorage`.
- El acceso a `localStorage` es defensivo y avisa cuando la cuota se llena.
- Los errores de red/CORS se traducen en mensajes claros en lugar de fallos
  silenciosos.

### Rendimiento

- Video.js se carga de forma diferida para mantener pequeño el bundle inicial.
- movi-player y `qrcode` se importan solo cuando se necesitan.
- El chunk de Video.js se separa en su propio bundle (`manualChunks`).
- La PWA precachea la aplicación y cachea el WASM de movi tras el primer uso.
- La EPG se descarga y parsea en segundo plano, con límites de canales y
  programas.
- La posición de reproducción se guarda con limitación de frecuencia.

### Calidad y accesibilidad

- Navegación completa por teclado, con atajos globales y roving tabindex en
  listas y pestañas.
- Diálogos nativos con foco atrapado, fondo inerte y cierre con `Esc`.
- Enlace «Saltar al contenido», roles ARIA y etiquetas accesibles.
- Contraste y variantes de color por tema claro/oscuro.
- Diseño responsive para escritorio y móvil.
- No se registra una suite de pruebas automatizadas en el proyecto; la
  validación se apoya en la build de producción y la revisión manual.

## Notas de comportamiento

- Los archivos de video locales viven solo en la sesión actual.
- Un error de red al cargar una URL suele ser CORS del servidor; descarga el
  archivo `.m3u` y ábrelo localmente.
- El service worker solo se registra en la build de producción.
- La PWA implementa uso sin conexión como comodidad, no como promesa del
  producto.