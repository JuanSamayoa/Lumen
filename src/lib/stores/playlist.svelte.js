import { localVideoType, parsePlaylist, uid } from '../utils/m3uParser.js';
import { read, write } from '../utils/storage.js';

/** Lee una lista persistida y garantiza que sea un array. */
function readList(key) {
  const value = read(key, []);
  return Array.isArray(value) ? value : [];
}

const STATE_KEY = 'playlist.v1';
const POSITIONS_KEY = 'positions.v1';
const MAX_PERSISTED_ITEMS = 5000;
const MAX_POSITIONS = 4000;

/** Local files use blob: object URLs and must never reach localStorage. */
const isLocalItem = (item) => item.origin === 'local' || item.url.startsWith('blob:');

class PlaylistStore {
  lists = $state([]);
  activeListId = $state(null);
  currentId = $state(null);
  query = $state('');

  // Favoritos y recientes son globales (sobreviven a cambiar de lista) y se
  // persisten en localStorage. Se identifican por URL, que es estable.
  favorites = $state(readList('favorites'));
  recents = $state(readList('recents'));

  #positions = new Map();
  #stateTimer = null;
  #positionsTimer = null;

  activeList = $derived(this.lists.find((list) => list.id === this.activeListId) ?? null);

  items = $derived(this.activeList?.items ?? []);

  currentItem = $derived(this.items.find((item) => item.id === this.currentId) ?? null);

  filteredItems = $derived.by(() => {
    const needle = this.query.trim().toLowerCase();
    if (!needle) return this.items;
    return this.items.filter(
      (item) =>
        item.title.toLowerCase().includes(needle) ||
        (item.group ?? '').toLowerCase().includes(needle)
    );
  });

  groups = $derived.by(() => {
    const buckets = new Map();
    for (const item of this.filteredItems) {
      const key = item.group ?? '';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(item);
    }
    return [...buckets.entries()].map(([title, items]) => ({ title, items }));
  });

  /**
   * Parses M3U text and makes it the active list. Reloading the same source
   * URL replaces its channels but keeps session-only local files.
   */
  loadText(text, meta = {}) {
    const parsed = parsePlaylist(text, meta);
    const existing = parsed.sourceUrl
      ? this.lists.find((list) => list.sourceUrl === parsed.sourceUrl)
      : null;

    if (existing) {
      const locals = existing.items.filter(isLocalItem);
      existing.name = parsed.name ?? existing.name;
      existing.items = [...parsed.items, ...locals];
      this.activeListId = existing.id;
      this.currentId = null;
      this.persistState();
      return existing;
    }

    this.lists.push(parsed);
    this.activeListId = parsed.id;
    this.currentId = null;
    this.persistState();
    return parsed;
  }

  /**
   * Adds selected local videos to the active list as session-only items.
   * Returns how many files were added.
   */
  addLocalFiles(files, meta = {}) {
    if (!files.length) return 0;

    const items = files.map((file) => ({
      id: uid('local'),
      title: file.name,
      url: URL.createObjectURL(file),
      group: null,
      kind: 'local',
      type: localVideoType(file),
      file,
      origin: 'local'
    }));

    if (!this.activeList) {
      this.lists.push({
        id: uid('list'),
        name: meta.name ?? null,
        sourceUrl: null,
        createdAt: Date.now(),
        items: []
      });
      this.activeListId = this.lists[this.lists.length - 1].id;
      this.currentId = null;
    }

    // Read through the state proxy so the new items are tracked.
    const target = this.activeList;
    target.items = [...target.items, ...items];
    this.currentId = items[0].id;
    this.addRecent(items[0]);
    this.persistState();
    return items.length;
  }

  select(itemId) {
    if (!this.items.some((item) => item.id === itemId)) return;
    const item = this.items.find((item) => item.id === itemId);
    this.currentId = itemId;
    this.addRecent(item);
    this.persistState();
  }

  setActiveList(listId) {
    if (!this.lists.some((list) => list.id === listId)) return;
    this.activeListId = listId;
    this.currentId = null;
    this.query = '';
    this.persistState();
  }

  positionFor(url) {
    return this.#positions.get(url) ?? 0;
  }

  savePosition(url, seconds) {
    if (!url || !Number.isFinite(seconds) || seconds < 1) return;
    this.#positions.set(url, Math.round(seconds));
    this.persistPositions();
  }

  persistState(delay = 0) {
    clearTimeout(this.#stateTimer);
    this.#stateTimer = setTimeout(() => this.flushState(), delay);
  }

  flushState() {
    clearTimeout(this.#stateTimer);

    const lists = this.lists
      .map((list) => ({
        id: list.id,
        name: list.name,
        sourceUrl: list.sourceUrl,
        createdAt: list.createdAt,
        items: list.items.filter((item) => !isLocalItem(item)).slice(0, MAX_PERSISTED_ITEMS)
      }))
      .filter((list) => list.items.length > 0);

    const activeListId = lists.some((list) => list.id === this.activeListId)
      ? this.activeListId
      : (lists[0]?.id ?? null);

    write(STATE_KEY, {
      lists,
      activeListId,
      currentUrl: this.currentItem?.url ?? null
    });
  }

  persistPositions() {
    clearTimeout(this.#positionsTimer);
    this.#positionsTimer = setTimeout(() => this.flushPositions(), 2000);
  }

  flushPositions() {
    clearTimeout(this.#positionsTimer);
    const entries = [...this.#positions.entries()].slice(-MAX_POSITIONS);
    write(POSITIONS_KEY, Object.fromEntries(entries));
  }

  /** Flushes both keys immediately (used when the page is hidden). */
  flush() {
    this.flushState();
    this.flushPositions();
  }

  /** Alterna el estado de favorito de un canal (persistido). */
  isFavorite(item) {
    if (!item?.url) return false;
    return this.favorites.includes(item.url);
  }

  toggleFavorite(item) {
    if (!item?.url) return;
    const url = item.url;
    if (this.favorites.includes(url)) {
      this.favorites = this.favorites.filter((entry) => entry !== url);
    } else {
      this.favorites = [...this.favorites, url];
    }
    write('favorites', this.favorites);
  }

  /** Registra un canal en el historial (máximo 10, sin duplicados). */
  addRecent(item) {
    if (!item?.url) return;
    const url = item.url;
    const next = [url, ...this.recents.filter((entry) => entry !== url)].slice(0, 10);
    this.recents = next;
    write('recents', next);
  }

  /**
   * Borra una lista por id. Devuelve { list, index } para poder deshacer,
   * o null si no existía. Libera espacio en localStorage de inmediato.
   */
  deleteList(listId) {
    const index = this.lists.findIndex((list) => list.id === listId);
    if (index === -1) return null;
    const deleted = this.lists[index];

    for (const item of deleted.items ?? []) {
      if (isLocalItem(item)) {
        try {
          URL.revokeObjectURL(item.url);
        } catch {
          /* ignore */
        }
      }
    }

    this.lists = this.lists.filter((list) => list.id !== listId);
    if (this.activeListId === listId) {
      this.activeListId = this.lists[0]?.id ?? null;
      this.currentId = null;
    }
    this.persistState();
    this.flushState();
    return { list: deleted, index };
  }

  /** Borra un canal de una lista. Si la lista queda vacía, la elimina. */
  deleteChannel(listId, channelId) {
    const list = this.lists.find((entry) => entry.id === listId);
    if (!list) return false;
    const item = list.items.find((entry) => entry.id === channelId);
    if (!item) return false;

    if (isLocalItem(item)) {
      try {
        URL.revokeObjectURL(item.url);
      } catch {
        /* ignore */
      }
    }

    const wasCurrent = this.currentId === channelId;
    const nextItems = list.items.filter((entry) => entry.id !== channelId);
    if (nextItems.length === 0) {
      return !!this.deleteList(listId);
    }

    list.items = nextItems;
    if (wasCurrent) this.currentId = null;
    this.persistState();
    return true;
  }

  /**
   * Borra todos los datos (listas, favoritos, recientes, posiciones) y
   * libera el localStorage. Devuelve una instantánea para poder deshacer.
   */
  clearAllData() {
    const snapshot = {
      lists: this.lists,
      activeListId: this.activeListId,
      currentId: this.currentId,
      favorites: this.favorites,
      recents: this.recents,
      positions: [...this.#positions.entries()]
    };

    for (const list of this.lists) {
      for (const item of list.items ?? []) {
        if (isLocalItem(item)) {
          try {
            URL.revokeObjectURL(item.url);
          } catch {
            /* ignore */
          }
        }
      }
    }

    this.lists = [];
    this.activeListId = null;
    this.currentId = null;
    this.query = '';
    this.favorites = [];
    this.recents = [];
    this.#positions.clear();

    for (const key of ['playlist.v1', 'positions.v1', 'favorites', 'recents']) {
      try {
        localStorage.removeItem('lumen.' + key);
      } catch {
        /* ignore */
      }
    }
    return snapshot;
  }

  /** Restaura una lista borrada en su posición original. */
  restoreList(list, index = null) {
    if (!list) return;
    const idx =
      index === null ? this.lists.length : Math.min(index, this.lists.length);
    this.lists = [...this.lists.slice(0, idx), list, ...this.lists.slice(idx)];
    if (!this.activeListId) this.activeListId = list.id;
    this.persistState();
  }

  /** Restaura todos los datos a partir de una instantánea. */
  restoreAll(snapshot) {
    if (!snapshot) return;
    this.lists = snapshot.lists ?? [];
    this.activeListId = snapshot.activeListId ?? null;
    this.currentId = snapshot.currentId ?? null;
    this.favorites = snapshot.favorites ?? [];
    this.recents = snapshot.recents ?? [];
    this.#positions = new Map(snapshot.positions ?? []);
    write('favorites', this.favorites);
    write('recents', this.recents);
    this.persistState();
    this.persistPositions();
  }

  /** Restores the last active list and the last played item from storage. */
  restore() {
    const savedPositions = read(POSITIONS_KEY, {});
    this.#positions = new Map(Object.entries(savedPositions));

    const saved = read(STATE_KEY, null);
    if (!saved || !Array.isArray(saved.lists)) return;

    const lists = saved.lists
      .filter((list) => Array.isArray(list.items) && list.items.length > 0)
      .map((list) => ({
        id: list.id ?? uid('list'),
        name: list.name ?? null,
        sourceUrl: list.sourceUrl ?? null,
        createdAt: list.createdAt ?? Date.now(),
        items: list.items.map((item) => ({
          id: item.id ?? uid('ch'),
          title: item.title ?? item.url,
          url: item.url,
          group: item.group ?? null,
          logo: item.logo ?? null,
          kind: item.kind ?? 'stream',
          origin: 'network'
        }))
      }));

    if (!lists.length) return;

    this.lists = lists;
    const active = lists.find((list) => list.id === saved.activeListId) ?? lists[0];
    this.activeListId = active.id;

    const lastItem = active.items.find((item) => item.url === saved.currentUrl);
    this.currentId = lastItem?.id ?? null;
  }
}

export const playlist = new PlaylistStore();
