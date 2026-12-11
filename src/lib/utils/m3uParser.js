import { parseM3U } from '@iptv/playlist';

const HLS_PATTERN = /\.m3u8?(?:$|[?#])/i;
const MEDIA_FILE_PATTERN = /\.(mp4|m4v|webm|ogv|ogg|mkv|mov|avi|flv|3gp)(?:$|[?#])/i;

// Cabecera `#EXTM3U url-tvg="..."`. Algunos proveedores usan también
// `x-tvg-url` o `tvg-url`; se aceptan los tres.
const EPG_ATTR_PATTERN = /(?:url-tvg|x-tvg-url|tvg-url)\s*=\s*"([^"]+)"/i;

/** Extrae la URL de la guía XMLTV declarada en la cabecera M3U. */
export function readEpgUrl(text) {
  const header = text.match(/^#EXTM3U([^\r\n]*)/i);
  if (!header) return null;
  const match = header[1].match(EPG_ATTR_PATTERN);
  return match ? match[1].trim() || null : null;
}

let sequence = 0;

/** Generates a stable-ish unique id for lists and playlist items. */
export function uid(prefix = 'item') {
  sequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sequence.toString(36)}`;
}

/**
 * Classifies a network URL so the player can choose a Video.js source type.
 * IPTV endpoints frequently omit an extension; VHS handles those as HLS/TS.
 */
export function streamKind(url) {
  if (!url) return 'unknown';
  if (HLS_PATTERN.test(url)) return 'hls';
  if (MEDIA_FILE_PATTERN.test(url)) return 'file';
  return 'stream';
}

/** Maps a local File to a mime type so Video.js can pick the right tech. */
export function localVideoType(file) {
  const name = (file?.name ?? '').toLowerCase();
  if (/\.(mp4|m4v)$/.test(name)) return 'video/mp4';
  if (/\.webm$/.test(name)) return 'video/webm';
  if (/\.(ogv|ogg)$/.test(name)) return 'video/ogg';
  if (/\.mkv$/.test(name)) return 'video/x-matroska';
  if (/\.mov$/.test(name)) return 'video/quicktime';
  return '';
}

/**
 * @iptv/playlist exposes `group-title` but not `#EXTGRP`. This lightweight
 * pre-pass maps stream URLs to their extended group so both formats work.
 */
function readExtendedGroups(text) {
  const groups = new Map();
  let pending = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF')) {
      // A new entry starts: any pending group belongs to a previous stream.
      pending = null;
      continue;
    }
    if (line.startsWith('#EXTGRP:')) {
      pending = line.slice('#EXTGRP:'.length).trim() || null;
      continue;
    }
    if (line.startsWith('#')) continue;

    if (pending) {
      groups.set(line, pending);
      pending = null;
    }
  }

  return groups;
}

/**
 * Parses raw M3U text into a Lumen list. Throws for empty or unplayable lists
 * so callers can show a localized error message.
 */
export function parsePlaylist(text, { name = null, sourceUrl = null } = {}) {
  if (typeof text !== 'string' || text.trim() === '') {
    throw new Error('empty');
  }

  const parsed = parseM3U(text);
  const extendedGroups = readExtendedGroups(text);
  const epgUrl = readEpgUrl(text);
  const items = [];
  const seenUrls = new Set();

  for (const channel of parsed.channels ?? []) {
    const url = (channel.url ?? channel.urls?.[0] ?? '').trim();
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);

    const title = (channel.name ?? channel.tvgName ?? '').trim() || url;
    const group = (channel.groupTitle ?? '').trim() || extendedGroups.get(url) || '';
    const logo = (channel.tvgLogo ?? '').trim() || null;

    items.push({
      id: uid('ch'),
      title,
      url,
      group: group || null,
      logo,
      tvgId: (channel.tvgId ?? '').trim() || null,
      kind: streamKind(url),
      origin: 'network'
    });
  }

  if (items.length === 0) {
    throw new Error('no-channels');
  }

  return {
    id: uid('list'),
    name: name || null,
    sourceUrl: sourceUrl || null,
    epgUrl,
    createdAt: Date.now(),
    items
  };
}
