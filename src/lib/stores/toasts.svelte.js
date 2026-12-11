const LIFETIME_MS = 4500;

// Un toast con «Deshacer» protege una acción que ya ocurrió: necesita más
// margen que un aviso informativo.
const ACTION_LIFETIME_MS = 10_000;

let nextId = 1;

// La lista se reemplaza en cada cambio en vez de usar push/splice: el proxy
// reactivo se mantiene estable y se respeta la regla de no mutar arrays $state.
let items = $state([]);

/** Temporizadores vivos por toast: id → { handle, deadline, remaining }. */
const timers = new Map();

/** Reactive list of visible toasts. */
export const toasts = {
  get items() {
    return items;
  }
};

function arm(id, ms) {
  timers.set(id, {
    handle: setTimeout(() => dismissToast(id), ms),
    deadline: Date.now() + ms,
    remaining: ms
  });
}

/** Shows a transient message. `type` is one of: info, success, warn, error.
 *  `opts.action` may be { label, onClick } to render an undo/action button. */
export function pushToast(message, type = 'info', opts = {}) {
  const lifetime = opts.lifetime ?? (opts.action ? ACTION_LIFETIME_MS : LIFETIME_MS);
  const id = nextId++;

  items = [
    ...items,
    {
      id,
      message,
      type,
      action: opts.action ?? null,
      lifetime
    }
  ];

  arm(id, lifetime);
  return id;
}

/** Removes a toast by id (also used by the close button). */
export function dismissToast(id) {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer.handle);
    timers.delete(id);
  }

  items = items.filter((toast) => toast.id !== id);
}

/** Pausa la cuenta atrás mientras el cursor o el foco están sobre el aviso. */
export function pauseToast(id) {
  const timer = timers.get(id);
  if (!timer) return;

  clearTimeout(timer.handle);
  timer.remaining = Math.max(0, timer.deadline - Date.now());
}

/** Reanuda con el tiempo que quedaba, no con el total. */
export function resumeToast(id) {
  const timer = timers.get(id);
  if (!timer || timer.remaining <= 0) return;

  arm(id, timer.remaining);
}
