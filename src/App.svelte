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

  /** `read('theme')` resuelve a la clave `lumen.theme` de localStorage. */
  function savedTheme() {
    const saved = read('theme', null);
    return THEMES.includes(saved) ? saved : 'dark';
  }

  let sidebarOpen = $state(false);
  let helpOpen = $state(false);
  let clearAllOpen = $state(false);
  let theme = $state(savedTheme());

  const isLight = $derived(theme === 'light');

  function toggleTheme() {
    theme = isLight ? 'dark' : 'light';
  }

  function confirmClearAll() {
    playlist.clearAllData();
    clearAllOpen = false;
    pushToast(t('toasts.dataCleared'), 'success');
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

    // Escape always dismisses the shortcuts overlay.
    if (event.key === 'Escape' && helpOpen) {
      helpOpen = false;
      event.preventDefault();
      return;
    }

    const action = resolveShortcut(event, shortcuts);
    if (!action) return;

    event.preventDefault();
    action();
  }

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

  // Keep the document language and title in sync with the app state.
  $effect(() => {
    document.documentElement.lang = i18n.locale;
    document.title = playlist.currentItem
      ? `${playlist.currentItem.title} · Lumen`
      : 'Lumen';
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<div class="app">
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
        <span class="brand__name">Lumen</span>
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
        class="icon-btn icon-btn--danger"
        type="button"
        aria-label={t('playlist.deleteAll')}
        title={t('playlist.deleteAll')}
        onclick={() => (clearAllOpen = true)}
        disabled={playlist.lists.length === 0 && playlist.favorites.length === 0 && playlist.recents.length === 0}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4.5 7h15M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7m-9.4 0 1 12.2a1.4 1.4 0 0 0 1.4 1.3h7a1.4 1.4 0 0 0 1.4-1.3L17 7"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </button>
      <LanguageSwitcher />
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

  <Toolbar />

  <main class="workspace">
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

  {#if clearAllOpen}
    <div
      class="modal"
      role="presentation"
      onclick={(event) => {
        if (event.target === event.currentTarget) clearAllOpen = false;
      }}
    >
      <div class="modal__card" role="dialog" aria-modal="true" aria-label={t('playlist.deleteAll')}>
        <header class="modal__head">
          <h2>{t('playlist.deleteAll')}</h2>
          <button
            class="icon-btn"
            type="button"
            aria-label={t('actions.close')}
            onclick={() => (clearAllOpen = false)}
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
        <p class="modal__body">{t('playlist.deleteAllConfirm')}</p>
        <div class="modal__actions">
          <button class="btn btn--ghost" type="button" onclick={() => (clearAllOpen = false)}>
            {t('actions.cancel')}
          </button>
          <button class="btn btn--danger" type="button" onclick={confirmClearAll}>
            {t('playlist.deleteAll')}
          </button>
        </div>
      </div>
    </div>
  {/if}

  <Toasts />
  <ShortcutsHelp open={helpOpen} onclose={() => (helpOpen = false)} />
</div>
