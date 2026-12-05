import videojs from 'video.js';

const Button = videojs.getComponent('Button');

/**
 * Minimal control-bar button that triggers native picture-in-picture.
 * The actual action is injected by the Player component via options.
 */
export default class PiPButton extends Button {
  constructor(player, options = {}, ready) {
    super(player, options, ready);
    this.addClass('vjs-pip-button');
  }

  handleClick() {
    this.options_.onClick?.();
  }
}
