# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Un único usuario: el propietario del proyecto. La situación es doméstica y personal —quiere ver sus
propias listas IPTV y videos locales en el navegador, en el escritorio y en el móvil, sin instalar
software ni crear cuentas. Su tarea concreta es pegar una URL, abrir un `.m3u` o introducir las
credenciales de su servidor Xtream, y ponerse a ver. No hay usuarios externos, ni roles, ni cuentas,
ni administración.

## Product Purpose

Lumen es un reproductor web para listas M3U/M3U8, streams HLS y archivos de video locales. Existe
para convertir una lista que el usuario ya tiene en una experiencia de reproducción limpia dentro
del navegador, sin backend. El éxito es concreto: la lista carga en segundos, el canal se encuentra
sin esfuerzo y la reproducción no se cae, tanto en la computadora como en el teléfono.

## Positioning

Todo el reproductor vive en el cliente: no hay servidor, ni cuenta, ni catálogo, ni un solo dato que
salga del dispositivo. Un servicio comercial vecino no puede copiar honestamente esa combinación,
porque su modelo de negocio depende de cuentas, telemetría y contenido propio. Lumen no vende nada y
no sabe qué ve el usuario.

## Operating Context

- Fuente habitual: pegar la URL de una lista, soltar un `.m3u` en la ventana, o introducir servidor,
  usuario y contraseña de Xtream Codes.
- Tras la primera carga, la lista queda en `localStorage` y se reabre al volver a entrar.
- Uso de escritorio con teclado (Espacio/K, flechas, F, M, P, `?`); uso en móvil desde el navegador o
  desde la app instalada.
- Listas grandes: miles de canales agrupados por `group-title` o `#EXTGRP`, con guía EPG cuando la
  cabecera declara `url-tvg`.
- Videos locales para pruebas y reproducciones sueltas, servidos con `blob:` y limitados a la sesión.

## Capabilities and Constraints

Confirmado en el código y por el propietario:

- Carga local, remota (`fetch`, con aviso cuando el servidor bloquea por CORS) y Xtream Codes
  (`get.php` con `output=m3u8`); la contraseña nunca se persiste.
- HLS con Video.js + VHS; MP4/WebM nativos; MKV y códecs exóticos con movi-player
  (FFmpeg/WebCodecs), cargado solo cuando hace falta.
- Búsqueda difusa (normaliza NFD, ignora tildes y mayúsculas, tolera letras intermedias), pestañas
  Todos/Favoritos/Recientes, ocultar canal y ocultar grupo, EPG «Ahora / Después».
- Pistas de audio y subtítulos, incluidos `.vtt`/`.srt` locales con conversión SRT→VTT; PiP y
  pantalla completa.
- Tema claro/oscuro y cinco acentos; español por defecto con inglés completo.
- Copia de seguridad JSON (listas, favoritos, recientes, ocultos, tema, acento), compartir por QR,
  arrastrar y soltar sobre la ventana, e instalación como PWA.
- Persistencia únicamente en `localStorage` (`lumen.*`), con techo de 5000 ítems por lista y 4000
  posiciones, y aviso cuando la cuota se llena.
- **Invariantes:** 100 % cliente y sin backend; un solo archivo para empezar, sin configuración
  previa; se acepta cualquier fuente M3U/Xtream, porque Lumen no incluye ni recomienda contenido.
- El reproductor no pide registro ni mide uso: la lista nunca sale del dispositivo.

No decidido o fuera de alcance:

- El uso offline después de instalar la PWA **no** es un requisito declarado: está implementado como
  comodidad, no como promesa del producto.
- No hay build path de superficies visuales registrado. El propietario considera el producto
  terminado y listo para usar, así que el trabajo futuro es refinamiento, no invención de superficies.

## Brand Commitments

- Nombre: Lumen. Lema: «Reproductor M3U».
- Interfaz en español por defecto, con inglés como alternativa completa.
- Sin logotipo externo: la marca es el nombre, un icono SVG en línea y los iconos de la PWA.

## Evidence on Hand

- Ninguna. No hay testimonios, usuarios, métricas, benchmarks ni capturas, y las listas M3U reales
  del propietario no están en el repositorio. El trabajo futuro no debe inventar prueba social ni
  cifras de rendimiento.

## Product Principles

1. **Nada sale del dispositivo.** Si una función necesita servidor, cuenta o telemetría, no entra.
2. **Cero puesta en marcha.** Una URL o un archivo, y ya está reproduciendo.
3. **La lista es del usuario.** Lumen acepta cualquier fuente y no ofrece contenido propio.
4. **La interfaz cede ante el video.** Controles discretos, teclado primero, nada compite con la
   imagen.
5. **Fallar con salida.** Sin CORS, sin PiP o sin códec compatible, siempre hay un mensaje claro y un
   camino alternativo.

## Accessibility & Inclusion

Ningún estándar formal fue exigido. El código ya funciona de punta a punta con teclado —atajo
global, pestañas con flechas/Inicio/Fin, diálogos nativos con foco y `Esc`, enlace «Saltar al
contenido»— y eso se mantiene como suelo, no como techo.
