// Per-track admission for desktop and Surge on iOS. A preload must not
// retire an in-flight lookup. Keep desktop's four slots. On Surge iOS only
// a missing lyric (404) can use a second slot, never another translation.
// All slots share the original lease expiry. No polling or retry timers.
export function macTrackStorage(storage, url, mobileStatus) {
  if (typeof url !== 'string') return storage;
  const match = /^https:\/\/(?:spclient\.wg|[a-z0-9-]+-spclient)\.spotify\.com(?::443)?\/color-lyrics\/v2\/track\/([0-9A-Za-z]{22})(?:\/image\/[^?#\s]+)?\/?(?:\?[^#\s]*)?$/.exec(url);
  if (!match) return storage;
  const mobile = mobileStatus !== undefined;
  const limit = mobile ? 2 : 4, admit = mobile && mobileStatus!==404 ? 1 : limit;
  const track = match[1], logical = 'VerseLyrics.v1.network', key = mobile ? logical : logical+'.mac';
  function active() {
    try {
      const raw = storage.read(key);
      if (typeof raw !== 'string' || raw.length > 4096) return [];
      const rows = JSON.parse(raw), now = Date.now();
      if (!Array.isArray(rows) || rows.length > limit) return [];
      return rows.filter(row => typeof row?.owner === 'string' && row.owner.length > 0 && row.owner.length <= 64 && /^[0-9A-Za-z]{22}$/.test(row.track) && Number.isFinite(row.expires) && row.expires > now && row.expires <= now+15000);
    } catch { return []; }
  }
  return {
    read(name) {
      if (name !== logical) return storage.read(name);
      const rows = active(), own = rows.filter(row => row.track === track);
      // A full budget still admits a warm cache without a new transport.
      return JSON.stringify(own.length || rows.length < admit ? own : rows);
    },
    write(value, name) {
      if (name !== logical) return storage.write(value,name);
      if (typeof value !== 'string' || value.length > 4096) return false;
      let incoming; try { incoming = JSON.parse(value); } catch { return false; }
      if (!Array.isArray(incoming) || incoming.length > limit) return false;
      const now = Date.now();
      const own = incoming.filter(row => row?.track === track && typeof row.owner === 'string' && row.owner.length > 0 && row.owner.length <= 64 && Number.isFinite(row.expires) && row.expires > now && row.expires <= now+15000)
        .map(row => ({owner:row.owner,track,expires:row.expires}));
      if (own.length > 1) return false;
      const current=active(), others=current.filter(row => row.track !== track);
      // An attempted retirement from another context never changes the
      // owner. Releases can remove only this track's own lease.
      if (!own.length && incoming.length) return false;
      if (own.length && (others.length >= admit || current.some(row=>row.track===track && row.owner!==own[0].owner))) return false;
      return storage.write(JSON.stringify([...others,...own]),key);
    }
  };
}
