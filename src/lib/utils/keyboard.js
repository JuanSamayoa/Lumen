const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const ACTIVATION_KEYS = new Set([' ', 'Enter']);
const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

/**
 * Returns true when a keydown target is a text field or a widget that manages
 * its own keys (the playlist list). Global shortcuts must not fire in that case.
 */
export function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (TYPING_TAGS.has(target.tagName)) return true;
  return Boolean(target.closest('[data-captures-keys]'));
}

/**
 * Native controls already handle some keys (Space/Enter activate buttons,
 * arrows move focused sliders), so global shortcuts must step aside.
 */
export function shouldDeferToFocusedControl(target, event) {
  if (!(target instanceof HTMLElement)) return false;

  if (
    ACTIVATION_KEYS.has(event.key) &&
    target.closest('button, a, [role="button"], [role="menuitem"]')
  ) {
    return true;
  }

  return ARROW_KEYS.has(event.key) && Boolean(target.closest('[role="slider"]'));
}

/**
 * Maps a tablist keydown to the index of the tab that should take focus.
 * Returns -1 for keys the tablist does not handle.
 */
export function nextTabIndex(key, index, length) {
  if (!length) return -1;

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % length;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + length) % length;
    case 'Home':
      return 0;
    case 'End':
      return length - 1;
    default:
      return -1;
  }
}

/**
 * Resolves a keydown event against a shortcut map. Modifier combinations are
 * reserved for the browser, so only bare keys are matched.
 */
export function resolveShortcut(event, shortcuts) {
  if (event.defaultPrevented) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const action = shortcuts[key];
  return typeof action === 'function' ? action : null;
}
