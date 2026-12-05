<script>
  import { playlist } from '../stores/playlist.svelte.js';
  import { pushToast } from '../stores/toasts.svelte.js';
  import { t } from '../stores/i18n.svelte.js';

  let mode = $state('m3u');
  let url = $state('');
  let busy = $state(false);
  let listInput = $state(null);
  let videoInput = $state(null);

  let server = $state('');
  let username = $state('');
  let password = $state('');

  /** Derives a readable playlist name from the URL's last path segment. */
  function nameFromUrl(value) {
    try {
      const segments = new URL(value).pathname.split('/').filter(Boolean);
      const last = segments.pop();
      return last ? decodeURIComponent(last).replace(/\.m3u8?$/i, '') : null;
    } catch {
      return null;
    }
  }

  /** Accepts `host:port` without a scheme and strips trailing slashes. */
  function normalizeServer(value) {
    const trimmed = value.trim();
    if (!trimmed) return '';
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    return withScheme.replace(/\/+$/, '');
  }

  /**
   * Builds the standard Xtream Codes M3U endpoint. `output=m3u8` keeps VHS on
   * its native HLS path instead of forcing TS demuxing.
   */
  function buildXtreamUrl() {
    const endpoint = new URL(normalizeServer(server));
    if (!/\/get\.php$/i.test(endpoint.pathname)) {
      endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/get.php`;
    }
    endpoint.searchParams.set('username', username.trim());
    endpoint.searchParams.set('password', password);
    endpoint.searchParams.set('type', 'm3u_plus');
    endpoint.searchParams.set('output', 'm3u8');
    return endpoint.toString();
  }

  /** Loads and parses a source, keeping all error messages localized. */
  async function loadSource(value, name, sourceUrl = value) {
    busy = true;
    try {
      const response = await fetch(value, { mode: 'cors', redirect: 'follow' });
      if (!response.ok) {
        pushToast(t('errors.loadFailed', { status: String(response.status) }), 'error');
        return false;
      }
      const text = await response.text();
      const list = playlist.loadText(text, { name, sourceUrl });
      pushToast(t('toasts.loaded', { count: list.items.length }), 'success');
      return true;
    } catch (error) {
      // fetch() cannot distinguish CORS from network failures; parsing errors can.
      const kind = error?.message;
      const message =
        kind === 'no-channels' || kind === 'empty' ? t('errors.parse') : t('errors.cors');
      pushToast(message, 'error');
      return false;
    } finally {
      busy = false;
    }
  }

  async function loadFromUrl() {
    const value = url.trim();
    if (!value) {
      pushToast(t('errors.emptyUrl'), 'error');
      return;
    }

    if (await loadSource(value, nameFromUrl(value))) url = '';
  }

  async function loadFromXtream() {
    if (!server.trim() || !username.trim() || !password) {
      pushToast(t('errors.xtreamFields'), 'error');
      return;
    }

    let target;
    try {
      target = buildXtreamUrl();
    } catch {
      pushToast(t('errors.xtreamServer'), 'error');
      return;
    }

    let name = username.trim();
    try {
      name = `${username.trim()} · ${new URL(target).hostname}`;
    } catch {
      // El nombre de usuario sigue siendo un nombre válido.
    }

    // No persiste la contraseña: la identidad de la lista omite la query.
    const sourceKey = `xtream:${normalizeServer(server)}:${username.trim()}`;
    await loadSource(target, name, sourceKey);
  }

  async function handleListFile(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const list = playlist.loadText(text, {
        name: file.name.replace(/\.m3u8?$/i, ''),
        sourceUrl: null
      });
      pushToast(t('toasts.loaded', { count: list.items.length }), 'success');
    } catch {
      pushToast(t('errors.parse'), 'error');
    }
  }

  function handleLocalVideos(event) {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = '';
    if (!files.length) return;

    const count = playlist.addLocalFiles(files, { name: t('playlist.local') });
    pushToast(t('toasts.localAdded', { count }), 'success');
  }
</script>

<section class="toolbar" aria-label={t('toolbar.sourceLabel')}>
  <div class="source-bar">
    <div class="source-tabs" role="tablist" aria-label={t('toolbar.sourceLabel')}>
      <button
        class="source-tab"
        class:source-tab--active={mode === 'm3u'}
        type="button"
        role="tab"
        aria-selected={mode === 'm3u'}
        onclick={() => (mode = 'm3u')}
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
        {t('toolbar.tabM3u')}
      </button>
      <button
        class="source-tab"
        class:source-tab--active={mode === 'xtream'}
        type="button"
        role="tab"
        aria-selected={mode === 'xtream'}
        onclick={() => (mode = 'xtream')}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 6.5h16v4.2H4zM4 13.3h16v4.2H4z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          <circle cx="7.2" cy="8.6" r="0.9" fill="currentColor" />
          <circle cx="7.2" cy="15.4" r="0.9" fill="currentColor" />
        </svg>
        {t('toolbar.tabXtream')}
      </button>
    </div>

    <div class="source-panel" role="tabpanel">
      {#if mode === 'm3u'}
        <form
          class="source-form"
          onsubmit={(event) => {
            event.preventDefault();
            loadFromUrl();
          }}
        >
          <span class="source-form__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M10.7 13.3a3.6 3.6 0 0 0 5.1 0l2.6-2.6a3.6 3.6 0 1 0-5.1-5.1l-1.2 1.2"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
              <path
                d="M13.3 10.7a3.6 3.6 0 0 0-5.1 0l-2.6 2.6a3.6 3.6 0 1 0 5.1 5.1l1.2-1.2"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <label class="sr-only" for="m3u-url">{t('toolbar.urlLabel')}</label>
          <input
            id="m3u-url"
            class="source-form__input"
            type="url"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            placeholder={t('toolbar.urlPlaceholder')}
            bind:value={url}
            disabled={busy}
          />
          <button class="btn btn--accent" type="submit" disabled={busy}>
            {busy ? t('toolbar.loading') : t('toolbar.load')}
          </button>
        </form>

        <div class="source-actions">
          <button class="btn btn--surface" type="button" onclick={() => listInput?.click()}>
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M3.5 7.5a2 2 0 0 1 2-2h3.7l1.9 2.1h7.4a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10.5z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linejoin="round"
              />
            </svg>
            {t('toolbar.file')}
          </button>
          <button class="btn btn--surface" type="button" onclick={() => videoInput?.click()}>
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <rect
                x="3.5"
                y="6.5"
                width="17"
                height="11"
                rx="2"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              />
              <path d="M10.2 9.8l4 2.2-4 2.2z" fill="currentColor" />
            </svg>
            {t('toolbar.localFiles')}
          </button>
        </div>
      {:else}
        <form
          class="xtream-form"
          onsubmit={(event) => {
            event.preventDefault();
            loadFromXtream();
          }}
        >
          <label class="field field--server">
            <span class="field__label">{t('toolbar.xtreamServer')}</span>
            <span class="field__control">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M4 6.5h16v4.2H4zM4 13.3h16v4.2H4z"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linejoin="round"
                />
                <circle cx="7.2" cy="8.6" r="0.9" fill="currentColor" />
                <circle cx="7.2" cy="15.4" r="0.9" fill="currentColor" />
              </svg>
              <input
                type="text"
                inputmode="url"
                autocomplete="off"
                spellcheck="false"
                placeholder={t('toolbar.xtreamServerPlaceholder')}
                bind:value={server}
                disabled={busy}
              />
            </span>
          </label>

          <label class="field">
            <span class="field__label">{t('toolbar.xtreamUser')}</span>
            <span class="field__control">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="8.2" r="3.4" fill="none" stroke="currentColor" stroke-width="1.6" />
                <path
                  d="M5.5 19.2c0-3.2 2.9-5.6 6.5-5.6s6.5 2.4 6.5 5.6"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
              <input
                type="text"
                autocomplete="off"
                spellcheck="false"
                placeholder={t('toolbar.xtreamUserPlaceholder')}
                bind:value={username}
                disabled={busy}
              />
            </span>
          </label>

          <label class="field">
            <span class="field__label">{t('toolbar.xtreamPassword')}</span>
            <span class="field__control">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect
                  x="5"
                  y="10.5"
                  width="14"
                  height="9"
                  rx="2"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                />
                <path
                  d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                />
              </svg>
              <input
                type="password"
                autocomplete="off"
                spellcheck="false"
                placeholder={t('toolbar.xtreamPasswordPlaceholder')}
                bind:value={password}
                disabled={busy}
              />
            </span>
          </label>

          <button class="btn btn--accent xtream-form__submit" type="submit" disabled={busy}>
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M9 7.5v9M15 7.5v9M5 12h14"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
              />
            </svg>
            {busy ? t('toolbar.connecting') : t('toolbar.connect')}
          </button>
        </form>
      {/if}
    </div>
  </div>

  <input
    bind:this={listInput}
    class="sr-only"
    type="file"
    accept=".m3u,.m3u8"
    tabindex="-1"
    aria-hidden="true"
    onchange={handleListFile}
  />
  <input
    bind:this={videoInput}
    class="sr-only"
    type="file"
    accept="video/*,.mkv"
    multiple
    tabindex="-1"
    aria-hidden="true"
    onchange={handleLocalVideos}
  />
</section>
