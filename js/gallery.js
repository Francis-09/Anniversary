/* ═══════════════════════════════════════════════════
   GALLERY.JS — Gallery Reveals, Lightbox, Love Counter & Petals
═══════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ── Apply random initial rotations from data-rotate ──
  function applyRotations() {
    document.querySelectorAll('.polaroid-wrap').forEach((wrap) => {
      const deg = parseFloat(wrap.dataset.rotate || 0);
      const polaroid = wrap.querySelector('.polaroid');
      if (polaroid) {
        polaroid.style.setProperty('--card-tilt', `${deg}deg`);
      }
    });
  }

  let counterInitialized = false;
  // ── Live Love Counter (skips DOM writes when unchanged or off-screen) ──
  function initLoveCounter() {
    if (counterInitialized) return;
    counterInitialized = true;

    // Anniversary: December 1, 2023
    const anniversaryDate = new Date('2023-12-01T00:00:00');
    const heroSection = document.getElementById('hero-section');
    const daysEl      = document.getElementById('timerDays');
    const hoursEl     = document.getElementById('timerHours');
    const minsEl      = document.getElementById('timerMinutes');
    const secsEl      = document.getElementById('timerSeconds');
    const milestoneEl = document.getElementById('timerMilestone');

    if (!daysEl || !hoursEl || !minsEl || !secsEl) return;

    let prevDays = '';
    let prevHours = '';
    let prevMins = '';
    let prevSecs = '';
    let prevMilestone = '';
    let isHeroVisible = true;
    let timerId = null;

    function updateTimer() {
      const now = new Date();
      const totalMs = Math.max(0, now - anniversaryDate);
      let diff = totalMs;

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      diff -= days * (1000 * 60 * 60 * 24);

      const hours = Math.floor(diff / (1000 * 60 * 60));
      diff -= hours * (1000 * 60 * 60);

      const minutes = Math.floor(diff / (1000 * 60));
      diff -= minutes * (1000 * 60);

      const seconds = Math.floor(diff / 1000);

      const daysStr = String(days).padStart(3, '0');
      const hoursStr = String(hours).padStart(2, '0');
      const minsStr = String(minutes).padStart(2, '0');
      const secsStr = String(seconds).padStart(2, '0');

      if (daysStr !== prevDays) { prevDays = daysStr; daysEl.textContent = daysStr; }
      if (hoursStr !== prevHours) { prevHours = hoursStr; hoursEl.textContent = hoursStr; }
      if (minsStr !== prevMins) { prevMins = minsStr; minsEl.textContent = minsStr; }
      if (secsStr !== prevSecs) { prevSecs = secsStr; secsEl.textContent = secsStr; }

      if (milestoneEl) {
        const totalHours = Math.floor(totalMs / (1000 * 60 * 60) / 100) * 100;
        const totalMins = Math.floor(totalMs / (1000 * 60) / 1000) * 1000;
        const milestoneStr = `${totalHours.toLocaleString()}+ Hours · ${totalMins.toLocaleString()}+ Minutes Together`;
        if (milestoneStr !== prevMilestone) {
          prevMilestone = milestoneStr;
          milestoneEl.textContent = milestoneStr;
        }
      }
    }

    function syncCounterInterval() {
      const shouldRun = isHeroVisible && !document.hidden;
      if (shouldRun && !timerId) {
        updateTimer();
        timerId = setInterval(updateTimer, 1000);
      } else if (!shouldRun && timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    updateTimer();
    if (heroSection && 'IntersectionObserver' in window) {
      isHeroVisible = false;
      new IntersectionObserver((entries) => {
        isHeroVisible = entries[0]?.isIntersecting ?? true;
        syncCounterInterval();
      }, { rootMargin: '200px 0px' }).observe(heroSection);
    } else {
      syncCounterInterval();
    }
    document.addEventListener('visibilitychange', syncCounterInterval);
  }

  let lightboxInitialized = false;
  // ── Polaroid Lightbox Modal ──
  function initLightbox() {
    if (lightboxInitialized) return;
    lightboxInitialized = true;
    const modal       = document.getElementById('lightboxModal');
    const backdrop    = document.getElementById('lightboxBackdrop');
    const closeBtn    = document.getElementById('lightboxClose');
    const imgEl       = document.getElementById('lightboxImg');
    const prevBtn     = document.getElementById('lightboxPrev');
    const nextBtn     = document.getElementById('lightboxNext');

    if (!modal || !imgEl) return;

    const items = Array.from(document.querySelectorAll('.polaroid, .trio-frame'));
    let activeIndex = 0;
    let opener = null;

    items.forEach((item, index) => {
      item.addEventListener('click', () => {
        opener = item;
        activeIndex = index;
        updateLightboxContent();
        modal.showModal();
        document.body.style.overflow = 'hidden';
        closeBtn.focus();
      });
    });

    modal.addEventListener('close', () => {
      document.body.style.overflow = '';
      opener?.focus({ preventScroll: true });
    });

    function updateLightboxContent() {
      if (!items[activeIndex]) return;
      const item = items[activeIndex];
      const img = item.querySelector('img');
      imgEl.src = img.src;
      imgEl.alt = img.alt;
    }

    function showNext() {
      if (!items.length) return;
      activeIndex = (activeIndex + 1) % items.length;
      updateLightboxContent();
    }

    function showPrev() {
      if (!items.length) return;
      activeIndex = (activeIndex - 1 + items.length) % items.length;
      updateLightboxContent();
    }

    if (closeBtn) closeBtn.addEventListener('click', () => modal.close());
    if (backdrop) backdrop.addEventListener('click', () => modal.close());
    if (nextBtn)  nextBtn.addEventListener('click', (e) => { e.stopPropagation(); showNext(); });
    if (prevBtn)  prevBtn.addEventListener('click', (e) => { e.stopPropagation(); showPrev(); });

    modal.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') showNext();
      if (e.key === 'ArrowLeft') showPrev();
    });
  }

  let petalsInitialized = false;
  // ── Ambient Scrapbook Petals Canvas (paused while covered by Book section or hidden) ──
  function initAmbientPetals() {
    if (petalsInitialized) return;
    petalsInitialized = true;
    const canvas = document.getElementById('ambientCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const petals = [];
    const motes = [];
    let animId = null;
    let lastTime = 0;
    let elapsedTicks = 0;
    let isCanvasVisible = false;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize, { passive: true });
    resize();

    // Create a gentle flower petal
    function createPetal() {
      return {
        x: Math.random() * canvas.width,
        y: -20,
        size: Math.random() * 7 + 5,
        speedY: Math.random() * 0.75 + 0.35,
        speedX: Math.sin(Math.random() * Math.PI) * 0.5,
        rotation: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 1.2,
        opacity: Math.random() * 0.35 + 0.18,
        color: Math.random() > 0.45 ? '#c4a8d4' : '#f0d4e0'
      };
    }

    // Create a microscopic golden candlelight dust mote
    function createMote() {
      return {
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        size: Math.random() * 1.4 + 0.8,
        speedY: (Math.random() - 0.45) * 0.35,
        speedX: (Math.random() - 0.5) * 0.4,
        pulseSpeed: Math.random() * 0.025 + 0.012,
        phase: Math.random() * Math.PI * 2,
        baseAlpha: Math.random() * 0.45 + 0.25,
        color: Math.random() > 0.35 ? '#e8cf88' : '#d4af37'
      };
    }

    for (let i = 0; i < 12; i++) {
      const p = createPetal();
      p.y = Math.random() * canvas.height;
      petals.push(p);
    }

    for (let i = 0; i < 24; i++) {
      motes.push(createMote());
    }

    function loop(now) {
      if (!isCanvasVisible || document.hidden) {
        animId = null;
        return;
      }

      if (!lastTime) lastTime = now;
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      const step = dt * 60;
      elapsedTicks += step;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // 1. Golden candlelight dust motes (background layer)
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.y += m.speedY * step;
        m.x += (m.speedX + Math.sin(elapsedTicks * 0.01 + m.phase) * 0.15) * step;
        if (m.y < -10) m.y = canvas.height + 10;
        else if (m.y > canvas.height + 10) m.y = -10;
        if (m.x < -10) m.x = canvas.width + 10;
        else if (m.x > canvas.width + 10) m.x = -10;

        ctx.globalAlpha = Math.max(0.05, m.baseAlpha * (0.6 + 0.4 * Math.sin(elapsedTicks * m.pulseSpeed + m.phase)));
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Drifting flower petals (direct transform without save/restore)
      for (let i = 0; i < petals.length; i++) {
        const p = petals[i];
        p.y += p.speedY * step;
        p.x += (Math.sin(p.y * 0.008) * 0.45 + p.speedX) * step;
        p.rotation += p.rotSpeed * step;

        if (p.y > canvas.height + 20) {
          petals[i] = createPetal();
          continue;
        }
        const rad = (p.rotation * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        ctx.setTransform(cos, sin, -sin, cos, p.x, p.y);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(loop);
    }

    function syncLoopState() {
      if (isCanvasVisible && !document.hidden) {
        if (!animId) {
          lastTime = 0;
          animId = requestAnimationFrame(loop);
        }
      } else if (animId) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    }

    // Canvas sits behind .book-section (z-index: 10), so only animate when a lower section is in view
    const belowTargets = document.querySelectorAll('#hero-section, #gallery-section, #notebook-section, #bouquet');
    if (belowTargets.length && 'IntersectionObserver' in window) {
      const visibleSet = new Set();
      const visObserver = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visibleSet.add(entry.target);
          else visibleSet.delete(entry.target);
        }
        isCanvasVisible = visibleSet.size > 0;
        if (!isCanvasVisible) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        syncLoopState();
      });
      belowTargets.forEach((el) => visObserver.observe(el));
    } else {
      isCanvasVisible = true;
      syncLoopState();
    }

    document.addEventListener('visibilitychange', syncLoopState);
  }

  let galleryInitialized = false;

  window.initGallery = function () {
    if (galleryInitialized) return;
    galleryInitialized = true;
    initLoveCounter();
    initLightbox();
    applyRotations();

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    initAmbientPetals();
    if (!('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        if (!motion.matches) {
          entry.target.animate([
            { opacity: 0, transform: 'translateY(14px)' },
            { opacity: 1, transform: 'translateY(0)' }
          ], { duration: 420, easing: 'ease-out' });
        }
      }
    });
    document.querySelectorAll('.hero-content, .gallery-header, .gallery-grid > *, .gallery-footer-deco')
      .forEach(element => observer.observe(element));
  };

  window.initGallery();

})();
