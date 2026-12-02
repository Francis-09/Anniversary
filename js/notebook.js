/* ═══════════════════════════════════════════════════
   NOTEBOOK.JS — Private Keepsake Journal Between Us
═══════════════════════════════════════════════════ */

(function () {
  'use strict';

  const nameInput  = document.getElementById('notebookName');
  const textarea   = document.getElementById('notebookInput');
  const saveBtn    = document.getElementById('saveBtn');
  const entriesEl  = document.getElementById('memoryEntries');
  const emptyEl    = document.getElementById('memoryEmpty');

  if (!nameInput || !textarea || !saveBtn || !entriesEl || !emptyEl) return;

  const STORAGE_KEY = 'mf_keepsake_notes_v4';
  const MAX_CHARS   = 500;
  const DEFAULT_EMPTY_TEXT = emptyEl.textContent.trim() || 'No saved notes yet — write the first one above.';
  const labelSpan = saveBtn.querySelector('span:last-child');
  const DEFAULT_SAVE_LABEL = labelSpan ? labelSpan.textContent : 'Seal in Our Keepsake';

  let storageMode = window.location.protocol === 'file:' ? 'local' : 'pending';
  let cachedNotes = [];
  let isSaving = false;
  let savedLabelTimer = null;

  // ── Load from localStorage (offline / local-only fallback) ──
  function loadLocalEntries() {
    let entries = [];
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return entries;

      const saved = JSON.parse(stored);
      // Older notebooks include two prewritten notes with reserved IDs.
      entries = saved.filter(entry => entry.id !== 'default-1' && entry.id !== 'default-2');
      if (entries.length !== saved.length) {
        saveLocalEntries(entries);
      }
    } catch {
      // Storage can be unavailable when the site is opened as a local file.
    }
    return entries;
  }

  // ── Save to localStorage ──
  function saveLocalEntries(entries) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }

  // ── Subtle champagne-gold & lavender sparkle burst on save or unseal ──
  function burstKeepsakeSparkles(originEl) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = originEl || saveBtn;
    const rect = target.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const glyphs = ['♥\uFE0E', '✦', '✧', '•'];
    const palette = ['#c4a8d4', '#e8cf88', '#d4af37', '#fdf4d1', '#e0c8ee'];

    for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.textContent = glyphs[i % glyphs.length];
      p.style.position = 'fixed';
      p.style.left = cx + 'px';
      p.style.top = cy + 'px';
      p.style.fontFamily = 'var(--ff-serif)';
      p.style.fontSize = (Math.random() * 7 + 10) + 'px';
      p.style.color = palette[i % palette.length];
      p.style.zIndex = '99999';
      p.style.pointerEvents = 'none';
      p.style.transition = 'transform 0.85s cubic-bezier(0.18, 0.85, 0.25, 1), opacity 0.85s ease';
      document.body.appendChild(p);

      const angle = (Math.random() * 360) * (Math.PI / 180);
      const velocity = Math.random() * 95 + 35;
      const tx = Math.cos(angle) * velocity;
      const ty = Math.sin(angle) * velocity - 22;

      requestAnimationFrame(() => {
        p.style.transform = `translate(${tx}px, ${ty}px) scale(${Math.random() * 0.7 + 0.6}) rotate(${Math.random() * 60 - 30}deg)`;
        p.style.opacity = '0';
      });

      setTimeout(() => p.remove(), 900);
    }
  }

  // ── Render entries (expects newest-first array) ──
  function renderEntries(entries, emptyMessage) {
    entriesEl.innerHTML = '';

    if (!entries.length) {
      emptyEl.textContent = emptyMessage || DEFAULT_EMPTY_TEXT;
      emptyEl.style.display = 'block';
      return;
    }

    emptyEl.style.display = 'none';

    entries.forEach((entry, i) => {
      const card = createEntryCard(entry, i);
      entriesEl.appendChild(card);
    });
  }

  // ── Create serene heirloom note card (no timestamps, tallies, or trash chrome) ──
  function createEntryCard(entry, i) {
    const rotates = [-0.6, 0.45, -0.35, 0.55, -0.75, 0.4];
    const rotate  = rotates[i % rotates.length];

    const card = document.createElement('article');
    card.classList.add('memory-entry');
    card.style.setProperty('--entry-rotate', rotate + 'deg');
    card.style.animationDelay = (i * 0.05) + 's';

    const name = document.createElement('div');
    name.classList.add('entry-name');
    name.textContent = entry.name || 'With Love';

    const msg = document.createElement('p');
    msg.classList.add('entry-message');
    msg.textContent = entry.message;

    card.appendChild(name);
    card.appendChild(msg);

    return card;
  }

  function showSavedFeedback() {
    clearTimeout(savedLabelTimer);
    saveBtn.classList.remove('saved');
    void saveBtn.offsetWidth;
    saveBtn.classList.add('saved');
    if (labelSpan) labelSpan.textContent = 'Sealed in Keepsake';
    savedLabelTimer = setTimeout(() => {
      saveBtn.classList.remove('saved');
      if (labelSpan) labelSpan.textContent = DEFAULT_SAVE_LABEL;
    }, 2000);
  }

  function completeSave(entries) {
    nameInput.value = '';
    textarea.value  = '';
    textarea.style.height = '';

    burstKeepsakeSparkles();
    showSavedFeedback();
    renderEntries(entries);

    setTimeout(() => {
      const first = entriesEl.firstElementChild;
      if (first) first.scrollIntoView({ block: 'nearest' });
    }, 120);
  }

  // ── Load notes from server API (with local fallback when no DB is configured) ──
  async function loadNotes() {
    if (storageMode === 'local') {
      cachedNotes = [...loadLocalEntries()].reverse();
      renderEntries(cachedNotes);
      return;
    }

    if (!cachedNotes.length) {
      renderEntries([], 'Opening our keepsake notes...');
    }

    try {
      const res = await fetch('/api/notes', { cache: 'no-store' });
      if (res.status === 404) {
        storageMode = 'local';
        cachedNotes = [...loadLocalEntries()].reverse();
        renderEntries(cachedNotes);
        return;
      }

      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        storageMode = 'remote-error';
        renderEntries(cachedNotes, 'Unable to load shared notes right now — please refresh in a moment.');
        return;
      }

      if (data.storage === 'postgres') {
        storageMode = 'postgres';
        cachedNotes = Array.isArray(data.notes) ? data.notes : [];
        renderEntries(cachedNotes);
        return;
      }

      storageMode = 'local';
      cachedNotes = [...loadLocalEntries()].reverse();
      renderEntries(cachedNotes);
    } catch {
      storageMode = 'remote-error';
      renderEntries(cachedNotes, 'Unable to reach our shared keepsake right now — please check your connection and refresh.');
    }
  }

  async function refreshRemoteNotes() {
    if (document.visibilityState !== 'visible' || storageMode !== 'postgres' || isSaving) return;
    try {
      const res = await fetch('/api/notes', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data || data.storage !== 'postgres' || !Array.isArray(data.notes)) return;

      const changed = data.notes.length !== cachedNotes.length ||
        data.notes.some((note, idx) => note.id !== cachedNotes[idx]?.id);
      if (changed) {
        cachedNotes = data.notes;
        renderEntries(cachedNotes);
      }
    } catch {
      // Quietly ignore transient background refresh errors.
    }
  }

  let initialLoadPromise = null;

  // ── Handle save ──
  async function handleSave() {
    if (isSaving) return;
    textarea.setCustomValidity('');

    const name    = nameInput.value.trim();
    const message = textarea.value.trim();

    if (!message) {
      textarea.style.boxShadow = 'inset 0 -2px 0 rgba(155, 124, 184, 0.65)';
      textarea.placeholder = 'Write a brief note before sealing...';
      setTimeout(() => {
        textarea.style.boxShadow = '';
        textarea.placeholder = 'Write something from the heart...';
      }, 2000);
      return;
    }

    if (storageMode === 'pending') {
      await initialLoadPromise;
    }

    if (storageMode === 'local') {
      const entries = loadLocalEntries();
      entries.push({
        id: 'note-' + Date.now(),
        name: name || 'With Love',
        message,
        timestamp: Date.now()
      });
      try {
        saveLocalEntries(entries);
      } catch {
        textarea.setCustomValidity('Your browser could not save this note. Your draft is still here.');
        textarea.reportValidity();
        return;
      }

      cachedNotes = [...entries].reverse();
      completeSave(cachedNotes);
      return;
    }

    isSaving = true;
    saveBtn.disabled = true;
    clearTimeout(savedLabelTimer);
    saveBtn.classList.remove('saved');
    if (labelSpan) labelSpan.textContent = 'Sealing...';

    try {
      const res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, message })
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.note) {
        textarea.setCustomValidity(
          data?.error || 'Could not save this note right now. Your draft is still here.'
        );
        textarea.reportValidity();
        return;
      }

      storageMode = 'postgres';
      cachedNotes = [
        data.note,
        ...cachedNotes.filter(entry => entry.id !== data.note.id)
      ];
      completeSave(cachedNotes);
    } catch {
      textarea.setCustomValidity('Could not reach the server to save this note. Your draft is still here.');
      textarea.reportValidity();
    } finally {
      isSaving = false;
      saveBtn.disabled = false;
      if (!saveBtn.classList.contains('saved') && labelSpan) {
        labelSpan.textContent = DEFAULT_SAVE_LABEL;
      }
    }
  }

  // ── Auto-grow textarea aligned to 32px baseline grid ──
  function autoGrow() {
    textarea.style.height = 'auto';
    const nextRows = Math.max(5, Math.ceil(textarea.scrollHeight / 32));
    textarea.style.height = (nextRows * 32) + 'px';
  }

  // ── Events ──
  saveBtn.addEventListener('click', handleSave);

  const waxCrest   = document.getElementById('letterWaxCrest');
  const letterCard = document.querySelector('.sealed-letter-card');
  const letterText = document.getElementById('letterInnerFrame');

  function triggerUnseal() {
    if (!letterCard || !letterText) return;
    const opened = letterCard.classList.toggle('is-unsealed');
    letterCard.classList.toggle('is-sealed', !opened);
    letterText.hidden = !opened;
    waxCrest.setAttribute('aria-expanded', String(opened));
    waxCrest.title = opened ? 'Reseal love letter' : 'Unseal love letter';
    waxCrest.setAttribute('aria-label', waxCrest.title);
    if (opened) {
      burstKeepsakeSparkles(waxCrest);
      if (typeof playPaperRustle === 'function') {
        playPaperRustle(1.0);
      }
    }
  }

  if (waxCrest) {
    waxCrest.addEventListener('click', triggerUnseal);
  }

  textarea.addEventListener('input', () => {
    textarea.setCustomValidity('');
    if (textarea.value.length > MAX_CHARS) {
      textarea.value = textarea.value.slice(0, MAX_CHARS);
    }
    autoGrow();
  });

  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      textarea.focus();
    }
  });

  document.addEventListener('visibilitychange', refreshRemoteNotes);

  // ── Init ──
  initialLoadPromise = loadNotes();
  initBouquet();
  initBouquetViewer();

  function initBouquet() {
    const bouquetPage = document.getElementById('bouquet');
    const bouquet = document.querySelector('.keepsake-bouquet');
    if (bouquetPage && 'IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        bouquetPage.classList.toggle('is-bouquet-visible', Boolean(entries[0]?.isIntersecting));
      }, { rootMargin: '120px 0px' }).observe(bouquetPage);
    } else if (bouquetPage) {
      bouquetPage.classList.add('is-bouquet-visible');
    }

    if (!bouquet || !window.IntersectionObserver || !window.matchMedia ||
        !window.CSS?.supports('animation-name', 'bouquet-open')) return;

    const visitKey = 'mf_rose_bouquet_seen';
    try {
      if (sessionStorage.getItem(visitKey)) return;
    } catch {
      // The observer still limits the reveal to once on this page.
    }

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!motion.matches) bouquet.dataset.reveal = 'waiting';
    bouquet.addEventListener('animationend', function finishReveal(event) {
      if (event.animationName !== 'bouquet-open') return;
      delete bouquet.dataset.reveal;
      bouquet.removeEventListener('animationend', finishReveal);
    });
    motion.addEventListener?.('change', () => {
      delete bouquet.dataset.reveal;
    }, { once: true });

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.intersectionRatio >= 0.5)) return;
      observer.disconnect();
      if (bouquet.dataset.reveal === 'waiting' && !motion.matches) {
        bouquet.dataset.reveal = 'opening';
      }
      try {
        sessionStorage.setItem(visitKey, '1');
      } catch {
        // Other visits can replay the reveal when storage is unavailable.
      }
    }, { threshold: 0.5 });
    observer.observe(bouquet);
  }

  function initBouquetViewer() {
    const viewer = document.getElementById('bouquetViewer');
    const trigger = document.querySelector('.bouquet-trigger');
    if (!trigger || !viewer?.showModal) return;

    const motionBtn = viewer.querySelector('.bouquet-motion');

    trigger.hidden = false;
    trigger.addEventListener('click', () => viewer.showModal());
    motionBtn.addEventListener('click', () => {
      const paused = document.documentElement.classList.toggle('bouquet-still');
      motionBtn.textContent = paused ? 'Resume sway' : 'Pause sway';
    });

    viewer.querySelector('.bouquet-close').addEventListener('click', () => viewer.close());
    viewer.addEventListener('close', () => trigger.focus({ preventScroll: true }));
  }

})();
