<script>
  import { t } from '../stores/i18n.svelte.js';

  let { open = false, onclose = () => {} } = $props();

  const rows = $derived([
    [t('shortcuts.space'), t('shortcuts.playPause')],
    ['K', t('shortcuts.playPause')],
    ['←', t('shortcuts.seekBack')],
    ['→', t('shortcuts.seekForward')],
    ['↑', t('shortcuts.volumeUp')],
    ['↓', t('shortcuts.volumeDown')],
    ['F', t('shortcuts.fullscreen')],
    ['M', t('shortcuts.mute')],
    ['P', t('shortcuts.pip')],
    ['?', t('shortcuts.help')]
  ]);
</script>

{#if open}
  <div
    class="modal"
    role="presentation"
    onclick={(event) => {
      if (event.target === event.currentTarget) onclose();
    }}
  >
    <div class="modal__card" role="dialog" aria-modal="true" aria-label={t('shortcuts.title')}>
      <header class="modal__head">
        <h2>{t('shortcuts.title')}</h2>
        <button class="icon-btn" type="button" aria-label={t('shortcuts.close')} onclick={onclose}>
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

      <dl class="shortcuts">
        {#each rows as [keys, label] (keys)}
          <div class="shortcuts__row">
            <dt><kbd>{keys}</kbd></dt>
            <dd>{label}</dd>
          </div>
        {/each}
      </dl>

      <p class="modal__hint">{t('shortcuts.hint')}</p>
    </div>
  </div>
{/if}
