<script>
  import { playlist } from '../stores/playlist.svelte.js';
  import { pushToast } from '../stores/toasts.svelte.js';
  import { t } from '../stores/i18n.svelte.js';
  import { dismissOnOutsideClick } from '../utils/dialog.js';
  import { nextTabIndex } from '../utils/keyboard.js';

  let { onplay = null } = $props();

  let tab = $state('all');
  let activeIndex = $state(0);
  let deleteListOpen = $state(false);
  let deleteDialog = $state(null);
  let wipeOpen = $state(false);
  let wipeDialog = $state(null);
  let showHidden = $state(false);

  const TABS = [
    { id: 'all', label: () => t('playlist.all') },
    { id: 'favorites', label: () => t('playlist.favorites') },
    { id: 'recents', label: () => t('playlist.recents') }
  ];

  const hiddenCount = $derived(
    playlist.items.filter((item) => playlist.isHidden(item)).length
  );

  const favoriteCount = $derived(
    playlist.items.filter(
      (item) =>
        playlist.isFavorite(item) && (showHidden || !playlist.isHidden(item))
    ).length
  );

  const recentCount = $derived.by(() => {
    const byUrl = new Map(playlist.items.map((item) => [item.url, item]));
    return playlist.recents
      .map((url) => byUrl.get(url))
      .filter((item) => item && (showHidden || !playlist.isHidden(item))).length;
  });

  // Base items for the active tab, before applying the search query.
  const baseItems = $derived.by(() => {
    const visible = (item) => showHidden || !playlist.isHidden(item);

    if (tab === 'favorites') {
      return playlist.items.filter(
        (item) => playlist.isFavorite(item) && visible(item)
      );
    }

    if (tab === 'recents') {
      const byUrl = new Map(playlist.items.map((item) => [item.url, item]));
      return playlist.recents
        .map((url) => byUrl.get(url))
        .filter((item) => item && visible(item));
    }

    return playlist.items.filter(visible);
  });

  const visibleItems = $derived.by(() => {
    if (!playlist.query.trim()) return baseItems;
    return baseItems.filter((item) => playlist.matchesQuery(item, playlist.query));
  });

  const count = $derived(visibleItems.length);

  // La acción global solo existe cuando hay algo que borrar.
  const canWipe = $derived(
    playlist.lists.length > 0 ||
      playlist.favorites.length > 0 ||
      playlist.recents.length > 0
  );

  // Clamp the roving index so the search box can never point past the list.
  const selectedIndex = $derived(Math.min(activeIndex, Math.max(0, count - 1)));

  const grouped = $derived.by(() => {
    const buckets = new Map();
    for (const item of visibleItems) {
      const key = item.group ?? '';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }

    let index = 0;
    return [...buckets.entries()].map(([title, items]) => ({
      title,
      items: items.map((item) => ({ item, index: index++ }))
    }));
  });

  function play(item) {
    playlist.select(item.id);
    onplay?.();
  }

  function hideLogo(event) {
    event.currentTarget.hidden = true;
  }

  /**
   * Mueve el foco a un canal. Con roving `tabindex` el foco vive en el botón
   * —no en la lista—, así que además de marcar el índice hay que enfocarlo;
   * `focus()` ya desplaza el scroll del contenedor.
   */
  function focusChannel(index) {
    const item = visibleItems[index];
    if (!item) return;
    activeIndex = index;
    document.getElementById(`channel-${item.id}`)?.focus();
  }

  function handleKeydown(event) {
    if (!count) return;

    const last = count - 1;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      focusChannel(Math.min(selectedIndex + 1, last));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      focusChannel(Math.max(selectedIndex - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      focusChannel(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      focusChannel(last);
    }
  }

  /** `↓` desde el buscador entra en la lista: sin despegar las manos. */
  function handleSearchKeydown(event) {
    if (event.key !== 'ArrowDown' || !count) return;
    event.preventDefault();
    focusChannel(selectedIndex);
  }

  function switchTab(next) {
    tab = next;
    activeIndex = 0;
  }

  /** Roving tabindex: flechas, Inicio y Fin mueven el foco entre pestañas. */
  function handleTabsKeydown(event) {
    const index = TABS.findIndex((entry) => entry.id === tab);
    const target = nextTabIndex(event.key, index, TABS.length);
    if (target === -1) return;

    event.preventDefault();
    const next = TABS[target].id;
    switchTab(next);
    queueMicrotask(() => document.getElementById(`playlist-tab-${next}`)?.focus());
  }

  // Diálogo nativo: capa superior, foco atrapado, fondo inerte y Esc.
  $effect(() => {
    const el = deleteDialog;
    if (!el) return;
    if (deleteListOpen && !el.open) {
      el.showModal();
      // Foco en la acción segura, no en el botón destructivo.
      el.querySelector('[data-autofocus]')?.focus();
    } else if (!deleteListOpen && el.open) {
      el.close();
    }
  });

  // Light-dismiss donde el navegador no soporta `closedby` (Safari).
  $effect(() => {
    const el = deleteDialog;
    if (!el) return;
    return dismissOnOutsideClick(el);
  });

  // Diálogo nativo: capa superior, foco atrapado, fondo inerte y Esc.
  $effect(() => {
    const el = wipeDialog;
    if (!el) return;
    if (wipeOpen && !el.open) {
      el.showModal();
      // Foco en la acción segura, no en el botón destructivo.
      el.querySelector('[data-autofocus]')?.focus();
    } else if (!wipeOpen && el.open) {
      el.close();
    }
  });

  // Light-dismiss donde el navegador no soporta `closedby` (Safari).
  $effect(() => {
    const el = wipeDialog;
    if (!el) return;
    return dismissOnOutsideClick(el);
  });

  function confirmWipe() {
    playlist.clearAllData();
    wipeOpen = false;
    pushToast(t('toasts.dataCleared'), 'success');
  }

  function confirmDeleteList() {
    const list = playlist.activeList;
    if (!list) {
      deleteListOpen = false;
      return;
    }
    const result = playlist.deleteList(list.id);
    deleteListOpen = false;
    if (result) {
      pushToast(t('toasts.listDeleted'), 'success', {
        action: {
          label: t('toasts.undo'),
          onClick: () => playlist.restoreList(result.list, result.index)
        }
      });
    }
  }
</script>

<aside class="panel" aria-label={t('playlist.title')}>
  <header class="panel__head">
    <h2 class="panel__title">{t('playlist.title')}</h2>
    <span class="panel__badge" title={t('playlist.channels', { count })}>
      {t('playlist.channels', { count: visibleItems.length })}
    </span>
    {#if hiddenCount > 0}
      <button
        class="panel__hidden-toggle"
        class:panel__hidden-toggle--active={showHidden}
        type="button"
        aria-pressed={showHidden}
        aria-label={t(showHidden ? 'playlist.hideHidden' : 'playlist.showHidden')}
        title={t(showHidden ? 'playlist.hideHidden' : 'playlist.showHidden')}
        onclick={() => (showHidden = !showHidden)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {#if showHidden}
            <path
              d="M3.5 12s3.2-5.5 8.5-5.5S20.5 12 20.5 12s-3.2 5.5-8.5 5.5S3.5 12 3.5 12z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
            />
            <circle cx="12" cy="12" r="2.6" fill="currentColor" />
          {:else}
            <path
              d="M4 4l16 16M10.2 6.7A9.8 9.8 0 0 1 12 6.5c5.3 0 8.5 5.5 8.5 5.5a15 15 0 0 1-3 3.6M6.7 8.2A15.2 15.2 0 0 0 3.5 12s3.2 5.5 8.5 5.5c1.2 0 2.3-.3 3.3-.7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          {/if}
        </svg>
        <span class="panel__hidden-count">{hiddenCount}</span>
      </button>
    {/if}
  </header>

  {#if playlist.lists.length > 0}
    <div class="panel__lists">
      {#if playlist.lists.length > 1}
        <label class="sr-only" for="active-list">{t('actions.chooseList')}</label>
        <select
          id="active-list"
          class="panel__select"
          value={playlist.activeListId}
          onchange={(event) => {
            playlist.setActiveList(event.currentTarget.value);
            activeIndex = 0;
          }}
        >
          {#each playlist.lists as list (list.id)}
            <option value={list.id}>{list.name || t('playlist.untitled')}</option>
          {/each}
        </select>
      {/if}
      <button
        type="button"
        class="panel__delete-list"
        aria-label={t('playlist.deleteList')}
        title={t('playlist.deleteList')}
        disabled={!playlist.activeList}
        onclick={() => (deleteListOpen = true)}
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
          <path d="M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      </button>
    </div>
  {/if}

  <div class="panel__tabs" role="tablist" aria-label={t('playlist.title')}>
    {#each TABS as item (item.id)}
      <button
        id={`playlist-tab-${item.id}`}
        type="button"
        role="tab"
        class="panel__tab"
        class:panel__tab--active={tab === item.id}
        aria-selected={tab === item.id}
        tabindex={tab === item.id ? 0 : -1}
        onkeydown={handleTabsKeydown}
        onclick={() => switchTab(item.id)}
      >
        {item.label()}
      </button>
    {/each}
  </div>

  <div class="panel__search">
    <svg class="panel__search-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.7" />
      <path
        d="M15 15l4.2 4.2"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
      />
    </svg>
    <label class="sr-only" for="playlist-search">{t('playlist.search')}</label>
    <input
      id="playlist-search"
      class="panel__search-input"
      type="search"
      autocomplete="off"
      placeholder={t('playlist.search')}
      bind:value={playlist.query}
      oninput={() => (activeIndex = 0)}
      onkeydown={handleSearchKeydown}
    />
  </div>

  {#if playlist.items.length === 0}
    <div class="panel__empty">
      <svg class="panel__empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M5 6.5h14M5 11.5h9M5 16.5h5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
        <path
          d="M19 15.5v4M17 17.5h4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
      <p class="panel__empty-title">{t('playlist.empty')}</p>
      <p class="panel__empty-hint">{t('playlist.emptyHint')}</p>
    </div>
  {:else if tab === 'favorites' && favoriteCount === 0}
    <div class="panel__empty">
      <svg class="panel__empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.2-4.1 5.8-.8z"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linejoin="round"
        />
      </svg>
      <p class="panel__empty-title">{t('playlist.noFavorites')}</p>
      <p class="panel__empty-hint">{t('playlist.noFavoritesHint')}</p>
    </div>
  {:else if tab === 'recents' && recentCount === 0}
    <div class="panel__empty">
      <svg class="panel__empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6" />
        <path
          d="M12 7.2v5.1l3.4 2"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <p class="panel__empty-title">{t('playlist.noRecents')}</p>
      <p class="panel__empty-hint">{t('playlist.noRecentsHint')}</p>
    </div>
  {:else if hiddenCount > 0 && visibleItems.length === 0 && !playlist.query.trim()}
    <div class="panel__empty">
      <svg class="panel__empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M4 4l16 16M10.2 6.7A9.8 9.8 0 0 1 12 6.5c5.3 0 8.5 5.5 8.5 5.5a15 15 0 0 1-3 3.6M6.7 8.2A15.2 15.2 0 0 0 3.5 12s3.2 5.5 8.5 5.5c1.2 0 2.3-.3 3.3-.7"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
      <p class="panel__empty-title">{t('playlist.allHidden')}</p>
      <button class="btn btn--ghost" type="button" onclick={() => (showHidden = true)}>
        {t('playlist.showHidden')}
      </button>
    </div>
  {:else if visibleItems.length === 0}
    <div class="panel__empty">
      <svg class="panel__empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6" />
        <path
          d="M15.4 15.4l4.4 4.4"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
      <p class="panel__empty-title">{t('playlist.noResults', { query: playlist.query })}</p>
    </div>
  {:else}
    <ul class="channels" aria-label={t('playlist.title')} data-captures-keys>
      {#each grouped as group (group.title || '__ungrouped')}
        {#if group.title}
          <li
            class="channels__group"
            class:channels__group--hidden={playlist.isGroupHidden(group.title)}
          >
            <span class="channels__group-name">{group.title}</span>
            <button
              class="channels__group-hide"
              class:channels__group-hide--active={playlist.isGroupHidden(group.title)}
              type="button"
              aria-pressed={playlist.isGroupHidden(group.title)}
              aria-label={t(playlist.isGroupHidden(group.title)
                ? 'playlist.showGroup'
                : 'playlist.hideGroup')}
              title={t(playlist.isGroupHidden(group.title)
                ? 'playlist.showGroup'
                : 'playlist.hideGroup')}
              onclick={(event) => {
                event.stopPropagation();
                playlist.toggleHideGroup(group.title);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 4l16 16M10.2 6.7A9.8 9.8 0 0 1 12 6.5c5.3 0 8.5 5.5 8.5 5.5a15 15 0 0 1-3 3.6M6.7 8.2A15.2 15.2 0 0 0 3.5 12s3.2 5.5 8.5 5.5c1.2 0 2.3-.3 3.3-.7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </li>
        {/if}
        {#each group.items as entry (entry.item.id)}
          <li
            class="channel-row"
            class:channel-row--hidden={playlist.isHidden(entry.item)}
          >
            <button
              type="button"
              id={`channel-${entry.item.id}`}
              class="channel"
              class:channel--active={playlist.currentItem?.id === entry.item.id}
              class:channel--focused={entry.index === selectedIndex}
              aria-current={playlist.currentItem?.id === entry.item.id ? 'true' : undefined}
              tabindex={entry.index === selectedIndex ? 0 : -1}
              data-active={entry.index === selectedIndex}
              onkeydown={handleKeydown}
              onclick={() => {
                activeIndex = entry.index;
                play(entry.item);
              }}
            >
              <span class="channel__art" aria-hidden="true">
                {#if entry.item.logo}
                  <img
                    class="channel__logo"
                    src={entry.item.logo}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerpolicy="no-referrer"
                    onerror={hideLogo}
                  />
                {/if}
                <svg class="channel__art-icon" viewBox="0 0 24 24">
                  <rect
                    x="3.5"
                    y="5.5"
                    width="17"
                    height="13"
                    rx="2.5"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                  />
                  <path d="M10 9.4l4.4 2.6-4.4 2.6z" fill="currentColor" />
                </svg>
              </span>

              <span class="channel__body">
                <span class="channel__title" title={entry.item.title}>{entry.item.title}</span>
                <span class="channel__meta">
                  {entry.item.origin === 'local'
                    ? t('playlist.localItem')
                    : entry.item.kind === 'hls'
                      ? t('playlist.hls')
                      : t('playlist.stream')}
                </span>
              </span>

              <svg class="channel__play" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 7v10l8-5-8-5z" fill="currentColor" />
              </svg>
            </button>
            <button
              type="button"
              class="channel__hide"
              class:channel__hide--active={playlist.isHidden(entry.item)}
              aria-pressed={playlist.isHidden(entry.item)}
              aria-label={t(playlist.isHidden(entry.item)
                ? 'playlist.showChannel'
                : 'playlist.hideChannel')}
              title={t(playlist.isHidden(entry.item)
                ? 'playlist.showChannel'
                : 'playlist.hideChannel')}
              onclick={(event) => {
                event.stopPropagation();
                playlist.toggleHideChannel(entry.item.id);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 4l16 16M10.2 6.7A9.8 9.8 0 0 1 12 6.5c5.3 0 8.5 5.5 8.5 5.5a15 15 0 0 1-3 3.6M6.7 8.2A15.2 15.2 0 0 0 3.5 12s3.2 5.5 8.5 5.5c1.2 0 2.3-.3 3.3-.7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
            </button>
            <button
              type="button"
              class="channel__fav"
              class:channel__fav--active={playlist.isFavorite(entry.item)}
              aria-label={playlist.isFavorite(entry.item)
                ? t('playlist.removeFromFavorites')
                : t('playlist.addToFavorites')}
              title={playlist.isFavorite(entry.item)
                ? t('playlist.removeFromFavorites')
                : t('playlist.addToFavorites')}
              onclick={(event) => {
                event.stopPropagation();
                playlist.toggleFavorite(entry.item);
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.2-4.1 5.8-.8z"
                  fill={playlist.isFavorite(entry.item) ? 'currentColor' : 'none'}
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </li>
        {/each}
      {/each}
    </ul>
  {/if}

  {#if canWipe}
    <div class="panel__footer">
      <button class="panel__wipe" type="button" onclick={() => (wipeOpen = true)}>
        {t('playlist.deleteAll')}
      </button>
    </div>
  {/if}

  <dialog
    class="modal__card"
    bind:this={deleteDialog}
    closedby="any"
    aria-labelledby="delete-list-title"
    aria-describedby="delete-list-body"
    onclose={() => (deleteListOpen = false)}
  >
    <header class="modal__head">
      <h2 id="delete-list-title">{t('playlist.deleteList')}</h2>
      <button
        class="icon-btn"
        type="button"
        aria-label={t('actions.close')}
        onclick={() => (deleteListOpen = false)}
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
    {#if playlist.activeList}
      <p class="modal__body" id="delete-list-body">
        {t('playlist.deleteListConfirm', {
          name: playlist.activeList.name || t('playlist.untitled'),
          count: playlist.activeList.items.length
        })}
      </p>
    {/if}
    <div class="modal__actions">
      <button
        class="btn btn--ghost"
        type="button"
        data-autofocus
        onclick={() => (deleteListOpen = false)}
      >
        {t('actions.cancel')}
      </button>
      <button class="btn btn--danger" type="button" onclick={confirmDeleteList}>
        {t('playlist.deleteList')}
      </button>
    </div>
  </dialog>

  <dialog
    class="modal__card"
    bind:this={wipeDialog}
    closedby="any"
    aria-labelledby="wipe-title"
    aria-describedby="wipe-body"
    onclose={() => (wipeOpen = false)}
  >
    <header class="modal__head">
      <h2 id="wipe-title">{t('playlist.deleteAll')}</h2>
      <button
        class="icon-btn"
        type="button"
        aria-label={t('actions.close')}
        onclick={() => (wipeOpen = false)}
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
    <p class="modal__body" id="wipe-body">{t('playlist.deleteAllConfirm')}</p>
    <div class="modal__actions">
      <button
        class="btn btn--ghost"
        type="button"
        data-autofocus
        onclick={() => (wipeOpen = false)}
      >
        {t('actions.cancel')}
      </button>
      <button class="btn btn--danger" type="button" onclick={confirmWipe}>
        {t('playlist.deleteAll')}
      </button>
    </div>
  </dialog>
</aside>
