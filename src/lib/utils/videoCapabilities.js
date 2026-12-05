const NATIVE_CONTAINER = /\.(mp4|m4v|webm|ogv|ogg)(?:$|[?#])/i;
const SOFTWARE_CONTAINER = /\.(mkv|avi|mov|flv|wmv|3gp|m2ts|mts|ts|vob|ogm|divx|xvid)(?:$|[?#])/i;

let probe = null;

function videoProbe() {
  if (typeof document === 'undefined') return null;
  if (!probe) probe = document.createElement('video');
  return probe;
}

/**
 * Checks a container MIME type against both the media element and MSE.
 * `canPlayType` catches native container support; `MediaSource.isTypeSupported`
 * catches the fragmented path used by many desktop browsers.
 */
export function canPlayMime(type) {
  if (typeof type !== 'string' || !type || typeof document === 'undefined') return false;

  const video = videoProbe();
  if (!video || typeof video.canPlayType !== 'function') return false;

  let support = '';
  try {
    support = video.canPlayType(type);
  } catch {
    // Un MIME mal formado lanza en algunos motores: se trata como no soportado.
    return false;
  }

  if (support === 'probably') return true;

  if (typeof MediaSource !== 'undefined') {
    try {
      if (MediaSource.isTypeSupported(type)) return true;
    } catch {
      // Un MIME inválido simplemente no está soportado.
    }
  }

  return support === 'maybe';
}

/** Checks an explicit MSE MIME string, including its codecs parameter. */
export function supportsMediaSource(type) {
  if (!type || typeof MediaSource === 'undefined') return false;
  try {
    return MediaSource.isTypeSupported(type);
  } catch {
    return false;
  }
}

/**
 * Asks MediaCapabilities whether the device can decode a codec. This is the
 * preferred check for HEVC/AV1 because container support alone is not enough.
 */
export async function canDecodeCodec(codec, options = {}) {
  if (!codec) return false;

  const width = options.width ?? 1920;
  const height = options.height ?? 1080;
  const bitrate = options.bitrate ?? 8_000_000;
  const framerate = options.framerate ?? 30;

  if (typeof navigator === 'undefined' || !navigator.mediaCapabilities?.decodingInfo) {
    return supportsMediaSource(`video/mp4; codecs="${codec}"`);
  }

  try {
    const info = await navigator.mediaCapabilities.decodingInfo({
      type: 'file',
      video: {
        contentType: `video/mp4; codecs="${codec}"`,
        width,
        height,
        bitrate,
        framerate
      }
    });
    return info.supported;
  } catch {
    return false;
  }
}

export function isNativeContainer(value) {
  return typeof value === 'string' && NATIVE_CONTAINER.test(value);
}

export function isSoftwareContainer(value) {
  return typeof value === 'string' && SOFTWARE_CONTAINER.test(value);
}

/**
 * Decides whether a playlist item should skip the native attempt. MP4/WebM and
 * HLS stay native; MKV/AVI/MOV and unknown local containers go to the software
 * decoder. A supported local MIME (for example MP4 on Chrome) stays native.
 */
export function shouldUseSoftwareDecoder(item) {
  if (!item || typeof item !== 'object') return false;

  try {
    if (item.origin === 'local') {
      const type = String(item.type || item.file?.type || '').trim();
      if (type && canPlayMime(type)) return false;
      return true;
    }

    if (item.kind === 'hls' || item.kind === 'stream') return false;
    if (isNativeContainer(item.url)) return false;

    return isSoftwareContainer(item.url) || item.kind === 'file';
  } catch {
    // Ante cualquier entrada rara, el intento nativo es la vía más segura.
    return false;
  }
}
