<script>
  import { onMount } from 'svelte';
  import { playlist } from '../stores/playlist.svelte.js';
  import { player } from '../stores/player.svelte.js';
  import { i18n, t } from '../stores/i18n.svelte.js';
  import { pushToast } from '../stores/toasts.svelte.js';
  import { shouldUseSoftwareDecoder } from '../utils/videoCapabilities.js';
  import { read, write } from '../utils/storage.js';
  import { dismissOnOutsideClick } from '../utils/dialog.js';
  import moviWasmUrl from 'movi-player/movi.wasm?url';

  // Canal seleccionado en la lista; el reproductor sigue este estado.
  const current = $derived(playlist.currentItem);
  const epgUrl = $derived(playlist.activeList?.epgUrl ?? null);

  const PLAYER_OPTIONS = {
    controls: true,
    preload: 'metadata',
    fill: true,
    playsinline: true,
    controlBar: {
      // Se reemplaza por el botón propio para poder traducir su etiqueta.
      pictureInPictureToggle: false,
      // Video.js renderiza dos "LIVE" (LiveDisplay y SeekToLive); dejar solo
      // el nativo LiveDisplay evita el texto duplicado.
      seekToLive: false
    },
    html5: {
      vhs: { overrideNative: true }
    }
  };

  // Carátula de respaldo: SVG de Lumen convertido a Data URL.
  const LUMEN_ARTWORK = `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0f0f11"/><circle cx="256" cy="256" r="132" fill="#6366f1" opacity="0.14"/><path d="M212 176l116 80-116 80z" fill="#818cf8"/></svg>`
  )}`;

  const MEDIA_ACTIONS = [
    'play',
    'pause',
    'stop',
    'seekbackward',
    'seekforward',
    'previoustrack',
    'nexttrack'
  ];

  let holder = $state(null);

  // Instancia de Video.js. No es reactiva a propósito: el elemento se crea
  // una sola vez y se controla mediante sus propios eventos.
  let instance = null;
  let activeUrl = null;
  let switching = false;
  let pendingResume = null;
  let lastPositionSave = 0;
  let lastErrorUrl = null;
  let pipButton = null;
  let trackButton = null;
  let disposed = false;

  // Pistas de audio/subtítulos detectadas para el motor activo.
  let audioTracks = $state([]);
  let subtitleTracks = $state([]);
  let trackMenuOpen = $state(false);
  let localSubtitleInput = $state(null);

  // Persistencia de la última selección (lumen.audioLang / lumen.subLang).
  let audioLang = $state(read('audioLang', null));
  let subLang = $state(read('subLang', null));

  // EPG (XMLTV) del canal actual. Se descarga en segundo plano, se cachea por
  // URL y nunca bloquea la reproducción.
  let epgData = $state(null);
  let epgNow = $state(null);
  let epgNext = $state(null);
  let epgClock = $state(Date.now());
  let epgLoadedUrl = null;
  let qrOpen = $state(false);
  let qrDataUrl = $state('');
  let qrDialog = $state(null);
  const epgCache = new Map();
  const epgPending = new Map();
  const EPG_MAX_CHANNELS = 800;
  const EPG_MAX_PROGRAMMES = 5000;

  // Fallback por software: 'idle' | 'loading' | 'active' | 'error'.
  let fallbackState = $state('idle');
  let fallbackTitle = $state('');
  let movi = null;
  let moviReady = false;
  const fallbackTried = new Set();

  // Listeners del elemento <movi-player>, con su función de retirada.
  let moviListeners = [];

  /** Registra un listener del fallback para poder retirarlo después. */
  function onMovi(target, event, handler) {
    target.addEventListener(event, handler);
    moviListeners.push(() => target.removeEventListener(event, handler));
  }

  function clearMoviListeners() {
    for (const off of moviListeners) off();
    moviListeners = [];
  }

  /**
   * Desmonta el decodificador por software de forma completa: retira sus
   * listeners, detiene la reproducción, suelta la fuente (incluido el File
   * local) y elimina el elemento del DOM. Evita que FFmpeg/WebCodecs siga
   * decodificando en segundo plano tras cambiar de canal o desmontar.
   */
  function releaseMovi() {
    const el = movi;
    movi = null;
    clearMoviListeners();

    if (!el) return;

    try {
      el.pause();
    } catch {
      // El elemento pudo fallar antes de inicializarse.
    }

    try {
      el.removeAttribute('src');
      el.load?.();
    } catch {
      // Un elemento ya destruido no necesita más limpieza.
    }

    el.remove();
  }

  // MIME que Video.js/VHS reconocen sin ambigüedad. El resto se omite para
  // que el tech lo detecte por sí mismo en vez de forzar un tipo erróneo.
  const MIME_BY_EXTENSION = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    ogg: 'video/ogg'
  };

  const HLS_PATTERN = /\.m3u8?(?:$|[?#])/i;

  /** Deduce el MIME por extensión; `undefined` deja que el tech decida. */
  function mimeFromUrl(url) {
    const match = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url ?? '');
    if (!match) return undefined;
    return MIME_BY_EXTENSION[match[1].toLowerCase()];
  }

  /**
   * Elige la fuente que Video.js/VHS necesita para cada entrada. HLS se
   * declara explícitamente (muchos endpoints IPTV no llevan extensión), los
   * archivos usan su MIME real y los contenedores no nativos ni siquiera
   * llegan aquí: los resuelve movi-player.
   */
  function sourceFor(item) {
    if (!item?.url) return null;

    if (item.origin === 'local') {
      return { src: item.url, type: item.type || item.file?.type || undefined };
    }

    if (item.kind === 'hls' || HLS_PATTERN.test(item.url)) {
      return { src: item.url, type: 'application/x-mpegURL' };
    }

    if (item.kind === 'file') {
      return { src: item.url, type: mimeFromUrl(item.url) };
    }

    // Endpoints sin extensión que hablan HLS/TS.
    return { src: item.url, type: 'application/x-mpegURL' };
  }

  /** Encuentra el ítem que corresponde a la fuente activa. */
  function activeItem() {
    if (current?.url === activeUrl) return current;
    return playlist.items.find((item) => item.url === activeUrl) ?? null;
  }

  function activeTime() {
    if (movi) return Number(movi.currentTime);
    return instance?.currentTime() ?? 0;
  }

  function activeDuration() {
    if (movi) return Number(movi.duration);
    return instance?.duration() ?? NaN;
  }

  function activeRate() {
    if (movi) return Number(movi.playbackRate) || 1;
    return instance?.playbackRate() || 1;
  }

  function activePaused() {
    if (movi) return Boolean(movi.paused);
    return instance?.paused() ?? true;
  }

  function activePlay() {
    const target = movi ?? instance;
    if (!target) return;
    const attempt = target.play();
    if (attempt?.catch) attempt.catch(() => {});
  }

  function activePause() {
    if (movi) {
      try {
        movi.pause();
      } catch {
        // El elemento pudo haber sido retirado al fallar la carga.
      }
      return;
    }
    instance?.pause();
  }

  function activeSeekTo(seconds) {
    if (movi) {
      try {
        movi.currentTime = seconds;
      } catch {
        // Los archivos dañados pueden rechazar el seek.
      }
      return;
    }
    try {
      instance?.currentTime(seconds);
    } catch {
      // La fuente puede no permitir seek (en vivo): se ignora.
    }
  }

  function activeSeekBy(delta) {
    const duration = activeDuration();
    const target = activeTime() + delta;
    activeSeekTo(
      Number.isFinite(duration)
        ? Math.min(Math.max(target, 0), duration)
        : Math.max(target, 0)
    );
  }

  function setActiveVolume(value) {
    const volume = Math.min(1, Math.max(0, Number(value)));
    if (movi) {
      movi.volume = volume;
      return;
    }
    instance?.volume(volume);
  }

  function setActiveMuted(value) {
    if (movi) {
      movi.muted = Boolean(value);
      return;
    }
    instance?.muted(Boolean(value));
  }

  function savePositionNow() {
    if (!activeUrl || switching || fallbackState === 'error') return;
    const seconds = activeTime();
    if (Number.isFinite(seconds)) playlist.savePosition(activeUrl, seconds);
  }

  function playToggle() {
    if (activePaused()) activePlay();
    else activePause();
  }

  function seekBy(seconds) {
    activeSeekBy(seconds);
  }

  function updatePiPButton() {
    pipButton?.el()?.classList.toggle('vjs-hidden', !player.canPiP);
  }

  /** Convierte un .srt a .vtt (sin dependencias externas). */
  function srtToVtt(srt) {
    const text = String(srt ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const blocks = text.split(/\n\s*\n/);
    const cues = [];
    for (const block of blocks) {
      const lines = block.trim().split('\n');
      if (!lines.length) continue;
      let idx = 0;
      if (/^\d+$/.test(lines[0].trim())) idx = 1;
      if (idx >= lines.length) continue;
      const timeLine = lines[idx];
      const match = timeLine.match(
        /(\d{1,2}:\d{2}:\d{2}[,\.]\d{3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,\.]\d{3})/
      );
      if (!match) continue;
      const start = match[1].replace(',', '.');
      const end = match[2].replace(',', '.');
      const body = lines.slice(idx + 1).join('\n');
      cues.push(`${start} --> ${end}\n${body}`);
    }
    return `WEBVTT\n\n${cues.join('\n\n')}\n`;
  }

  function refreshVideoJsTracks() {
    if (!instance) return;
    const at = instance.audioTracks?.();
    audioTracks = at ? Array.from(at).map((track) => ({
      id: track.id,
      label: track.label || track.language || 'Audio',
      language: track.language || '',
      enabled: Boolean(track.enabled)
    })) : [];

    const tt = instance.textTracks?.();
    subtitleTracks = tt
      ? Array.from(tt)
          .filter((track) => track.kind === 'subtitles' || track.kind === 'captions')
          .map((track) => ({
            id: track.id,
            label: track.label || track.language || 'Subtitles',
            language: track.language || '',
            mode: track.mode
          }))
      : [];

    updateTrackButtonVisibility();
  }

  function refreshMoviTracks() {
    if (!movi) {
      audioTracks = [];
      subtitleTracks = [];
      updateTrackButtonVisibility();
      return;
    }
    const at = movi.getAudioTracks?.() ?? [];
    audioTracks = at.map((track) => ({
      id: track.id,
      label: track.label || track.language || `Audio ${track.id}`,
      language: track.language || ''
    }));
    const st = movi.getSubtitleTracks?.() ?? [];
    subtitleTracks = st.map((track) => ({
      id: track.id,
      label: track.label || track.language || `Subtitle ${track.id}`,
      language: track.language || ''
    }));
    updateTrackButtonVisibility();
  }

  function updateTrackButtonVisibility() {
    const has = audioTracks.length > 1 || subtitleTracks.length > 0;
    trackButton?.el?.()?.classList.toggle('vjs-hidden', !has);
  }

  function applyVideoJsTracks() {
    if (!instance) return;
    const at = instance.audioTracks?.();
    if (at) {
      const list = Array.from(at);
      let matched = false;
      for (const track of list) {
        const isMatch = Boolean(
          audioLang && (track.language === audioLang || track.label === audioLang)
        );
        track.enabled = isMatch;
        if (isMatch) matched = true;
      }
      if (!matched && list.length) list[0].enabled = true;
    }

    const tt = instance.textTracks?.();
    if (tt) {
      const subs = Array.from(tt).filter(
        (track) => track.kind === 'subtitles' || track.kind === 'captions'
      );
      if (!subLang || subLang === 'off') {
        subs.forEach((track) => (track.mode = 'disabled'));
      } else {
        let matchedSub = false;
        for (const track of subs) {
          const isMatch = track.language === subLang || track.label === subLang;
          track.mode = isMatch ? 'showing' : 'disabled';
          if (isMatch) matchedSub = true;
        }
        if (!matchedSub && subs.length) subs[0].mode = 'showing';
      }
    }
  }

  function applyMoviTracks() {
    if (!movi) return;
    const at = movi.getAudioTracks?.() ?? [];
    if (at.length) {
      let target = audioLang
        ? at.find((track) => track.language === audioLang || track.label === audioLang)
        : null;
      if (!target) target = at[0];
      if (target) movi.selectAudioTrack(target.id);
    }

    const st = movi.getSubtitleTracks?.() ?? [];
    if (!subLang || subLang === 'off') {
      movi.selectSubtitleTrack(null);
    } else {
      const target = st.find(
        (track) => track.language === subLang || track.label === subLang
      );
      movi.selectSubtitleTrack(target ? target.id : null);
    }
  }

  function selectAudioTrack(track) {
    const value = track.language || track.label || String(track.id);
    audioLang = value;
    write('audioLang', value);
    if (movi) {
      movi.selectAudioTrack(track.id);
    } else if (instance) {
      const at = instance.audioTracks?.();
      if (at) {
        for (const item of Array.from(at)) {
          item.enabled = item.id === track.id;
        }
      }
    }
    refreshTracks();
  }

  function selectSubtitleTrack(track) {
    if (track === null) {
      subLang = 'off';
      write('subLang', 'off');
      if (movi) movi.selectSubtitleTrack(null);
      else if (instance) {
        const tt = instance.textTracks?.();
        if (tt) {
          for (const item of Array.from(tt).filter(
            (t) => t.kind === 'subtitles' || t.kind === 'captions'
          )) {
            item.mode = 'disabled';
          }
        }
      }
    } else {
      const value = track.language || track.label || String(track.id);
      subLang = value;
      write('subLang', value);
      if (movi) movi.selectSubtitleTrack(track.id);
      else if (instance) {
        const tt = instance.textTracks?.();
        if (tt) {
          for (const item of Array.from(tt).filter(
            (t) => t.kind === 'subtitles' || t.kind === 'captions'
          )) {
            item.mode = item.id === track.id ? 'showing' : 'disabled';
          }
        }
      }
    }
    refreshTracks();
  }

  function refreshTracks() {
    if (movi) refreshMoviTracks();
    else refreshVideoJsTracks();
  }

  async function handleLocalSubtitle(event) {
    const file = event.currentTarget?.files?.[0];
    if (!file) return;
    if (event.currentTarget) event.currentTarget.value = '';

    let text = '';
    try {
      text = await file.text();
    } catch {
      pushToast(t('errors.playback', { title: file.name }), 'error');
      return;
    }

    const isSrt = file.name.toLowerCase().endsWith('.srt');
    const vtt = isSrt
      ? srtToVtt(text)
      : text.trim().startsWith('WEBVTT')
        ? text
        : `WEBVTT\n\n${text}`;

    const blob = new Blob([vtt], { type: 'text/vtt' });
    const url = URL.createObjectURL(blob);
    const label = file.name;

    if (movi) {
      try {
        movi.addSubtitleTrack({ url, lang: 'local', label, format: 'vtt' });
        await movi.selectSubtitleLang('local');
      } catch {
        // Fallback to embedded injection is not available; ignore.
      }
    } else if (instance) {
      try {
        instance.addRemoteTextTrack(
          { kind: 'subtitles', src: url, label, language: 'local', mode: 'showing' },
          false
        );
        const tt = instance.textTracks?.();
        if (tt) {
          for (const item of Array.from(tt).filter(
            (tr) => tr.kind === 'subtitles' || tr.kind === 'captions'
          )) {
            if (item.language !== 'local' && item.label !== label) item.mode = 'disabled';
          }
        }
      } catch {
        // Ignore injection errors.
      }
    }

    subLang = 'local';
    write('subLang', 'local');
    refreshTracks();
    trackMenuOpen = true;
  }

  function detectPiP() {
    if (movi) {
      player.canPiP = typeof movi.requestPictureInPicture === 'function';
      updatePiPButton();
      return;
    }

    const video = instance?.el()?.querySelector('video');
    player.canPiP = Boolean(
      typeof document !== 'undefined' &&
        document.pictureInPictureEnabled &&
        video &&
        !video.disablePictureInPicture &&
        typeof video.requestPictureInPicture === 'function'
    );
    updatePiPButton();
  }

  async function togglePiP() {
    if (movi) {
      const pipWindow = window.documentPictureInPicture?.window ?? null;

      if (pipWindow) {
        pipWindow.close();
        return;
      }

      if (typeof movi.requestPictureInPicture !== 'function') {
        pushToast(t('player.pipUnsupported'), 'warn');
        return;
      }

      try {
        await movi.requestPictureInPicture();
      } catch {
        pushToast(t('player.pipFailed'), 'error');
      }
      return;
    }

    const video = instance?.el()?.querySelector('video');
    if (!video || !player.canPiP) {
      pushToast(t('player.pipUnsupported'), 'warn');
      return;
    }

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      pushToast(t('player.pipFailed'), 'error');
    }
  }

  /** Retira el reproductor por software y devuelve el escenario a Video.js. */
  function resetFallback() {
    releaseMovi();

    fallbackState = 'idle';
    fallbackTitle = '';
    holder?.classList.remove('has-fallback');

    if (instance) detectPiP();
  }

  /** Muestra el error localizado cuando ni siquiera FFmpeg/WebCodecs puede. */
  function failFallback(_error, item = activeItem()) {
    if (fallbackState === 'error') return;

    fallbackState = 'error';
    fallbackTitle = item?.title ?? fallbackTitle ?? activeUrl ?? '';
    switching = false;
    player.isPlaying = false;
    player.canPiP = false;
    updatePiPButton();
    setMediaSessionState('none');
    updateMediaSession(null);
    releaseMovi();

    pushToast(t('player.softwareFailed', { title: fallbackTitle }), 'error');
  }

  /**
   * Carga el fallback por software de forma diferida. No se descarga nada de
   * FFmpeg/WebCodecs hasta que el formato nativo falla o es claramente no
   * soportado (MKV/AVI/MOV locales o remotos).
   */
  async function startFallback(item) {
    if (!item || !holder || disposed) return;

    fallbackTitle = item.title || item.url;
    fallbackState = 'loading';
    switching = true;
    player.isPlaying = false;
    holder.classList.add('has-fallback');

    // Detiene el intento nativo antes de colocar el canvas del decodificador.
    activePause();
    updateMediaSession(item);
    setMediaSessionState('paused');

    try {
      if (!moviReady) {
        // El chunk incluye FFmpeg.wasm + WebCodecs y solo se pide aquí.
        await import('movi-player/element/slim');
        moviReady = true;
      }

      if (disposed || !holder || activeUrl !== item.url) return;

      const el = document.createElement('movi-player');
      el.className = 'fallback-player';
      el.setAttribute('controls', '');
      el.setAttribute('playsinline', '');
      el.setAttribute('preload', 'auto');
      el.setAttribute('engine', 'wasm');
      el.setAttribute('theme', 'dark');
      el.setAttribute('themecolor', '#6366f1 #0f0f11');
      el.setAttribute('hdr', '');
      el.setAttribute('noerrorscreen', '');
      el.setAttribute('nohotkeys', '');
      el.setAttribute('title', item.title || '');
      el.setAttribute('wasmurl', moviWasmUrl);

      const saved = pendingResume?.seconds;
      pendingResume = null;
      if (saved > 1) el.setAttribute('startat', String(Math.round(saved)));

      el.volume = player.volume;
      el.muted = player.muted;

      const markReady = () => {
        if (movi !== el) return;

        el.removeEventListener('loadedmetadata', markReady);
        el.removeEventListener('canplay', markReady);

        fallbackState = 'active';
        switching = false;
        lastErrorUrl = null;
        detectPiP();
        refreshMoviTracks();
        applyMoviTracks();
        player.isPlaying = !el.paused;
        updateMediaSession(item);
        updatePositionState();
        setMediaSessionState(el.paused ? 'paused' : 'playing');
      };

      onMovi(el, 'loadedmetadata', markReady);
      onMovi(el, 'canplay', markReady);
      onMovi(el, 'play', () => {
        if (movi !== el) return;
        player.isPlaying = true;
        updateMediaSession(item);
        updatePositionState();
        setMediaSessionState('playing');
      });
      onMovi(el, 'pause', () => {
        if (movi !== el) return;
        player.isPlaying = false;
        savePositionNow();
        setMediaSessionState('paused');
      });
      onMovi(el, 'ended', () => {
        if (movi !== el) return;
        player.isPlaying = false;
        savePositionNow();
        setMediaSessionState('none');
      });
      onMovi(el, 'seeked', () => {
        if (movi !== el) return;
        savePositionNow();
        updatePositionState();
      });
      onMovi(el, 'timeupdate', () => {
        if (movi !== el || switching) return;

        updatePositionState();

        const now = Date.now();
        if (now - lastPositionSave < 5000) return;
        lastPositionSave = now;
        savePositionNow();
      });
      onMovi(el, 'volumechange', () => {
        if (movi !== el) return;
        player.syncFromPlayer(el.volume, el.muted);
      });
      onMovi(el, 'error', () => {
        if (movi === el) failFallback(null, item);
      });

      holder.appendChild(el);
      movi = el;

      // Los archivos locales se pasan como File; los remotos, como URL.
      el.src = item.file ?? item.url;

      const attempt = el.play();
      if (attempt?.catch) attempt.catch(() => {});
    } catch (error) {
      if (disposed || activeUrl !== item.url) return;
      failFallback(error, item);
    }
  }

  /** Reintenta el mismo canal desde cero (útil tras un error de decodificación). */
  function retryPlayback() {
    const item = activeItem();
    if (!item) return;

    fallbackTried.delete(item.url);
    activeUrl = null;
    load(item);
  }

  /** Carga el canal en Video.js, o en el fallback si no es nativo. */
  function load(item) {
    if (!instance) return;

    if (!item) {
      savePositionNow();
      resetFallback();
      activeUrl = null;
      pendingResume = null;
      switching = false;
      instance.pause();
      updateMediaSession(null);
      setMediaSessionState('none');
      return;
    }

    if (activeUrl === item.url) return;

    // Guarda el segundo exacto del canal anterior antes de cambiarlo.
    savePositionNow();

    resetFallback();

    activeUrl = item.url;
    switching = true;
    lastPositionSave = 0;
    lastErrorUrl = null;
    pendingResume = {
      url: item.url,
      seconds: playlist.positionFor(item.url)
    };

    // MKV/AVI/MOV no necesitan gastar un intento nativo.
    if (shouldUseSoftwareDecoder(item)) {
      fallbackTried.add(item.url);
      startFallback(item);
      return;
    }

    const source = sourceFor(item);
    if (!source) return;
    instance.src(source);

    // La selección del canal es un gesto del usuario, así que el autoplay
    // debería permitirse. Si el navegador lo bloquea, se ignora el rechazo.
    const attempt = instance.play();
    if (attempt?.catch) attempt.catch(() => {});
  }

  function setMediaSessionState(state) {
    if (typeof navigator === 'undefined' || !navigator.mediaSession) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // Algunos navegadores permiten mediaSession pero no playbackState.
    }
  }

  /** Actualiza título, grupo y carátula en el centro multimedia del SO. */
  function updateMediaSession(item = activeItem()) {
    if (typeof navigator === 'undefined' || !navigator.mediaSession) return;

    if (!item) {
      navigator.mediaSession.metadata = null;
      return;
    }
    if (typeof MediaMetadata === 'undefined') return;

    const artwork = item.logo
      ? [{ src: item.logo, sizes: '512x512' }]
      : [{ src: LUMEN_ARTWORK, sizes: '512x512', type: 'image/svg+xml' }];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: item.title || t('app.tagline'),
        artist: item.group || t('app.tagline'),
        album: t('player.mediaSessionAlbum'),
        artwork
      });
    } catch {
      // Una carátula inválida no debe interrumpir la reproducción.
    }
  }

  /** Mantiene sincronizada la barra de progreso del sistema operativo. */
  function updatePositionState() {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaSession?.setPositionState ||
      (!instance && !movi) ||
      fallbackState === 'error'
    ) {
      return;
    }

    const duration = activeDuration();
    const position = activeTime();
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) {
      return;
    }

    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: activeRate(),
        position: Math.min(Math.max(position, 0), duration)
      });
    } catch {
      // Las fuentes en vivo pueden rechazar el estado de posición.
    }
  }

  function stepTrack(delta) {
    const items = playlist.filteredItems;
    if (!items.length) return;

    const index = items.findIndex((item) => item.id === playlist.currentItem?.id);
    const next =
      index === -1
        ? items[delta > 0 ? 0 : items.length - 1]
        : items[(index + delta + items.length) % items.length];

    if (next) playlist.select(next.id);
  }

  function setupMediaSession() {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const session = navigator.mediaSession;
    const set = (action, handler) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // La acción no está soportada por este navegador.
      }
    };

    set('play', activePlay);
    set('pause', activePause);
    set('stop', () => {
      activePause();
      activeSeekTo(0);
    });
    set('seekbackward', () => seekBy(-10));
    set('seekforward', () => seekBy(10));
    set('previoustrack', () => stepTrack(-1));
    set('nexttrack', () => stepTrack(1));

    setMediaSessionState(activePaused() ? 'none' : 'playing');
  }

  function teardownMediaSession() {
    if (typeof navigator === 'undefined' || !navigator.mediaSession) return;

    for (const action of MEDIA_ACTIONS) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {
        // Ignora acciones no soportadas.
      }
    }

    navigator.mediaSession.metadata = null;
    setMediaSessionState('none');
  }

  /** Genera el QR de la URL actual y abre el modal para compartirla. */
  async function openQr() {
    const item = current;
    if (!item?.url) return;

    qrOpen = true;
    qrDataUrl = '';

    try {
      // Se importa bajo demanda: el chunk de qrcode no viaja en el inicial.
      const { default: QRCode } = await import('qrcode');
      qrDataUrl = await QRCode.toDataURL(item.url, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#08080b', light: '#ffffff' }
      });
    } catch {
      qrOpen = false;
      pushToast(t('errors.qr'), 'error');
    }
  }

  /** Normaliza fechas XMLTV: `20261210120000 +0000`. */
  function parseXmltvDate(value) {
    if (!value) return NaN;
    const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?\s*([+-]\d{4})?$/.exec(
      value.trim()
    );
    if (!match) return NaN;

    const [, year, month, day, hour, minute, second, zone] = match;
    let iso = `${year}-${month}-${day}T${hour}:${minute}:${second ?? '00'}`;
    if (zone) iso += `${zone.slice(0, 3)}:${zone.slice(3)}`;

    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
    // Sin zona reconocible se interpreta como UTC para no perder el programa.
    return Date.UTC(+year, +month - 1, +day, +hour, +minute, +(second ?? 0));
  }

  /**
   * Parseo básico de XMLTV con DOMParser. Solo conserva identidades de canal
   * y programas, y limita el número de nodos para que una guía enorme no
   * bloquee el hilo principal.
   */
  function parseEpgXml(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('xml');

    const displayNames = new Map();
    const channelNodes = doc.querySelectorAll('channel');
    const channelLimit = Math.min(channelNodes.length, EPG_MAX_CHANNELS);
    for (let index = 0; index < channelLimit; index += 1) {
      const node = channelNodes[index];
      const id = (node.getAttribute('id') ?? '').trim();
      if (!id) continue;
      const names = [...node.querySelectorAll('display-name')]
        .map((name) => (name.textContent ?? '').trim().toLowerCase())
        .filter(Boolean);
      if (names.length) displayNames.set(id, names);
    }

    const programmes = new Map();
    const nodes = doc.querySelectorAll('programme');
    const limit = Math.min(nodes.length, EPG_MAX_PROGRAMMES);
    for (let index = 0; index < limit; index += 1) {
      const node = nodes[index];
      const channel = (node.getAttribute('channel') ?? '').trim();
      if (!channel) continue;

      const start = parseXmltvDate(node.getAttribute('start'));
      if (!Number.isFinite(start)) continue;
      const stop = parseXmltvDate(node.getAttribute('stop'));
      const title = (node.querySelector('title')?.textContent ?? '').trim();
      if (!title) continue;

      const entry = {
        start,
        stop: Number.isFinite(stop) && stop > start ? stop : start + 30 * 60 * 1000,
        title
      };
      const bucket = programmes.get(channel);
      if (bucket) bucket.push(entry);
      else programmes.set(channel, [entry]);
    }

    for (const list of programmes.values()) list.sort((a, b) => a.start - b.start);
    return { displayNames, programmes };
  }

  /** Resuelve `url-tvg` relativo contra la URL de origen de la lista. */
  function resolveEpgUrl(url) {
    if (!url) return null;
    const base = playlist.activeList?.sourceUrl;
    try {
      if (/^https?:\/\//i.test(url)) return url;
      if (base && /^https?:\/\//i.test(base)) return new URL(url, base).href;
    } catch {
      // Una URL inválida simplemente no produce EPG.
    }
    return url;
  }

  /** Empareja el canal de la lista con un `<channel>` de la guía. */
  function findEpgChannel(data, item) {
    if (!data || !item) return null;

    const tvgId = (item.tvgId ?? '').trim();
    if (tvgId && data.programmes.has(tvgId)) return tvgId;

    const title = (item.title ?? '').trim().toLowerCase();
    if (!title) return null;

    for (const [id, names] of data.displayNames) {
      if (names.includes(title)) return id;
    }
    for (const [id, names] of data.displayNames) {
      if (names.some((name) => name && (name.includes(title) || title.includes(name)))) {
        return id;
      }
    }
    return null;
  }

  /** Descarga y parsea la guía una sola vez por URL. */
  async function loadEpg(rawUrl) {
    const url = resolveEpgUrl(rawUrl);
    if (!url) return;

    const cached = epgCache.get(url);
    if (cached) {
      epgData = cached;
      epgLoadedUrl = url;
      return;
    }
    if (epgPending.has(url)) return;

    const task = (async () => {
      const response = await fetch(url, {
        mode: 'cors',
        redirect: 'follow',
        // Una guía que no responde no debe quedar pendiente para siempre.
        signal: AbortSignal.timeout(15_000)
      });
      if (!response.ok) throw new Error('http');
      const data = parseEpgXml(await response.text());
      epgCache.set(url, data);
      return data;
    })();
    epgPending.set(url, task);

    try {
      const data = await task;
      if (disposed) return;
      if (resolveEpgUrl(playlist.activeList?.epgUrl ?? null) !== url) return;
      epgData = data;
      epgLoadedUrl = url;
      epgClock = Date.now();
    } catch {
      // Sin guía disponible: la barra simplemente no muestra programación.
      if (!disposed && resolveEpgUrl(playlist.activeList?.epgUrl ?? null) === url) {
        epgData = null;
        epgLoadedUrl = url;
      }
    } finally {
      epgPending.delete(url);
    }
  }

  onMount(() => {
    let alive = true;

    (async () => {
      let videojs;

      try {
        const modules = await Promise.all([
          import('video.js'),
          import('video.js/dist/video-js.css')
        ]);
        videojs = modules[0].default;
      } catch {
        if (alive) pushToast(t('errors.playerInit'), 'error');
        return;
      }

      if (!alive || disposed || !holder) return;

      const el = document.createElement('video-js');
      el.id = 'lumen-video';
      el.classList.add('vjs-big-play-centered');
      holder.appendChild(el);

      instance = videojs(el, PLAYER_OPTIONS);

      // Botón propio de PiP: oculta el nativo para traducir la etiqueta.
      pipButton = instance.controlBar.addChild(
        'button',
        {
          controlText: t('player.pictureInPicture'),
          clickHandler: () => togglePiP()
        },
        instance.controlBar.children().length - 1
      );
      pipButton.addClass('vjs-pip-button');

      trackButton = instance.controlBar.addChild(
        'button',
        {
          controlText: t('player.tracks'),
          clickHandler: () => (trackMenuOpen = !trackMenuOpen)
        },
        instance.controlBar.children().length - 1
      );
      trackButton.addClass('vjs-track-button');

      // Recupera el volumen y el silencio guardados.
      instance.volume(player.volume);
      instance.muted(player.muted);

      setupMediaSession();

      instance.ready(() => {
        detectPiP();
        player.syncFromPlayer(instance.volume(), instance.muted());
        player.isPlaying = !instance.paused();
        refreshVideoJsTracks();
        applyVideoJsTracks();
      });

      // Refresca la lista de pistas cuando Video.js las detecta.
      try {
        instance.audioTracks?.()?.addEventListener?.('change', () => {
          refreshVideoJsTracks();
          applyVideoJsTracks();
        });
        instance.textTracks?.()?.addEventListener?.('change', () => {
          refreshVideoJsTracks();
          applyVideoJsTracks();
        });
      } catch {
        // Algunos techs no exponen listas reactivas; se refresca en loadedmetadata.
      }

      instance.on('loadstart', () => {
        if (fallbackState !== 'idle') return;
        switching = true;
      });

      instance.on('loadedmetadata', () => {
        if (fallbackState !== 'idle') return;

        switching = false;

        detectPiP();
        player.syncFromPlayer(instance.volume(), instance.muted());
        player.isPlaying = !instance.paused();

        refreshVideoJsTracks();
        applyVideoJsTracks();

        updateMediaSession();
        updatePositionState();
        setMediaSessionState(instance.paused() ? 'paused' : 'playing');

        if (!activeUrl || pendingResume?.url !== activeUrl) return;

        const saved = pendingResume.seconds;
        pendingResume = null;
        if (!saved || saved < 1) return;

        const duration = instance.duration();
        if (!Number.isFinite(duration) || saved < duration - 2) {
          try {
            instance.currentTime(saved);
          } catch {
            // La fuente puede no permitir seek (en vivo): se ignora.
          }
        }
      });

      instance.on('play', () => {
        if (fallbackState !== 'idle') return;
        player.isPlaying = true;
        updateMediaSession();
        updatePositionState();
        setMediaSessionState('playing');
      });

      instance.on('pause', () => {
        if (fallbackState !== 'idle') return;
        player.isPlaying = false;
        savePositionNow();
        setMediaSessionState('paused');
      });

      instance.on('ended', () => {
        if (fallbackState !== 'idle') return;
        player.isPlaying = false;
        savePositionNow();
        setMediaSessionState('none');
      });

      instance.on('seeked', () => {
        if (fallbackState !== 'idle') return;
        savePositionNow();
        updatePositionState();
      });

      instance.on('timeupdate', () => {
        if (fallbackState !== 'idle' || switching || !activeUrl) return;

        updatePositionState();

        const now = Date.now();
        if (now - lastPositionSave < 5000) return;
        lastPositionSave = now;
        savePositionNow();
      });

      instance.on('volumechange', () => {
        if (fallbackState !== 'idle') return;
        player.syncFromPlayer(instance.volume(), instance.muted());
      });

      instance.on('error', () => {
        if (fallbackState !== 'idle' || !activeUrl || lastErrorUrl === activeUrl) return;

        const item = activeItem();
        if (!item) return;

        const code = instance.error()?.code;
        if ((code === 3 || code === 4 || code == null) && !fallbackTried.has(item.url)) {
          lastErrorUrl = activeUrl;
          fallbackTried.add(item.url);
          startFallback(item);
          return;
        }

        lastErrorUrl = activeUrl;
        pushToast(t('errors.playback', { title: item.title ?? activeUrl }), 'error');
      });

      // Conecta los atajos globales de App.svelte con el motor activo.
      player.register({
        playToggle,
        seekBy,
        setVolume: setActiveVolume,
        setMuted: setActiveMuted,
        fullscreen: () => {
          if (movi) {
            const attempt = movi.requestFullscreen?.();
            if (attempt?.catch) attempt.catch(() => {});
            return;
          }
          const attempt = instance?.requestFullscreen?.();
          if (attempt?.catch) attempt.catch(() => {});
        },
        pip: togglePiP
      });

      // Si la lista ya estaba restaurada, carga su canal actual.
      load(current);
    })();

    return () => {
      alive = false;
      disposed = true;
      player.unregister();

      // Guarda el segundo exacto y suelta los dos motores antes de destruir
      // el DOM: evita decodificación en segundo plano tras el desmontaje.
      savePositionNow();
      resetFallback();
      teardownMediaSession();

      // dispose() retira los listeners internos de Video.js y su <video-js>.
      if (instance) {
        try {
          instance.dispose();
        } catch {
          // Un reproductor ya destruido no debe romper el desmontaje.
        }
        instance = null;
      }

      pipButton = null;
      trackButton = null;
      activeUrl = null;
      pendingResume = null;
      lastErrorUrl = null;
      fallbackTried.clear();
    };
  });

  // Descarga la guía de la lista activa una sola vez (con caché por URL).
  $effect(() => {
    const url = epgUrl;
    if (!url) {
      epgData = null;
      epgLoadedUrl = null;
      return;
    }
    if (epgLoadedUrl === resolveEpgUrl(url)) return;
    epgData = null;
    void loadEpg(url);
  });

  // Calcula «Ahora» y «Después» al cambiar de canal o al avanzar el reloj.
  $effect(() => {
    const data = epgData;
    const item = current;
    const now = epgClock;

    if (!data || !item) {
      epgNow = null;
      epgNext = null;
      return;
    }

    const channelId = findEpgChannel(data, item);
    const list = channelId ? (data.programmes.get(channelId) ?? []) : [];
    if (!list.length) {
      epgNow = null;
      epgNext = null;
      return;
    }

    const nowProgramme = list.find((entry) => entry.start <= now && entry.stop > now) ?? null;
    const nextProgramme = list.find((entry) => entry.start > now) ?? null;
    epgNow = nowProgramme?.title ?? null;
    epgNext = nextProgramme?.title ?? null;
  });

  // Refresca «Ahora» mientras la app permanece abierta.
  onMount(() => {
    const timer = setInterval(() => {
      epgClock = Date.now();
    }, 60_000);
    return () => clearInterval(timer);
  });

  // Cambiar de canal (o recargar la lista) actualiza la fuente del reproductor.
  $effect(() => {
    const item = current;
    if (!instance) return;
    load(item);
  });

  // Mantiene traducida la etiqueta del botón de PiP al cambiar de idioma.
  $effect(() => {
    if (!i18n.locale) return;
    pipButton?.controlText(t('player.pictureInPicture'));
    trackButton?.controlText(t('player.tracks'));
  });

  // Cierra el menú de pistas al cambiar de canal.
  $effect(() => {
    current;
    trackMenuOpen = false;
    qrOpen = false;
  });

  /**
   * Las URLs de Xtream llevan usuario y contraseña, en la query o en el path.
   * El QR necesita la URL completa para funcionar, pero el texto visible de la
   * ventana no tiene por qué exhibirlas.
   */
  function maskCredentials(value) {
    if (!value) return '';

    return value
      .replace(/([?&](?:username|user|password|pass)=)[^&]*/gi, '$1••••')
      .replace(/\/(live|movie|series)\/[^/]+\/[^/]+\//i, '/$1/••••/••••/');
  }

  const qrDisplayUrl = $derived(maskCredentials(current?.url ?? ''));

  // Diálogo nativo: capa superior, foco atrapado, fondo inerte y Esc.
  $effect(() => {
    const el = qrDialog;
    if (!el) return;
    if (qrOpen && !el.open) el.showModal();
    else if (!qrOpen && el.open) el.close();
  });

  // Light-dismiss donde el navegador no soporta `closedby` (Safari).
  $effect(() => {
    const el = qrDialog;
    if (!el) return;
    return dismissOnOutsideClick(el);
  });
</script>

<section class="stage" class:stage--empty={!current} aria-label={t('player.nowPlaying')}>
  <div class="stage__bar">
    {#if current}
      <!-- Solo un stream en directo merece el punto: un MP4 local no emite. -->
      {#if current.kind === 'hls' || current.kind === 'stream'}
        <span class="stage__live" aria-hidden="true"></span>
      {/if}
      <span class="stage__title" title={current.title}>{current.title}</span>
      {#if epgNow || epgNext}
        <span class="stage__epg">
          {#if epgNow}
            <span class="stage__epg-item" title={epgNow}>
              <span class="stage__epg-label">{t('epg.now')}</span>
              {epgNow}
            </span>
          {/if}
          {#if epgNow && epgNext}
            <span class="stage__epg-dot" aria-hidden="true">·</span>
          {/if}
          {#if epgNext}
            <span class="stage__epg-item" title={epgNext}>
              <span class="stage__epg-label">{t('epg.next')}</span>
              {epgNext}
            </span>
          {/if}
        </span>
      {/if}
      <div class="stage__badges">
        {#if current.url}
          <button
            class="stage__qr"
            type="button"
            aria-label={t('player.qr')}
            title={t('player.qr')}
            onclick={openQr}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <path
                d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 19.5h1.5V21H14zM19.5 14H21v1.5h-1.5z"
                fill="currentColor"
              />
            </svg>
          </button>
        {/if}
        {#if current.group}
          <span class="stage__group">{current.group}</span>
        {/if}
        {#if fallbackState === 'loading' || fallbackState === 'active'}
          <span class="stage__mode">{t('player.softwareMode')}</span>
        {/if}
      </div>
    {:else}
      <span class="stage__title">{t('app.tagline')}</span>
    {/if}
  </div>

  <div class="stage__viewport">
    <div class="stage__screen">
      <div class="video-holder" bind:this={holder}></div>

      {#if current}
        <input
          bind:this={localSubtitleInput}
          class="sr-only"
          type="file"
          accept=".vtt,.srt"
          onchange={handleLocalSubtitle}
        />

        
      {/if}

      {#if trackMenuOpen}
        <div class="track-menu" role="menu">
          <div class="track-menu__section">
            <span class="track-menu__title">{t('player.audio')}</span>
            {#if audioTracks.length}
              {#each audioTracks as track (track.id)}
                <button
                  type="button"
                  class="track-menu__item"
                  class:track-menu__item--active={audioLang ? (track.language === audioLang || track.label === audioLang) : false}
                  onclick={() => selectAudioTrack(track)}
                >
                  {track.label}
                </button>
              {/each}
            {:else}
              <span class="track-menu__empty">—</span>
            {/if}
          </div>

          <div class="track-menu__section">
            <span class="track-menu__title">{t('player.subtitles')}</span>
            <button
              type="button"
              class="track-menu__item"
              class:track-menu__item--active={subLang === 'off' || !subLang}
              onclick={() => selectSubtitleTrack(null)}
            >
              {t('player.subtitlesOff')}
            </button>
            {#each subtitleTracks as track (track.id)}
              <button
                type="button"
                class="track-menu__item"
                class:track-menu__item--active={subLang ? (track.language === subLang || track.label === subLang) : false}
                onclick={() => selectSubtitleTrack(track)}
              >
                {track.label}
              </button>
            {/each}
            <button
              type="button"
              class="track-menu__item track-menu__item--upload"
              onclick={() => localSubtitleInput?.click()}
            >
              {t('player.addSubtitle')}
            </button>
          </div>

          <button
            type="button"
            class="track-menu__close"
            onclick={() => (trackMenuOpen = false)}
          >
            {t('actions.close')}
          </button>
        </div>
      {/if}
      {#if !current}
        <div class="stage__empty">
          <div class="stage__empty-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect
                x="3.2"
                y="7.6"
                width="17.6"
                height="11.4"
                rx="2.4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
              />
              <path
                d="M8.6 4.4 12 7.4l3.4-3"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path d="M10.4 11.2v4l3.4-2z" fill="currentColor" />
            </svg>
          </div>
          <p class="stage__empty-title">{t('player.empty')}</p>
          <p class="stage__empty-hint">{t('player.emptyHint')}</p>
        </div>
      {/if}

      {#if fallbackState === 'loading'}
        <div class="stage__software stage__software--loading" role="status" aria-live="polite">
          <span class="stage__spinner" aria-hidden="true"></span>
          <p class="stage__software-text">
            {t('player.softwareLoading', { title: fallbackTitle })}
          </p>
        </div>
      {:else if fallbackState === 'error'}
        <div class="stage__software stage__software--error" role="alert">
          <svg class="stage__software-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 4.5l8 14H4l8-14z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
            <path
              d="M12 9.4v4.2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
            <circle cx="12" cy="16.4" r="0.9" fill="currentColor" />
          </svg>
          <p class="stage__software-title">{t('player.softwareFailedTitle')}</p>
          <p class="stage__software-text">
            {t('player.softwareFailed', { title: fallbackTitle })}
          </p>
          <button class="btn btn--ghost" type="button" onclick={retryPlayback}>
            {t('player.retry')}
          </button>
        </div>
      {/if}
    </div>
  </div>
</section>

<dialog
  class="modal__card qr-card"
  bind:this={qrDialog}
  closedby="any"
  aria-labelledby="qr-title"
  aria-describedby="qr-hint"
  onclose={() => (qrOpen = false)}
>
  <header class="modal__head">
    <h2 id="qr-title">{t('player.qrTitle')}</h2>
    <button
      class="icon-btn"
      type="button"
      aria-label={t('actions.close')}
      onclick={() => (qrOpen = false)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6L6 18"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </header>
  <p class="modal__body" id="qr-hint">{t('player.qrHint')}</p>
  <div class="qr-card__frame">
    {#if qrDataUrl}
      <img class="qr-card__image" src={qrDataUrl} alt={t('player.qrTitle')} />
    {:else}
      <span class="stage__spinner" aria-hidden="true"></span>
    {/if}
  </div>
  {#if current?.url}
    <code class="qr-card__url">{qrDisplayUrl}</code>
  {/if}
</dialog>
