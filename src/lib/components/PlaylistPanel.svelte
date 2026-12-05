<script>
  import { playlist } from '../stores/playlist.svelte.js';
  import { pushToast } from '../stores/toasts.svelte.js';
  import { t } from '../stores/i18n.svelte.js';

  let { onplay = null } = $props();

  let tab = $state('all');
  let activeIndex = $state(0);
  let listbox = $state(null);
  let deleteListOpen = $state(false);

  const TABS = [
    { id: 'all', label: () => t('playlist.all') },
    { id: 'favorites', label: () => t('playlist.favorites') },
    { id: 'recents', label: () => t('playlist.recents') }
  ];

  const favoriteCount = $derived(
    playlist.items.filter((item) => playlist.isFavorite(item)).length
  );

  const recentCount = $derived.by(() => {
    const byUrl = new Map(playlist.items.map((item) => [item.url, item]));
    return playlist.recents.map((url) => byUrl.get(url)).filter(Boolean).length;
  });

  // Base items for the active tab, before applying the search query.
  const baseItems = $derived.by(() => {
    if (tab === 'favorites') {
      return playlist.items.filter((item) => playlist.isFavorite(item));
    }

    if (tab === 'recents') {
      const byUrl = new Map(playlist.items.map((item) => [item.url, item]));
      return playlist.recents.map((url) => byUrl.get(url)).filter(Boolean);
    }

    return playlist.items;
  });

  const query = $derived(playlist.query.trim().toLowerCase());

  const visibleItems = $derived.by(() => {
    if (!query) return baseItems;
    return baseItems.filter(
      (item) =>
        item.title.toLowerCase().includes(query) ||
        (item.group ?? '').toLowerCase().includes(query)
    );
  });

  const count = $derived(visibleItems.length);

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

  function scrollActiveIntoView() {
    queueMicrotask(() => {
      listbox?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
    });
  }

  function move(delta) {
    if (!count) return;
    activeIndex = (selectedIndex + delta + count) % count;
    scrollActiveIntoView();
  }

  function handleKeydown(event) {
    if (!count) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      activeIndex = 0;
      scrollActiveIntoView();
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      activeIndex = count - 1;
      scrollActiveIntoView();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      const item = visibleItems[selectedIndex];
      if (item) play(item);
    }
  }

  function switchTab(next) {
    tab = next;
    activeIndex = 0;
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
        type="button"
        role="tab"
        class="panel__tab"
        class:panel__tab--active={tab === item.id}
        aria-selected={tab === item.id}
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
    <ul
      class="channels"
      bind:this={listbox}
      role="listbox"
      tabindex="0"
      aria-label={t('playlist.title')}
      aria-activedescendant={`channel-${visibleItems[selectedIndex]?.id ?? ''}`}
      data-captures-keys
      onkeydown={handleKeydown}
    >
      {#each grouped as group (group.title || '__ungrouped')}
        {#if group.title}
          <li class="channels__group" role="presentation">{group.title}</li>
        {/if}
        {#each group.items as entry (entry.item.id)}
          <li role="presentation" class="channel-row">
            <button
              type="button"
              id={`channel-${entry.item.id}`}
              role="option"
              class="channel"
              class:channel--active={playlist.currentItem?.id === entry.item.id}
              class:channel--focused={entry.index === selectedIndex}
              aria-selected={playlist.currentItem?.id === entry.item.id}
              data-active={entry.index === selectedIndex}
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

  {#if deleteListOpen && playlist.activeList}
    <div
      class="modal"
      role="presentation"
      onclick={(event) => {
        if (event.target === event.currentTarget) deleteListOpen = false;
      }}
    >
      <div class="modal__card" role="dialog" aria-modal="true" aria-label={t('playlist.deleteList')}>
        <header class="modal__head">
          <h2>{t('playlist.deleteList')}</h2>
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
        <p class="modal__body">
          {t('playlist.deleteListConfirm', {
            name: playlist.activeList.name || t('playlist.untitled'),
            count: playlist.activeList.items.length
          })}
        </p>
        <div class="modal__actions">
          <button
            class="btn btn--ghost"
            type="button"
            onclick={() => (deleteListOpen = false)}
          >
            {t('actions.cancel')}
          </button>
          <button class="btn btn--danger" type="button" onclick={confirmDeleteList}>
            {t('playlist.deleteList')}
          </button>
        </div>
      </div>
    </div>
  {/if}
</aside>
