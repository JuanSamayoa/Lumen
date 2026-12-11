<script>
  import { onMount } from 'svelte';
  import Toolbar from './lib/components/Toolbar.svelte';
  import Player from './lib/components/Player.svelte';
  import PlaylistPanel from './lib/components/PlaylistPanel.svelte';
  import LanguageSwitcher from './lib/components/LanguageSwitcher.svelte';
  import Toasts from './lib/components/Toasts.svelte';
  import ShortcutsHelp from './lib/components/ShortcutsHelp.svelte';
  import { playlist } from './lib/stores/playlist.svelte.js';
  import { player } from './lib/stores/player.svelte.js';
  import { i18n, t } from './lib/stores/i18n.svelte.js';
  import { pushToast } from './lib/stores/toasts.svelte.js';
  import { read, write } from './lib/utils/storage.js';
  import {
    isTypingTarget,
    resolveShortcut,
    shouldDeferToFocusedControl
  } from './lib/utils/keyboard.js';

  const THEMES = ['dark', 'light'];

  // Cada acento guarda el par base/fuerte para el tema oscuro y el claro:
  // en claro los tonos se oscurecen para mantener el contraste WCAG.
  const ACCENTS = [
    { id: 'indigo', dot: '#6366f1', dark: ['#6366f1', '#8b8ff8'], light: ['#5b5ee8', '#4f46e5'] },
    { id: 'emerald', dot: '#10b981', dark: ['#10b981', '#34d399'], light: ['#059669', '#047857'] },
    { id: 'rose', dot: '#f43f5e', dark: ['#f43f5e', '#fb7185'], light: ['#e11d48', '#be123c'] },
    { id: 'amber', dot: '#f59e0b', dark: ['#f59e0b', '#fbbf24'], light: ['#d97706', '#b45309'] },
    { id: 'sky', dot: '#0ea5e9', dark: ['#0ea5e9', '#38bdf8'], light: ['#0284c7', '#0369a1'] }
  ];
  const ACCENT_IDS = ACCENTS.map((entry) => entry.id);

  const LIST_FILE_PATTERN = /\.m3u8?$/i;
  const VIDEO_FILE_PATTERN = /\.(mp4|m4v|webm|ogv|ogg|mkv|mov|avi|flv|3gp)$/i;

  /** `read('theme')` resuelve a la clave `lumen.theme` de localStorage. */
  function savedTheme() {
    const saved = read('theme', null);
    return THEMES.includes(saved) ? saved : 'dark';
  }

  /** `read('accent')` resuelve a la clave `lumen.accent`. */
  function savedAccent() {
    const saved = read('accent', null);
    return ACCENT_IDS.includes(saved) ? saved : 'indigo';
  }

  /** Convierte #rgb/#rrggbb a rgba() para las variantes suaves del acento. */
  function hexToRgba(hex, alpha) {
    const raw = hex.replace('#', '');
    const full = raw.length === 3 ? [...raw].map((char) => char + char).join('') : raw;
    const value = parseInt(full, 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
  }

  let sidebarOpen = $state(false);
  let helpOpen = $state(false);
  let sourceOpen = $state(false);
  let moreMenu = $state(null);
  let theme = $state(savedTheme());
  let accent = $state(savedAccent());
  let dragging = $state(false);
  let installPrompt = $state(null);
  let backupInput = $state(null);

  const isLight = $derived(theme === 'light');

  function toggleTheme() {
    theme = isLight ? 'dark' : 'light';
  }

  /** Cierra el menú «⋯» cuando la acción cambia de contexto o descarga algo. */
  function closeMore() {
    try {
      if (moreMenu?.matches(':popover-open')) moreMenu.hidePopover();
    } catch {
      // Navegador sin Popover API: no hay nada abierto que cerrar.
    }
  }

  const shortcuts = $derived({
    ' ': () => player.playToggle(),
    k: () => player.playToggle(),
    ArrowLeft: () => player.seekBy(-10),
    ArrowRight: () => player.seekBy(10),
    ArrowUp: () => player.changeVolume(0.1),
    ArrowDown: () => player.changeVolume(-0.1),
    f: () => player.toggleFullscreen(),
    m: () => player.setMuted(!player.muted),
    p: () => {
      if (player.canPiP) player.togglePiP();
      else pushToast(t('player.pipUnsupported'), 'warn');
    },
    '?': () => {
      helpOpen = !helpOpen;
    }
  });

  function handleKeydown(event) {
    if (isTypingTarget(event.target)) return;
    if (shouldDeferToFocusedControl(event.target, event)) return;

    const action = resolveShortcut(event, shortcuts);
    if (!action) return;

    event.preventDefault();
    action();
  }

  onMount(() => {
    const onPrompt = (event) => {
      event.preventDefault();
      installPrompt = event;
    };
    const onInstalled = () => {
      installPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  });

  onMount(() => {
    playlist.restore();

    const flush = () => playlist.flush();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', handleVisibility);
      flush();
    };
  });

  // Aplica el tema al documento y lo persiste. `theme` es la única fuente de
  // verdad: el efecto no lee nada que él mismo escriba, así que no hay ciclo.
  $effect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isLight ? '#f3f4f8' : '#08080b');

    write('theme', theme);
  });

  // Aplica el acento elegido sobre las variables del :root. El efecto depende
  // de `theme` para recalcular la variante clara/oscura del mismo color.
  $effect(() => {
    const palette = ACCENTS.find((entry) => entry.id === accent) ?? ACCENTS[0];
    const [base, strong] = isLight ? palette.light : palette.dark;
    const root = document.documentElement;

    root.style.setProperty('--accent', base);
    root.style.setProperty('--accent-strong', strong);
    root.style.setProperty('--accent-soft', hexToRgba(base, isLight ? 0.12 : 0.15));
    root.style.setProperty('--accent-wash', hexToRgba(base, isLight ? 0.09 : 0.16));

    write('accent', accent);
  });

  // ------------------------------------------------------------ drag & drop

  function isFileDrag(event) {
    const types = event.dataTransfer?.types;
    return types ? Array.from(types).includes('Files') : false;
  }

  function handleDragOver(event) {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    dragging = true;
  }

  function handleDragLeave(event) {
    // Moverse entre elementos internos dispara dragleave con relatedTarget;
    // solo se apaga el overlay al abandonar la ventana.
    if (event.relatedTarget) return;
    dragging = false;
  }

  async function handleDrop(event) {
    event.preventDefault();
    dragging = false;

    const files = [...(event.dataTransfer?.files ?? [])];
    if (!files.length) return;

    const lists = files.filter((file) => LIST_FILE_PATTERN.test(file.name));
    const videos = files.filter(
      (file) => file.type.startsWith('video/') || VIDEO_FILE_PATTERN.test(file.name)
    );

    for (const file of lists) {
      try {
        const text = await file.text();
        const list = playlist.loadText(text, {
          name: file.name.replace(LIST_FILE_PATTERN, ''),
          sourceUrl: null
        });
        pushToast(t('toasts.loaded', { count: list.items.length }), 'success');
      } catch {
        pushToast(t('errors.parse'), 'error');
      }
    }

    if (videos.length) {
      const count = playlist.addLocalFiles(videos, { name: t('playlist.local') });
      pushToast(t('toasts.localAdded', { count }), 'success');
    }

    if (!lists.length && !videos.length) {
      pushToast(t('drop.unsupported'), 'warn');
    }
  }

  // -------------------------------------------------------- backup JSON

  function exportBackup() {
    const lists = playlist.lists.map((list) => ({
      id: list.id,
      name: list.name,
      sourceUrl: list.sourceUrl,
      epgUrl: list.epgUrl ?? null,
      createdAt: list.createdAt,
      // Los archivos locales usan blob: y no sobreviven a una recarga.
      items: list.items
        .filter((item) => item.origin !== 'local' && !item.url.startsWith('blob:'))
        .map((item) => ({
          id: item.id,
          title: item.title,
          url: item.url,
          group: item.group ?? null,
          logo: item.logo ?? null,
          tvgId: item.tvgId ?? null,
          kind: item.kind ?? 'stream'
        }))
    }));

    const backup = {
      app: 'lumen',
      version: 1,
      exportedAt: new Date().toISOString(),
      lists,
      favorites: [...playlist.favorites],
      recents: [...playlist.recents],
      hidden: [...playlist.hidden],
      accent,
      theme
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'lumen-backup.json';
    link.click();
    URL.revokeObjectURL(url);
    pushToast(t('toasts.backupExported'), 'success');
  }

  async function importBackup(event) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;

    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.lists)) throw new Error('invalid');
      const valid = data.lists.every((list) => list && Array.isArray(list.items));
      if (!valid) throw new Error('invalid');

      const result = playlist.restoreBackup(data);
      if (THEMES.includes(data.theme)) theme = data.theme;
      if (ACCENT_IDS.includes(data.accent)) accent = data.accent;

      pushToast(
        t('toasts.backupImported', {
          lists: result.lists,
          channels: result.channels
        }),
        'success'
      );
    } catch {
      pushToast(t('toasts.backupInvalid'), 'error');
    }
  }

  // ---------------------------------------------------------- PWA install

  async function installApp() {
    const prompt = installPrompt;
    if (!prompt) return;

    prompt.prompt();
    try {
      const choice = await prompt.userChoice;
      if (choice?.outcome === 'accepted') installPrompt = null;
    } catch {
      // El navegador puede rechazar el prompt si ya está instalada.
    }
  }

  // Keep the document language and title in sync with the app state.
  $effect(() => {
    document.documentElement.lang = i18n.locale;
    document.title = playlist.currentItem
      ? `${playlist.currentItem.title} · Lumen`
      : 'Lumen';
  });
</script>

<svelte:window
  onkeydown={handleKeydown}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
/>

<div class="app">
  <a class="skip-link" href="#main-content">{t('actions.skipToContent')}</a>

  <header class="topbar">
    <div class="brand">
      <svg class="brand__mark" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.4"
        />
        <path d="M10 9.2l5 2.8-5 2.8z" fill="currentColor" />
      </svg>
      <div class="brand__text">
        <h1 class="brand__name">Lumen</h1>
        <span class="brand__tag">{t('app.tagline')}</span>
      </div>
    </div>

    <div class="topbar__meta">
      {#if playlist.activeList}
        <span class="topbar__source" title={playlist.activeList.name || t('playlist.untitled')}>
          {playlist.activeList.name || t('playlist.untitled')}
        </span>
        <span class="topbar__divider" aria-hidden="true"></span>
        <span class="topbar__count">
          {t('playlist.channels', { count: playlist.items.length })}
        </span>
      {/if}
    </div>

    <div class="topbar__actions">
      <button class="add-btn" type="button" onclick={() => (sourceOpen = true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 5v14M5 12h14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
          />
        </svg>
        <span>{t('toolbar.add')}</span>
      </button>

      {#if playlist.lists.length > 1}
        <label class="sr-only" for="topbar-list">{t('actions.chooseList')}</label>
        <select
          id="topbar-list"
          class="topbar__list"
          value={playlist.activeListId}
          onchange={(event) => playlist.setActiveList(event.currentTarget.value)}
        >
          {#each playlist.lists as list (list.id)}
            <option value={list.id}>{list.name || t('playlist.untitled')}</option>
          {/each}
        </select>
      {/if}

      <button
        class="icon-btn"
        type="button"
        aria-label={t(isLight ? 'theme.toDark' : 'theme.toLight')}
        title={t(isLight ? 'theme.toDark' : 'theme.toLight')}
        aria-pressed={isLight}
        onclick={toggleTheme}
      >
        {#if isLight}
          <!-- Luna: el modo claro está activo. -->
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M20 14.4A8.4 8.4 0 0 1 9.6 4a8.4 8.4 0 1 0 10.4 10.4z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
          </svg>
        {:else}
          <!-- Sol: pulsar lleva al modo claro. -->
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.6" />
            <path
              d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
        {/if}
      </button>
      <button
        class="icon-btn"
        type="button"
        popovertarget="more-menu"
        aria-label={t('actions.more')}
        title={t('actions.more')}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5.6" cy="12" r="1.55" fill="currentColor" />
          <circle cx="12" cy="12" r="1.55" fill="currentColor" />
          <circle cx="18.4" cy="12" r="1.55" fill="currentColor" />
        </svg>
      </button>
      <button
        class="icon-btn icon-btn--panel"
        type="button"
        aria-label={t('actions.toggleSidebar')}
        aria-expanded={sidebarOpen}
        onclick={() => (sidebarOpen = !sidebarOpen)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 6.5h16M4 12h16M4 17.5h16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
  </header>

  <!-- Menú «⋯»: popover nativo, con capa superior, Esc y light-dismiss. -->
  <div
    class="more-menu"
    id="more-menu"
    popover
    bind:this={moreMenu}
    aria-label={t('actions.more')}
  >
    <div class="more-menu__section">
      <span class="more-menu__label" id="accent-label">{t('theme.accent')}</span>
      <div class="accent-picker" role="radiogroup" aria-labelledby="accent-label">
        {#each ACCENTS as option (option.id)}
          <button
            class="accent-dot"
            class:accent-dot--active={accent === option.id}
            type="button"
            role="radio"
            aria-checked={accent === option.id}
            aria-label={t(`accent.${option.id}`)}
            title={t(`accent.${option.id}`)}
            style={`--dot: ${option.dot}`}
            onclick={() => (accent = option.id)}
          ></button>
        {/each}
      </div>
    </div>

    <div class="more-menu__section">
      <span class="more-menu__label">{t('language.label')}</span>
      <LanguageSwitcher />
    </div>

    <div class="more-menu__section more-menu__actions">
      {#if installPrompt}
        <button class="more-menu__item" type="button" onclick={installApp}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 4.5v10m0 0 3.8-3.8M12 14.5l-3.8-3.8M5 18.5h14"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span>{t('pwa.install')}</span>
        </button>
      {/if}
      <button
        class="more-menu__item"
        type="button"
        onclick={() => {
          exportBackup();
          closeMore();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 15.5v-11m0 0L8 8.5m4-4 4 4M5 15.5v2.8a1.2 1.2 0 0 0 1.2 1.2h11.6a1.2 1.2 0 0 0 1.2-1.2v-2.8"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span>{t('backup.export')}</span>
      </button>
      <button
        class="more-menu__item"
        type="button"
        onclick={() => {
          backupInput?.click();
          closeMore();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 4.5v10m0 0 4-4m-4 4-4-4M5 18.5h14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span>{t('backup.import')}</span>
      </button>
    </div>
  </div>

  <Toolbar bind:open={sourceOpen} />

  <main class="workspace" id="main-content" tabindex="-1">
    <Player />

    <div class="sidebar-wrap" class:sidebar-wrap--open={sidebarOpen}>
      <button
        class="sidebar-backdrop"
        type="button"
        aria-label={t('actions.close')}
        onclick={() => (sidebarOpen = false)}
      ></button>
      <PlaylistPanel onplay={() => (sidebarOpen = false)} />
    </div>
  </main>

  {#if dragging}
    <div class="drop-overlay" aria-hidden="true">
      <div class="drop-overlay__card">
        <svg class="drop-overlay__icon" viewBox="0 0 24 24">
          <path
            d="M12 4.5v11m0 0 4.2-4.2M12 15.5l-4.2-4.2M4.5 17.5v1.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.2"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <p class="drop-overlay__title">{t('drop.title')}</p>
        <p class="drop-overlay__hint">{t('drop.hint')}</p>
      </div>
    </div>
  {/if}

  <input
    bind:this={backupInput}
    class="sr-only"
    type="file"
    accept=".json,application/json"
    tabindex="-1"
    aria-hidden="true"
    onchange={importBackup}
  />

  <Toasts />
  <ShortcutsHelp open={helpOpen} onclose={() => (helpOpen = false)} />
</div>
