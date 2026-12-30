(() => {
  'use strict';

  const TOTAL_FRAMES = 96;
  const FRAME_PREFIX = 'frames/ezgif-frame-';
  const FRAME_EXT = '.jpg';
  const MAX_CONCURRENT_LOADS = 8;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM References
  const loader = document.getElementById('loader');
  const loaderBar = document.getElementById('loaderBar');
  const loaderPercent = document.getElementById('loaderPercent');
  const scrollStage = document.getElementById('home');
  const frameCanvas = document.getElementById('frameCanvas');
  const fizzCanvas = document.getElementById('fizzCanvas');
  const progressBar = document.getElementById('progressBar');
  const frameReadout = document.getElementById('frameReadout');
  const stageHud = document.getElementById('topbar');
  const chapterRail = document.getElementById('chapterRail');
  const liquidNav = document.getElementById('liquidNav');
  const liquidLinksWrap = document.getElementById('liquidLinks');
  const navActivePill = document.getElementById('navActivePill');
  const liquidDesktopLinks = Array.from(document.querySelectorAll('.liquid-link'));
  const liquidMobileLinks = Array.from(document.querySelectorAll('.liquid-mobile-link'));
  const liquidMenuBtn = document.getElementById('liquidMenuBtn');
  const liquidMobileMenu = document.getElementById('liquidMobileMenu');
  const navSections = Array.from(document.querySelectorAll('.nav-section[data-section]'));
  const allNavTriggers = Array.from(document.querySelectorAll('[data-nav-link]'));
  const autoPlayBtn = document.getElementById('autoPlayBtn');
  const autoPlayLabel = document.getElementById('autoPlayLabel');
  const railItems = Array.from(document.querySelectorAll('.rail-item'));
  const beats = Array.from(document.querySelectorAll('.beat')).map((el) => ({
    el,
    start: parseFloat(el.dataset.start),
    peak: parseFloat(el.dataset.peak),
    end: parseFloat(el.dataset.end),
  }));

  const ctx = frameCanvas.getContext('2d', { alpha: false });
  const fizzCtx = fizzCanvas.getContext('2d');

  // Frame Cache State
  const frames = new Array(TOTAL_FRAMES);
  const loaded = new Array(TOTAL_FRAMES).fill(false);
  let loadedCount = 0;
  let lastDrawnIndex = -1;
  let firstFrameRevealed = false;

  // Scroll & Animation State
  let targetProgress = 0;
  let smoothProgress = 0;
  let isAutoPlaying = false;
  let autoPlayDirection = 1;
  let lastTime = performance.now();
  let viewportW = window.innerWidth;
  let viewportH = window.innerHeight;

  function frameUrl(index) {
    const num = String(index + 1).padStart(3, '0');
    return `${FRAME_PREFIX}${num}${FRAME_EXT}?v=2`;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function smoothStep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // ---------- High-DPI Canvas Resize ----------
  function resizeCanvases() {
    viewportW = window.innerWidth;
    viewportH = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    frameCanvas.width = Math.round(viewportW * dpr);
    frameCanvas.height = Math.round(viewportH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    fizzCanvas.width = Math.round(viewportW * dpr);
    fizzCanvas.height = Math.round(viewportH * dpr);
    fizzCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Force redraw at current frame after resize
    const prev = lastDrawnIndex;
    lastDrawnIndex = -1;
    drawFrame(prev >= 0 ? prev : 0);
  }

  // ---------- Cover-Fit Frame Drawing ----------
  function findNearestLoaded(index) {
    if (loaded[index]) return index;
    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      if (index - offset >= 0 && loaded[index - offset]) return index - offset;
      if (index + offset < TOTAL_FRAMES && loaded[index + offset]) return index + offset;
    }
    return -1;
  }

  function drawFrame(requestedIndex) {
    const index = findNearestLoaded(requestedIndex);
    if (index === -1 || index === lastDrawnIndex) return;

    const img = frames[index];
    if (!img) return;

    const imgW = img.naturalWidth || 1280;
    const imgH = img.naturalHeight || 720;
    const imgRatio = imgW / imgH;
    const viewRatio = viewportW / viewportH;

    let drawW;
    let drawH;
    let drawX;
    let drawY;

    if (viewRatio > imgRatio) {
      drawW = viewportW;
      drawH = viewportW / imgRatio;
      drawX = 0;
      drawY = (viewportH - drawH) * 0.5;
    } else {
      drawH = viewportH;
      drawW = viewportH * imgRatio;
      drawX = (viewportW - drawW) * 0.5;
      drawY = 0;
    }

    ctx.drawImage(img, drawX, drawY, drawW, drawH);
    lastDrawnIndex = index;
  }

  // ---------- Progressive Preloader ----------
  function hideLoader() {
    if (firstFrameRevealed) return;
    firstFrameRevealed = true;
    loader.classList.add('is-hidden');
  }

  function updateLoaderProgress() {
    const pct = Math.round((loadedCount / TOTAL_FRAMES) * 100);
    loaderBar.style.width = `${pct}%`;
    loaderPercent.textContent = `${pct}%`;

    // Reveal the stage promptly once the initial buffer is ready
    if (loadedCount >= Math.min(24, TOTAL_FRAMES) && loaded[0]) {
      hideLoader();
    }
    if (loadedCount === TOTAL_FRAMES) {
      hideLoader();
    }
  }

  function loadSingleFrame(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = frameUrl(index);

      const finish = () => {
        frames[index] = img;
        loaded[index] = true;
        loadedCount++;
        if (index === 0) {
          drawFrame(0);
        }
        updateLoaderProgress();
        resolve();
      };

      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(finish).catch(finish);
        } else {
          finish();
        }
      };

      img.onerror = () => {
        loadedCount++;
        updateLoaderProgress();
        resolve();
      };
    });
  }

  async function preloadAllFrames() {
    // Load frame 0 first for instant visual paint
    await loadSingleFrame(0);

    // Build queue prioritizing keyframes first for instant responsiveness across the entire scroll bar
    const queue = [];
    const seen = new Set([0]);
    for (let i = 0; i < TOTAL_FRAMES; i += 4) {
      if (!seen.has(i)) {
        queue.push(i);
        seen.add(i);
      }
    }
    for (let i = 0; i < TOTAL_FRAMES; i++) {
      if (!seen.has(i)) {
        queue.push(i);
        seen.add(i);
      }
    }

    let cursor = 0;
    const workers = Array.from({ length: MAX_CONCURRENT_LOADS }, async () => {
      while (cursor < queue.length) {
        const nextIndex = queue[cursor++];
        await loadSingleFrame(nextIndex);
      }
    });

    await Promise.all(workers);
  }

  // ---------- Scroll Calculation ----------
  function getScrollBounds() {
    const startY = scrollStage.offsetTop;
    const maxScroll = Math.max(1, scrollStage.offsetHeight - viewportH);
    return { startY, maxScroll };
  }

  function computeTargetProgress() {
    const { startY, maxScroll } = getScrollBounds();
    return clamp((window.scrollY - startY) / maxScroll, 0, 1);
  }

  function scrollToProgress(progress, instant = false) {
    const { startY, maxScroll } = getScrollBounds();
    const targetY = startY + clamp(progress, 0, 1) * maxScroll;
    window.scrollTo({ top: targetY, behavior: instant ? 'auto' : 'smooth' });
  }

  // ---------- Story Beats & UI Sync ----------
  function updateStoryOverlays(p) {
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      let opacity = 0;
      let offsetY = 0;

      if (p >= b.start && p <= b.end) {
        if (p < b.peak) {
          const t = smoothStep(b.start, b.peak, p);
          opacity = t;
          offsetY = (1 - t) * 26;
        } else {
          const t = smoothStep(b.peak, b.end, p);
          opacity = 1 - t;
          offsetY = -t * 20;
        }
      }

      // Special case: keep hero crisp at absolute top (p = 0)
      if (i === 0 && p < 0.06) {
        opacity = 1;
        offsetY = 0;
      }

      b.el.style.opacity = opacity.toFixed(3);
      if (b.el.classList.contains('beat-left') || b.el.classList.contains('beat-right')) {
        if (viewportW > 820) {
          b.el.style.transform = `translate3d(0, calc(-50% + ${offsetY.toFixed(1)}px), 0)`;
        } else {
          b.el.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
        }
      } else {
        b.el.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
      }

      b.el.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
    }

    // Active Rail Chapter
    let activeIdx = 0;
    if (p >= 0.78) activeIdx = 3;
    else if (p >= 0.48) activeIdx = 2;
    else if (p >= 0.22) activeIdx = 1;

    for (let i = 0; i < railItems.length; i++) {
      railItems[i].classList.toggle('active', i === activeIdx);
    }
  }

  // ---------- Subtle Carbonation Fizz Particles ----------
  const bubbles = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.9 + Math.random() * 2.1,
    speed: 0.025 + Math.random() * 0.055,
    drift: (Math.random() - 0.5) * 0.02,
    alpha: 0.14 + Math.random() * 0.3,
    phase: Math.random() * Math.PI * 2,
  }));

  function renderFizz(dt, nowSec, scrollVelocity) {
    if (prefersReducedMotion) return;
    fizzCtx.clearRect(0, 0, viewportW, viewportH);
    const boost = 1 + Math.min(Math.abs(scrollVelocity) * 6, 4);

    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      b.y -= b.speed * dt * boost;
      b.x += Math.sin(nowSec * 1.4 + b.phase) * 0.004 * dt + b.drift * dt * 0.4;

      if (b.y < -0.04) {
        b.y = 1.04;
        b.x = Math.random();
      }
      if (b.x < -0.02) b.x = 1.02;
      if (b.x > 1.02) b.x = -0.02;

      const px = b.x * viewportW;
      const py = b.y * viewportH;
      fizzCtx.beginPath();
      fizzCtx.arc(px, py, b.r, 0, Math.PI * 2);
      fizzCtx.fillStyle = `rgba(255, 224, 186, ${b.alpha.toFixed(3)})`;
      fizzCtx.fill();
    }
  }

  // ---------- Auto Scroll Control ----------
  function setAutoPlay(enabled) {
    isAutoPlaying = enabled;
    autoPlayBtn.classList.toggle('is-playing', enabled);
    autoPlayBtn.setAttribute('aria-pressed', String(enabled));
    autoPlayLabel.textContent = enabled ? 'Pause' : 'Auto Scroll';
  }

  autoPlayBtn.addEventListener('click', () => {
    if (!isAutoPlaying && computeTargetProgress() >= 0.995) {
      autoPlayDirection = -1;
    } else if (!isAutoPlaying) {
      autoPlayDirection = 1;
    }
    setAutoPlay(!isAutoPlaying);
  });

  railItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      setAutoPlay(false);
      scrollToProgress(parseFloat(btn.dataset.target));
    });
  });

  // Cancel auto-scroll gracefully if the user takes over manually
  window.addEventListener('wheel', () => {
    if (isAutoPlaying) setAutoPlay(false);
  }, { passive: true });
  window.addEventListener('touchstart', () => {
    if (isAutoPlaying) setAutoPlay(false);
  }, { passive: true });

  // Keyboard chapter navigation
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT') return;
    if (e.key === ' ') {
      e.preventDefault();
      autoPlayBtn.click();
    } else if (e.key === 'Home') {
      setAutoPlay(false);
    }
  });

  window.addEventListener('scroll', () => {
    if (!isAutoPlaying) {
      targetProgress = computeTargetProgress();
    }
  }, { passive: true });

  window.addEventListener('resize', resizeCanvases, { passive: true });

  // ---------- Main Animation Loop ----------
  function tick(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (isAutoPlaying) {
      const next = clamp(targetProgress + autoPlayDirection * dt * 0.14, 0, 1);
      targetProgress = next;
      scrollToProgress(next, true);
      if (next >= 1) {
        setAutoPlay(false);
      } else if (next <= 0 && autoPlayDirection < 0) {
        setAutoPlay(false);
      }
    } else {
      targetProgress = computeTargetProgress();
    }

    const prevSmooth = smoothProgress;
    if (prefersReducedMotion) {
      smoothProgress = targetProgress;
    } else {
      const damping = 1 - Math.exp(-dt * 9.5);
      smoothProgress += (targetProgress - smoothProgress) * damping;
      if (Math.abs(targetProgress - smoothProgress) < 0.0001) {
        smoothProgress = targetProgress;
      }
    }

    const velocity = (smoothProgress - prevSmooth) / Math.max(dt, 0.001);
    const frameIndex = Math.round(smoothProgress * (TOTAL_FRAMES - 1));

    // Fade scroll-stage HUD & chapter rail once scrolled into the light editorial sections below
    const pastStage = window.scrollY > (scrollStage.offsetTop + scrollStage.offsetHeight - viewportH * 0.65);
    if (stageHud) stageHud.classList.toggle('is-past-stage', pastStage);
    if (chapterRail) chapterRail.classList.toggle('is-past-stage', pastStage);

    drawFrame(frameIndex);
    progressBar.style.transform = `scaleX(${smoothProgress.toFixed(4)})`;
    frameReadout.textContent = `${String(frameIndex + 1).padStart(2, '0')} / ${TOTAL_FRAMES}`;
    updateStoryOverlays(smoothProgress);
    renderFizz(dt, now / 1000, velocity);

    requestAnimationFrame(tick);
  }

  // ---------- Click-Anywhere Elastic Bounce & Fizz Ripple ----------
  if (!prefersReducedMotion) {
    document.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      // 1. Spawn expanding ripple ring at exact pointer location
      const ripple = document.createElement('span');
      ripple.className = 'click-ripple';
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      document.body.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });

      // 2. Spawn 6 fizzy micro-bubbles popping outward
      for (let i = 0; i < 6; i++) {
        const bubble = document.createElement('span');
        const size = 4 + Math.random() * 5;
        const angle = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.6;
        const dist = 24 + Math.random() * 34;
        bubble.className = 'click-bubble';
        bubble.style.width = `${size}px`;
        bubble.style.height = `${size}px`;
        bubble.style.left = `${e.clientX - size / 2}px`;
        bubble.style.top = `${e.clientY - size / 2}px`;
        bubble.style.setProperty('--bx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
        bubble.style.setProperty('--by', `${(Math.sin(angle) * dist - 14).toFixed(1)}px`);
        document.body.appendChild(bubble);
        bubble.addEventListener('animationend', () => bubble.remove(), { once: true });
      }

      // 3. Bounce the clicked element (card, button, image, heading, or scroll canvas)
      let target = e.target;
      if (target instanceof Element) {
        if (target.closest('.scroll-stage')) {
          const hero = document.querySelector('.beat-hero');
          target = (hero && parseFloat(getComputedStyle(hero).opacity) > 0.25)
            ? hero.querySelector('.display-title') || frameCanvas
            : frameCanvas;
        } else {
          target =
            target.closest('button, a, article, img, input, form, h1, h2, h3, .rounded-lg, .rounded-xl') ||
            target.closest('section, footer');
        }
      }

      if (target && target instanceof HTMLElement) {
        target.classList.remove('is-bouncing');
        // Force reflow so rapid repeated clicks re-trigger the bounce cleanly
        void target.offsetWidth;
        target.classList.add('is-bouncing');
        clearTimeout(target._bounceTimer);
        target._bounceTimer = setTimeout(() => {
          target.classList.remove('is-bouncing');
        }, 620);
      }
    });
  }

  // ---------- Liquid Glass Navbar: Smooth Scroll & Active Section Spy ----------
  let currentActiveSection = 'home';
  let navLockUntil = 0;

  function positionActivePill(sectionId) {
    if (!navActivePill || !liquidLinksWrap) return;
    const activeEl = liquidDesktopLinks.find((el) => el.dataset.navLink === sectionId);
    if (!activeEl) return;
    const wrapRect = liquidLinksWrap.getBoundingClientRect();
    const linkRect = activeEl.getBoundingClientRect();
    if (linkRect.width === 0) return;
    const offsetX = linkRect.left - wrapRect.left;
    navActivePill.style.width = `${linkRect.width}px`;
    navActivePill.style.transform = `translate3d(${offsetX}px, 0, 0)`;
    navActivePill.style.opacity = '1';
  }

  function setActiveNav(sectionId) {
    currentActiveSection = sectionId;
    liquidDesktopLinks.forEach((el) => {
      const isMatch = el.dataset.navLink === sectionId;
      el.classList.toggle('is-active', isMatch);
      if (isMatch) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    liquidMobileLinks.forEach((el) => {
      const isMatch = el.dataset.navLink === sectionId;
      el.classList.toggle('is-active', isMatch);
      if (isMatch) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    positionActivePill(sectionId);
  }

  function setMobileMenuOpen(open) {
    if (!liquidMenuBtn || !liquidMobileMenu) return;
    liquidMenuBtn.classList.toggle('is-open', open);
    liquidMenuBtn.setAttribute('aria-expanded', String(open));
    liquidMobileMenu.classList.toggle('is-open', open);
    liquidMobileMenu.setAttribute('aria-hidden', String(!open));
  }

  if (liquidMenuBtn) {
    liquidMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !liquidMobileMenu.classList.contains('is-open');
      setMobileMenuOpen(willOpen);
    });
  }

  document.addEventListener('click', (e) => {
    if (liquidMobileMenu && liquidMobileMenu.classList.contains('is-open')) {
      if (!e.target.closest('.liquid-nav-wrap')) {
        setMobileMenuOpen(false);
      }
    }
  });

  function smoothScrollToSection(sectionId) {
    const targetEl = document.getElementById(sectionId);
    if (!targetEl) return;
    setAutoPlay(false);
    setMobileMenuOpen(false);
    setActiveNav(sectionId);
    navLockUntil = performance.now() + 900;

    if (sectionId === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const navHeight = liquidNav ? liquidNav.getBoundingClientRect().height : 64;
    const offset = navHeight + 28;
    const top = Math.max(0, targetEl.getBoundingClientRect().top + window.scrollY - offset);
    window.scrollTo({ top, behavior: 'smooth' });
  }

  allNavTriggers.forEach((link) => {
    link.addEventListener('click', (e) => {
      const sectionId = link.dataset.navLink;
      if (!sectionId) return;
      e.preventDefault();
      smoothScrollToSection(sectionId);
    });
  });

  function updateActiveSectionFromScroll() {
    if (performance.now() < navLockUntil) return;
    const navHeight = liquidNav ? liquidNav.getBoundingClientRect().height : 64;
    const probeY = navHeight + Math.min(viewportH * 0.28, 220);

    let matched = 'home';
    for (let i = 0; i < navSections.length; i++) {
      const sec = navSections[i];
      const rect = sec.getBoundingClientRect();
      if (rect.top <= probeY) {
        matched = sec.dataset.section;
      }
    }

    // If scrolled right to the very bottom, activate Contact
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 24) {
      matched = 'contact';
    }

    if (matched !== currentActiveSection) {
      setActiveNav(matched);
    }
  }

  window.addEventListener('scroll', updateActiveSectionFromScroll, { passive: true });
  window.addEventListener('resize', () => {
    positionActivePill(currentActiveSection);
    if (window.innerWidth > 900) setMobileMenuOpen(false);
  }, { passive: true });

  // ---------- Boot ----------
  resizeCanvases();
  setActiveNav('home');
  updateActiveSectionFromScroll();
  requestAnimationFrame(() => positionActivePill(currentActiveSection));
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => positionActivePill(currentActiveSection));
  }
  targetProgress = computeTargetProgress();
  smoothProgress = targetProgress;
  updateStoryOverlays(smoothProgress);
  preloadAllFrames();
  requestAnimationFrame(tick);
})();
