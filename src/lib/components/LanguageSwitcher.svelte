<script>
  import { LOCALES, i18n, setLocale, t } from '../stores/i18n.svelte.js';
</script>

<div class="lang" role="group" aria-label={t('language.label')}>
  <svg class="lang__globe" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.4" />
    <path
      d="M3.8 12h16.4M12 3.5c2.1 2.3 3.2 5.2 3.2 8.5S14.1 18.2 12 20.5C9.9 18.2 8.8 15.3 8.8 12S9.9 5.8 12 3.5z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
    />
  </svg>

  {#each LOCALES as code (code)}
    <button
      type="button"
      class="lang__btn"
      class:lang__btn--active={i18n.locale === code}
      aria-pressed={i18n.locale === code}
      aria-label={t(`language.${code}`)}
      title={t(`language.${code}`)}
      onclick={() => setLocale(code)}
    >
      {code.toUpperCase()}
    </button>
  {/each}
</div>
