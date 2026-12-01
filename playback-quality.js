(() => {
  'use strict';

  // Runs in the page MAIN world: YouTube's player API methods are page-world
  // expandos on #movie_player and are invisible to isolated content scripts.
  const QUALITY_RANK = ['tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'hd2880', 'highres'];
  const VALID_TARGETS = new Set(['auto', 'hd720', 'hd1080', 'hd1440', 'hd2160']);
  const MAX_RETRIES = 10;
  const RETRY_MS = 500;
  let target = normalize(document.documentElement.dataset.ytToolkitQuality);
  let retryTimer = 0;
  let retries = 0;
  let resetToAuto = false;

  function normalize(value) {
    return VALID_TARGETS.has(value) ? value : 'auto';
  }

  function isWatchRoute() {
    return location.pathname === '/watch';
  }

  function chooseLevel(available) {
    if (available.includes(target)) return target;
    const targetRank = QUALITY_RANK.indexOf(target);
    let best = '';
    let bestRank = -1;
    for (const level of available) {
      const rank = QUALITY_RANK.indexOf(level);
      if (rank > bestRank && rank <= targetRank) {
        best = level;
        bestRank = rank;
      }
    }
    return best;
  }

  function clearRetry() {
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    retries = 0;
  }

  function apply() {
    if (!isWatchRoute()) {
      clearRetry();
      return;
    }
    const player = document.getElementById('movie_player');
    if (target === 'auto') {
      clearRetry();
      // Only undo a quality this extension pinned; otherwise leave YouTube's own choice alone.
      if (resetToAuto && typeof player?.setPlaybackQualityRange === 'function') {
        try { player.setPlaybackQualityRange('auto', 'auto'); } catch { /* private API may change */ }
        resetToAuto = false;
      }
      return;
    }
    if (typeof player?.getAvailableQualityLevels !== 'function' || typeof player.setPlaybackQualityRange !== 'function') {
      scheduleRetry();
      return;
    }
    let available = [];
    try { available = player.getAvailableQualityLevels() || []; } catch { available = []; }
    if (!available.length) {
      scheduleRetry();
      return;
    }
    clearRetry();
    const chosen = chooseLevel(available);
    if (!chosen) return;
    try {
      player.setPlaybackQualityRange(chosen, chosen);
      resetToAuto = true;
    } catch { /* private API may change */ }
  }

  function scheduleRetry() {
    if (retryTimer || retries >= MAX_RETRIES) return;
    retries++;
    retryTimer = window.setTimeout(() => {
      retryTimer = 0;
      apply();
    }, RETRY_MS);
  }

  function restart() {
    clearRetry();
    apply();
  }

  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== location.origin) return;
    const data = event.data;
    if (data?.source !== 'YTools++' || data.type !== 'quality-setting') return;
    const next = normalize(data.quality);
    if (next === target) return;
    target = next;
    restart();
  });

  document.addEventListener('yt-navigate-finish', restart);
  document.addEventListener('loadedmetadata', event => {
    if (event.target?.closest?.('#movie_player')) restart();
  }, true);
  restart();
})();
