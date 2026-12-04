(() => {
  'use strict';

  const defaults = { playerBackground: 'black', theater: true };
  let background = defaults.playerBackground;
  // Assumed on until storage answers, because autoplay can start first.
  let theaterEnabled = defaults.theater;
  let lastVideo = null;
  let canvas = null;
  let context = null;
  let drawTimer = 0;
  const BACKDROP_ANALYSIS_MS = 600;
  const LOAD_TIMEOUT_MS = 5000;
  // Sampling delays playback, so it gets under a second once data is ready.
  const SAMPLE_BUDGET_MS = 750;
  const RESTORE_SEEK_TIMEOUT_MS = 1000;
  let lastDrawnTime = -1;
  let lastBackdropAnalysisAt = 0;
  let cropDetectionFinished = false;
  let cropSampling = false;
  let cancelSampling = null;
  let samplingVideo = null;
  let cropBars = null;
  let appliedCropKey = '';
  let cropVideo = null;
  let cropDetectionVideoKey = '';
  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = 160;
  analysisCanvas.height = 90;
  const analysisContext = analysisCanvas.getContext('2d', { willReadFrequently: true });
  let backdropCrop = { left: 0, right: analysisCanvas.width };
  let backdropCropCandidateKey = '';
  let backdropCropCandidateCount = 0;
  let stateSyncTimer = 0;
  let observedFlexy = null;
  let observedPlayer = null;
  let observedMiniPlayer = null;
  const playerStateObserver = new MutationObserver(scheduleSync);

  chrome.storage.sync.get(defaults, settings => {
    if (!chrome.runtime.lastError) {
      background = settings.playerBackground || defaults.playerBackground;
      setTheaterEnabled(settings.theater !== false);
    }
    syncBackdrop();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || (!changes.playerBackground && !changes.theater)) return;
    if (changes.playerBackground) background = changes.playerBackground.newValue || defaults.playerBackground;
    if (changes.theater) setTheaterEnabled(changes.theater.newValue !== false);
    syncBackdrop();
  });

  document.addEventListener('yt-navigate-finish', syncBackdrop);
  document.addEventListener('yt-page-data-updated', syncBackdrop);
  document.addEventListener('loadedmetadata', syncBackdrop, true);
  document.addEventListener('loadeddata', syncBackdrop, true);
  document.addEventListener('play', holdForSampling, true);
  window.addEventListener('resize', scheduleSync, { passive: true });
  document.addEventListener('click', event => {
    if (event.target.closest?.('.ytp-size-button, .ytp-miniplayer-button')) scheduleSync();
  }, true);

  function scheduleSync() {
    if (stateSyncTimer) return;
    stateSyncTimer = window.setTimeout(() => {
      stateSyncTimer = 0;
      syncBackdrop();
    }, 80);
  }

  function observePlayerState(flexy, player, miniPlayer) {
    if (flexy === observedFlexy && player === observedPlayer && miniPlayer === observedMiniPlayer) return;
    playerStateObserver.disconnect();
    observedFlexy = flexy;
    observedPlayer = player;
    observedMiniPlayer = miniPlayer;
    if (flexy) playerStateObserver.observe(flexy, { attributes: true, attributeFilter: ['theater'] });
    if (player) playerStateObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    if (miniPlayer) playerStateObserver.observe(miniPlayer, { attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  }

  function setTheaterEnabled(enabled) {
    theaterEnabled = enabled;
    if (!enabled) abandonSampling();
  }

  function abandonSampling() {
    if (!cancelSampling) return;
    cropDetectionVideoKey = '';
    cancelSampling();
  }

  function syncBackdrop() {
    if (samplingVideo && (location.pathname !== '/watch' || getVideoId(samplingVideo) !== cropDetectionVideoKey)) {
      abandonSampling();
    }
    const flexy = document.querySelector('ytd-watch-flexy');
    const miniPlayer = document.querySelector('ytd-miniplayer');
    const immersive = document.documentElement.classList.contains('yt-utility-immersive')
      && flexy?.matches('[theater]:not([is-live-content])') ? flexy : null;
    const player = immersive?.querySelector('#movie_player') || document.querySelector('#movie_player');
    const video = player?.querySelector('video');
    observePlayerState(flexy, player, miniPlayer);
    const miniPlayerActive = [...document.querySelectorAll('#movie_player')].some(isMiniPlayerActive);

    document.documentElement.classList.toggle('yt-toolkit-miniplayer', miniPlayerActive);

    if (miniPlayerActive) {
      clearCrop(video || lastVideo);
      cropVideo = null;
      document.documentElement.classList.remove('yt-toolkit-blur-background');
      removeBackdrop();
      lastVideo = video || null;
      return;
    }

    if (!video) {
      document.documentElement.classList.remove('yt-toolkit-blur-background', 'yt-toolkit-auto-crop', 'yt-toolkit-miniplayer');
      clearCrop(lastVideo);
      cropVideo = null;
      removeBackdrop();
      return;
    }
    if (!immersive) {
      clearCrop(video);
      cropVideo = null;
      document.documentElement.classList.remove('yt-toolkit-blur-background');
      removeBackdrop();
      lastVideo = video;
      return;
    }

    detectAndApplyCrop(video, player);

    const blurActive = background === 'blur';
    document.documentElement.classList.toggle('yt-toolkit-blur-background', blurActive);
    if (!blurActive) {
      removeBackdrop();
      lastVideo = video;
      return;
    }
    if (video === lastVideo && canvas?.isConnected) return;

    removeBackdrop();
    lastVideo = video;
    canvas = document.createElement('canvas');
    canvas.id = 'yt-toolkit-video-backdrop';
    canvas.width = 320;
    canvas.height = 180;
    context = canvas.getContext('2d', { alpha: false });
    player.prepend(canvas);
    drawFrame();
    drawTimer = window.setInterval(drawFrame, 120);
  }

  function getVideoId(video) {
    return new URLSearchParams(location.search).get('v')
      || location.pathname.match(/^\/shorts\/([\w-]{11})/)?.[1]
      || video.currentSrc
      || video.src;
  }

  function detectAndApplyCrop(video, player) {
    if (!analysisContext) return;
    const videoId = getVideoId(video);
    if (isAdPlaying(player)) {
      // A new video stays unmarked so it is sampled once the ad is over.
      if (videoId !== cropDetectionVideoKey) {
        abandonSampling();
        cropDetectionVideoKey = '';
        cropBars = null;
      }
      clearCrop(video);
      return;
    }
    if (videoId !== cropDetectionVideoKey) {
      if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      startSampling(video, player, videoId);
      return;
    }
    applyStoredCrop(video, player);
  }

  // Holds a new video at its first play event, before any audio is decoded.
  function holdForSampling(event) {
    const video = event.target;
    if (!analysisContext || cropSampling || !theaterEnabled || location.pathname !== '/watch') return;
    if (video?.tagName !== 'VIDEO' || video.paused) return;
    const player = video.closest('#movie_player');
    if (!player || isAdPlaying(player) || isLive(player) || isMiniPlayerActive(player)) return;
    const videoId = getVideoId(video);
    if (videoId !== cropDetectionVideoKey) startSampling(video, player, videoId);
  }

  function startSampling(video, player, videoId) {
    cancelSampling?.();
    clearCrop(cropVideo || video);
    if (cropVideo !== video) clearCrop(video);
    cropDetectionVideoKey = videoId;
    cropDetectionFinished = false;
    cropVideo = video;
    cropBars = null;
    seekSampleCrop(video, player);
  }

  function applyStoredCrop(video, player) {
    if (!cropBars || !video.videoWidth || !video.videoHeight) return;
    const crop = computeCrop(video, player, cropBars);
    if (!crop || (video === cropVideo && cropKey(crop) === appliedCropKey)) return;
    cropVideo = video;
    applyCrop(video, crop);
  }

  function isLive(player) {
    return Boolean(document.querySelector('ytd-watch-flexy[is-live-content]')
      || player.querySelector('.ytp-time-display.ytp-live'));
  }

  function isAdPlaying(player) {
    return player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
  }

  async function seekSampleCrop(video, player) {
    if (cropSampling) return;
    cropSampling = true;
    samplingVideo = video;
    let savedTime = null;
    let savedSource = '';
    let savedMuted = video.muted;
    let savedVolume = video.volume;
    let resumePlayback = !video.paused && !video.ended;
    let released = false;
    const session = new AbortController();
    const { signal } = session;
    const freezeCanvas = document.createElement('canvas');
    freezeCanvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;object-fit:contain';
    // Inject a style rule to hide subtitles and player overlays during seek sampling.
    const hideStyle = document.createElement('style');
    hideStyle.textContent = '.ytp-caption-window-container, #yt-toolkit-bilingual-subtitles, .ytp-chrome-bottom, .ytp-pause-overlay, .ytp-bezel { display:none !important; }';
    (document.head || document.documentElement).append(hideStyle);

    const silence = () => {
      if (!video.muted) video.muted = true;
      if (video.volume !== 0) video.volume = 0;
    };
    // The player may re-apply the user's volume or start playback mid-sample.
    const keepSilent = () => {
      // An audible value was set by someone else, so restore that newer one.
      if (!video.muted) savedMuted = false;
      if (video.volume !== 0) savedVolume = video.volume;
      silence();
    };
    const keepPaused = () => {
      if (video.paused) return;
      resumePlayback = true;
      silence();
      video.pause();
    };
    // Synchronous so that audio state is back before other scripts read it.
    const release = ({ mediaReplaced = false } = {}) => {
      if (released) return;
      released = true;
      session.abort();
      adObserver.disconnect();
      // Covers sessions cut short while the video sits on a sample point.
      if (!mediaReplaced && savedTime !== null && video.currentSrc === savedSource && Math.abs(video.currentTime - savedTime) > 0.5) {
        video.currentTime = savedTime;
      }
      video.volume = savedVolume;
      video.muted = savedMuted;
      if (resumePlayback) video.play()?.catch(() => {});
      freezeCanvas.remove();
      hideStyle.remove();
      cancelSampling = null;
      samplingVideo = null;
      cropSampling = false;
    };
    const interrupt = options => {
      cropDetectionVideoKey = '';
      release(options);
      scheduleSync();
    };
    const adObserver = new MutationObserver(() => {
      if (isAdPlaying(player)) interrupt();
    });
    adObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
    video.addEventListener('emptied', () => interrupt({ mediaReplaced: true }), { signal });
    video.addEventListener('volumechange', keepSilent, { signal });
    video.addEventListener('play', keepPaused, { signal });
    cancelSampling = release;

    // Resolves true once an event leaves the video in the wanted state.
    const waitFor = (types, isDone, limit) => new Promise(resolve => {
      const finish = done => {
        window.clearTimeout(timeout);
        types.forEach(type => video.removeEventListener(type, onEvent));
        signal.removeEventListener('abort', onAbort);
        resolve(done);
      };
      const onEvent = () => { if (isDone()) finish(true); };
      const onAbort = () => finish(false);
      const timeout = window.setTimeout(() => finish(false), limit);
      types.forEach(type => video.addEventListener(type, onEvent));
      signal.addEventListener('abort', onAbort);
    });
    const isReady = () => video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && !video.seeking;
    const waitUntilReady = async () => isReady()
      || waitFor(['loadeddata', 'canplay', 'seeked'], isReady, LOAD_TIMEOUT_MS);
    const seekTo = (time, limit) => {
      const seeked = waitFor(['seeked'], () => !video.seeking, limit);
      video.currentTime = time;
      return seeked;
    };

    const results = [];
    try {
      // Mute before pausing, and stay paused for every seek.
      silence();
      video.pause();
      if (!await waitUntilReady() || released) return;
      const { duration } = video;
      if (!Number.isFinite(duration) || duration < 5 || isLive(player)) return;
      savedTime = video.currentTime;
      savedSource = video.currentSrc;
      // Freeze the starting frame as a canvas overlay so seeks are invisible.
      freezeCanvas.width = video.videoWidth;
      freezeCanvas.height = video.videoHeight;
      try { freezeCanvas.getContext('2d').drawImage(video, 0, 0, freezeCanvas.width, freezeCanvas.height); } catch {}
      video.parentElement?.append(freezeCanvas);
      const deadline = performance.now() + SAMPLE_BUDGET_MS;
      const sampleTimes = [
        duration * (0.20 + Math.random() * 0.15),
        duration * (0.35 + Math.random() * 0.15),
        duration * (0.50 + Math.random() * 0.10),
      ];
      for (const time of sampleTimes) {
        const remaining = deadline - performance.now();
        if (released || !video.isConnected || remaining <= 0) break;
        if (!await seekTo(time, remaining) || video.readyState < 2) break;
        results.push(analyzeFrame(video));
      }
      if (!released && video.isConnected) await seekTo(savedTime, RESTORE_SEEK_TIMEOUT_MS);
    } catch {
      // Seek or frame read failed; leave video uncropped.
      results.length = 0;
      if (!released && savedTime !== null) video.currentTime = savedTime;
    } finally {
      if (!released) {
        release();
        cropDetectionFinished = true;
        const bars = results.filter(Boolean);
        if (results.length >= 2 && bars.length === results.length
          && bars.every(item => barsKey(item) === barsKey(bars[0]))) {
          cropBars = bars[0];
          scheduleSync();
        }
      }
    }
  }

  function barsKey(bars) {
    return [bars.top, bars.bottom, bars.left, bars.right].join('|');
  }

  function cropKey(crop) {
    return [crop.scale, crop.originX, crop.originY, crop.insetTop, crop.insetRight, crop.insetBottom, crop.insetLeft]
      .map(v => Math.round(v * 10) / 10).join('|');
  }

  function analyzeFrame(video) {
    try {
      analysisContext.drawImage(video, 0, 0, analysisCanvas.width, analysisCanvas.height);
    } catch { return null; }
    const pixels = analysisContext.getImageData(0, 0, analysisCanvas.width, analysisCanvas.height).data;
    const rowIsBlack = row => {
      let dark = 0;
      for (let x = 0; x < analysisCanvas.width; x++) {
        const off = (row * analysisCanvas.width + x) * 4;
        if (pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722 <= 23) dark++;
      }
      return dark / analysisCanvas.width >= 0.995;
    };
    const columnIsBlack = col => {
      let dark = 0;
      for (let y = 0; y < analysisCanvas.height; y++) {
        const off = (y * analysisCanvas.width + col) * 4;
        if (pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722 <= 23) dark++;
      }
      return dark / analysisCanvas.height >= 0.995;
    };

    const maxBarRows = Math.floor(analysisCanvas.height * 0.24);
    const maxBarColumns = Math.floor(analysisCanvas.width * 0.30);
    let top = 0, bottom = 0, left = 0, right = 0;
    while (top < maxBarRows && rowIsBlack(top)) top++;
    while (bottom < maxBarRows && rowIsBlack(analysisCanvas.height - 1 - bottom)) bottom++;
    while (left < maxBarColumns && columnIsBlack(left)) left++;
    while (right < maxBarColumns && columnIsBlack(analysisCanvas.width - 1 - right)) right++;

    const contentWidth = analysisCanvas.width - left - right;
    const contentHeight = analysisCanvas.height - top - bottom;
    if ((top < 2 && bottom < 2 && left < 2 && right < 2) || contentWidth <= 0 || contentHeight <= 0) return null;
    if (Math.abs(top - bottom) > 2 || Math.abs(left - right) > 2) return null;

    let brightestRow = 0;
    for (let y = top + 1; y < analysisCanvas.height - bottom - 1; y++) {
      let lum = 0;
      for (let x = left; x < analysisCanvas.width - right; x++) {
        const off = (y * analysisCanvas.width + x) * 4;
        lum += pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722;
      }
      brightestRow = Math.max(brightestRow, lum / contentWidth);
    }
    if (brightestRow < 28) return null;
    return { top, bottom, left, right };
  }

  // Layout dependent, so it runs when the theater player is on screen.
  function computeCrop(video, player, { top, bottom, left, right }) {
    const topR = top / analysisCanvas.height;
    const bottomR = bottom / analysisCanvas.height;
    const leftR = left / analysisCanvas.width;
    const rightR = right / analysisCanvas.width;
    const fitScale = Math.min(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
    const imgW = video.videoWidth * fitScale;
    const imgH = video.videoHeight * fitScale;
    const visW = imgW * (1 - leftR - rightR);
    const visH = imgH * (1 - topR - bottomR);
    const scale = Math.max(1, Math.min(player.clientWidth / visW, player.clientHeight / visH));
    if (!Number.isFinite(scale)) return null;

    const insetLeft = ((video.clientWidth - imgW) / 2 + leftR * imgW) / video.clientWidth * 100;
    const insetRight = ((video.clientWidth - imgW) / 2 + rightR * imgW) / video.clientWidth * 100;
    const insetTop = ((video.clientHeight - imgH) / 2 + topR * imgH) / video.clientHeight * 100;
    const insetBottom = ((video.clientHeight - imgH) / 2 + bottomR * imgH) / video.clientHeight * 100;
    const originX = insetLeft + (100 - insetLeft - insetRight) / 2;
    const originY = insetTop + (100 - insetTop - insetBottom) / 2;
    return { scale, originX, originY, insetTop, insetRight, insetBottom, insetLeft };
  }

  function isMiniPlayerActive(player) {
    if (!player) return false;
    const isVisible = element => {
      if (!element || element.hidden) return false;
      const style = window.getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const miniPlayerHost = player.closest('ytd-miniplayer');
    if (miniPlayerHost) return isVisible(miniPlayerHost);
    if (player.classList.contains('ytp-player-minimized')
      || player.classList.contains('ytp-miniplayer-active')) return true;
    return [...document.querySelectorAll('ytd-miniplayer')].some(isVisible);
  }

  function applyCrop(video, crop) {
    video.style.setProperty('--yt-toolkit-crop-scale', String(crop.scale));
    video.style.setProperty('--yt-toolkit-crop-origin-x', `${crop.originX}%`);
    video.style.setProperty('--yt-toolkit-crop-origin-y', `${crop.originY}%`);
    video.style.setProperty('--yt-toolkit-crop-inset', `${crop.insetTop}% ${crop.insetRight}% ${crop.insetBottom}% ${crop.insetLeft}%`);
    appliedCropKey = cropKey(crop);
    document.documentElement.classList.add('yt-toolkit-auto-crop');
  }

  function clearCrop(video) {
    video?.style.removeProperty('--yt-toolkit-crop-scale');
    video?.style.removeProperty('--yt-toolkit-crop-origin');
    video?.style.removeProperty('--yt-toolkit-crop-origin-x');
    video?.style.removeProperty('--yt-toolkit-crop-origin-y');
    video?.style.removeProperty('--yt-toolkit-crop-inset');
    document.documentElement.classList.remove('yt-toolkit-auto-crop');
    appliedCropKey = 'none';
  }

  function drawFrame() {
    if (document.hidden || !canvas?.isConnected || !context || !lastVideo || lastVideo.readyState < 2) return;
    const frameTime = lastVideo.currentTime;
    if (lastVideo.paused && frameTime === lastDrawnTime) return;
    lastDrawnTime = frameTime;
    try {
      const now = performance.now();
      if (backdropCropCandidateCount < 5 || now - lastBackdropAnalysisAt >= BACKDROP_ANALYSIS_MS) {
        lastBackdropAnalysisAt = now;
        updateBackdropCrop(lastVideo);
      }
      const sourceX = lastVideo.videoWidth * backdropCrop.left / analysisCanvas.width;
      const sourceWidth = lastVideo.videoWidth * (backdropCrop.right - backdropCrop.left) / analysisCanvas.width;
      context.drawImage(lastVideo, sourceX, 0, sourceWidth, lastVideo.videoHeight, 0, 0, canvas.width, canvas.height);
    } catch {
      // A transient video/frame state should not interrupt playback.
    }
  }

  function updateBackdropCrop(video) {
    if (!analysisContext) return;
    try {
      analysisContext.drawImage(video, 0, 0, analysisCanvas.width, analysisCanvas.height);
      const pixels = analysisContext.getImageData(0, 0, analysisCanvas.width, analysisCanvas.height).data;
      const columnIsBlack = x => {
        let dark = 0;
        for (let y = 0; y < analysisCanvas.height; y++) {
          const off = (y * analysisCanvas.width + x) * 4;
          if (pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722 <= 23) dark++;
        }
        return dark / analysisCanvas.height >= 0.96;
      };
      let left = 0, right = 0;
      while (left < analysisCanvas.width * 0.3 && columnIsBlack(left)) left++;
      while (right < analysisCanvas.width * 0.3 && columnIsBlack(analysisCanvas.width - 1 - right)) right++;
      const hasPillarbox = left >= 6 && right >= 6 && Math.abs(left - right) <= 4;
      const cropLeft = hasPillarbox ? Math.round(left / 4) * 4 : 0;
      const cropRight = hasPillarbox ? analysisCanvas.width - Math.round(right / 4) * 4 : analysisCanvas.width;
      const candidateKey = `${cropLeft}:${cropRight}`;
      if (candidateKey === backdropCropCandidateKey) backdropCropCandidateCount++;
      else {
        backdropCropCandidateKey = candidateKey;
        backdropCropCandidateCount = 1;
      }
      if (backdropCropCandidateCount >= 5) {
        backdropCrop = { left: cropLeft, right: cropRight };
      }
    } catch {
      backdropCrop = { left: 0, right: analysisCanvas.width };
      backdropCropCandidateKey = '';
      backdropCropCandidateCount = 0;
    }
  }

  function removeBackdrop() {
    window.clearInterval(drawTimer);
    drawTimer = 0;
    canvas?.remove();
    canvas = null;
    context = null;
    lastVideo = null;
    lastDrawnTime = -1;
    lastBackdropAnalysisAt = 0;
    backdropCrop = { left: 0, right: analysisCanvas.width };
    backdropCropCandidateKey = '';
    backdropCropCandidateCount = 0;
  }
})();
