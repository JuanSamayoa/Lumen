<script>
  import { dismissToast, toasts } from '../stores/toasts.svelte.js';
  import { t } from '../stores/i18n.svelte.js';
</script>

<div class="toasts" aria-live="polite">
  {#each toasts as toast (toast.id)}
    <div class="toast toast--{toast.type}">
      <span class="toast__text">{toast.message}</span>
      {#if toast.action}
        <button
          class="toast__action"
          type="button"
          onclick={() => {
            toast.action.onClick?.();
            dismissToast(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      {/if}
      <button
        class="toast__close"
        type="button"
        aria-label={t('toasts.dismiss')}
        onclick={() => dismissToast(toast.id)}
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
    </div>
  {/each}
</div>
