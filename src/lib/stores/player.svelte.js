import { read, write } from '../utils/storage.js';

const noop = () => {};

const VOLUME_KEY = 'player.volume';
const MUTED_KEY = 'player.muted';

// The Player component registers real Video.js commands here; before that (and
// after unmount) they are no-ops so shortcuts are always safe to call.
class PlayerStore {
  volume = $state(read(VOLUME_KEY, 0.8));
  muted = $state(read(MUTED_KEY, false));
  canPiP = $state(false);
  isPlaying = $state(false);

  #controls = {
    playToggle: noop,
    seekBy: noop,
    setVolume: noop,
    setMuted: noop,
    fullscreen: noop,
    pip: noop
  };

  register(controls) {
    this.#controls = { ...this.#controls, ...controls };
  }

  unregister() {
    this.#controls = {
      playToggle: noop,
      seekBy: noop,
      setVolume: noop,
      setMuted: noop,
      fullscreen: noop,
      pip: noop
    };
  }

  playToggle() {
    this.#controls.playToggle();
  }

  seekBy(seconds) {
    this.#controls.seekBy(seconds);
  }

  setVolume(value) {
    this.volume = Math.min(1, Math.max(0, Number(value.toFixed(2))));
    if (this.volume > 0) this.muted = false;
    this.#controls.setVolume(this.volume);
    this.#controls.setMuted(this.muted);
    this.#persist();
  }

  changeVolume(delta) {
    const base = this.muted ? 0 : this.volume;
    this.setVolume(base + delta);
  }

  setMuted(value) {
    this.muted = Boolean(value);
    this.#controls.setMuted(this.muted);
    this.#persist();
  }

  toggleFullscreen() {
    this.#controls.fullscreen();
  }

  togglePiP() {
    this.#controls.pip();
  }

  /** Keeps state in sync when volume changes from Video.js' own controls. */
  syncFromPlayer(volume, muted) {
    this.volume = Number(volume.toFixed(2));
    this.muted = Boolean(muted);
    this.#persist();
  }

  #persist() {
    write(VOLUME_KEY, this.volume);
    write(MUTED_KEY, this.muted);
  }
}

export const player = new PlayerStore();
