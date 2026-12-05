const LIFETIME_MS = 4500;

let nextId = 1;

/** Reactive list of visible toasts. */
export const toasts = $state([]);

/** Shows a transient message. `type` is one of: info, success, warn, error.
 *  `opts.action` may be { label, onClick } to render an undo/action button. */
export function pushToast(message, type = 'info', opts = {}) {
  const id = nextId++;
  toasts.push({
    id,
    message,
    type,
    action: opts.action ?? null,
    lifetime: opts.lifetime ?? LIFETIME_MS
  });

  setTimeout(() => dismissToast(id), opts.lifetime ?? LIFETIME_MS);
  return id;
}

/** Removes a toast by id (also used by the close button). */
export function dismissToast(id) {
  const index = toasts.findIndex((toast) => toast.id === id);
  if (index !== -1) toasts.splice(index, 1);
}
