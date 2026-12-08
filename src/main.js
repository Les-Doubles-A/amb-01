/**
 * AMB · 01 — Interactive Orchestrator (Performance-Tuned)
 * Zero-layout-thrash scroll & cursor loops, delegated events,
 * real GLB preloader progress, and clean DOM lifecycle.
 */
import { Scene3D } from './scene3d.js';
import { sound } from './audio.js';

const canvas = document.getElementById('stage-3d');
const preloader = document.getElementById('preloader');
const preloaderFill = document.getElementById('preloader-fill');

function setPreloaderProgress(ratio) {
  if (preloaderFill) {
    const clamped = Math.max(0.18, Math.min(1, ratio));
    preloaderFill.style.transform = `scaleX(${clamped})`;
  }
}

const stage = new Scene3D(
  canvas,
  () => {
    setPreloaderProgress(1);
    setTimeout(() => {
      if (!preloader) return;
      preloader.classList.add('is-done');
      preloader.setAttribute('aria-hidden', 'true');
      // Remove preloader curtain from DOM after fade-out to free compositor layer
      preloader.addEventListener('transitionend', () => preloader.remove(), { once: true });
      setTimeout(() => preloader?.remove(), 950);
    }, 180);
  },
  (ratio) => {
    setPreloaderProgress(0.2 + ratio * 0.78);
  }
);

window.__AMB_STAGE__ = stage;
window.__AMB_SOUND__ = sound;

// ---------------------------------------------------------------------------
// 1. Sound Toggle & Delegated Tactile Hover Acoustics
// ---------------------------------------------------------------------------
const soundBtn = document.getElementById('sound-toggle');
const soundLabel = document.getElementById('sound-label');
const heroSoundBtn = document.getElementById('hero-sound-btn');

async function setSoundState(force = null) {
  const on = await sound.toggle(force);
  soundBtn.classList.toggle('is-on', on);
  soundBtn.setAttribute('aria-pressed', String(on));
  soundLabel.textContent = on ? 'Sonido ON' : 'Sonido';
  if (heroSoundBtn) {
    heroSoundBtn.textContent = on ? 'Audio del estudio activo' : 'Activar audio del estudio';
  }
}

soundBtn.addEventListener('click', () => setSoundState());
heroSoundBtn?.addEventListener('click', () => setSoundState(true));

// Single delegated hover sound listener (replaces ~35+ individual mouseenter listeners)
const SOUND_HOVER_SEL = 'button, a, .swatch-card, .ledger-row';
let lastHoveredSoundEl = null;
document.addEventListener(
  'pointerover',
  (e) => {
    if (!sound.enabled || e.pointerType !== 'mouse') return;
    const el = e.target.closest(SOUND_HOVER_SEL);
    if (el && el !== lastHoveredSoundEl) {
      lastHoveredSoundEl = el;
      sound.playHoverTick(0.95 + Math.random() * 0.14);
    }
  },
  { passive: true }
);
document.addEventListener(
  'pointerout',
  (e) => {
    if (!lastHoveredSoundEl) return;
    const next = e.relatedTarget?.closest?.(SOUND_HOVER_SEL);
    if (next !== lastHoveredSoundEl) lastHoveredSoundEl = null;
  },
  { passive: true }
);

// ---------------------------------------------------------------------------
// 2. Scroll-Choreographed 3D Chapters + GPU Scroll Rail + One-Shot Reveals
// ---------------------------------------------------------------------------
const chapters = Array.from(document.querySelectorAll('.chapter'));
const chapterIndexMap = new Map(chapters.map((c, idx) => [c.dataset.preset, idx]));
const navLinks = Array.from(document.querySelectorAll('.nav-links a'));
const dockBtns = Array.from(document.querySelectorAll('.dock-btn'));
const scrollFill = document.getElementById('scroll-progress');
let activePreset = 'inicio';

function setActiveUI(preset) {
  for (let i = 0; i < navLinks.length; i++) {
    navLinks[i].classList.toggle('active', navLinks[i].dataset.chapter === preset);
  }
  for (let i = 0; i < dockBtns.length; i++) {
    dockBtns[i].classList.toggle('active', dockBtns[i].dataset.jump === preset);
  }
}

const chapterObserver = new IntersectionObserver(
  (entries) => {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry.isIntersecting) continue;
      const preset = entry.target.dataset.preset;
      if (preset && preset !== activePreset) {
        const prevIdx = chapterIndexMap.get(activePreset) ?? 0;
        const nextIdx = chapterIndexMap.get(preset) ?? 0;
        activePreset = preset;
        stage.setPreset(preset);
        setActiveUI(preset);
        sound.playTransitionWhoosh(nextIdx >= prevIdx ? 1 : -1);

        if (!stage.manualExplode) {
          updateExplodeButtons(preset === 'arquitectura');
        }
      }
    }
  },
  { threshold: 0.45 }
);
chapters.forEach((sec) => chapterObserver.observe(sec));

const revealObserver = new IntersectionObserver(
  (entries) => {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        revealObserver.unobserve(e.target); // Stop observing once revealed
      }
    }
  },
  { threshold: 0.18 }
);
document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

// Cached maxScroll + rAF-coalesced GPU scaleX (zero layout thrash on scroll)
let maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
let scrollRaf = 0;

function updateMaxScroll() {
  maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}

function renderScrollProgress() {
  scrollRaf = 0;
  if (!scrollFill) return;
  const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
  scrollFill.style.transform = `scaleX(${ratio})`;
}

window.addEventListener(
  'scroll',
  () => {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(renderScrollProgress);
  },
  { passive: true }
);
window.addEventListener('resize', updateMaxScroll, { passive: true });
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(updateMaxScroll).observe(document.body);
}

// ---------------------------------------------------------------------------
// 3. Interactive 3D Controls (Dock, Free 360° Orbit, Explode, Solo Hardware)
// ---------------------------------------------------------------------------
const dockExplode = document.getElementById('dock-explode');
const archExplode = document.getElementById('arch-explode-btn');
const dockHardware = document.getElementById('dock-hardware');
const archHardware = document.getElementById('arch-hardware-btn');
const dockOrbit = document.getElementById('dock-orbit');
const orbitHint = document.getElementById('orbit-hint');
const exitOrbitBtn = document.getElementById('exit-orbit-btn');
const heroExplore360 = document.getElementById('hero-explore-360');
const buyInspectBtn = document.getElementById('buy-inspect-btn');

let explodeOn = false;
let hardwareOn = false;
let orbitOn = false;

function updateExplodeButtons(state) {
  explodeOn = state;
  dockExplode.classList.toggle('active', state);
  dockExplode.setAttribute('aria-pressed', String(state));
  if (archExplode) {
    archExplode.classList.toggle('active', state);
    archExplode.setAttribute('aria-pressed', String(state));
    archExplode.textContent = state ? 'Despiece 3D activo' : 'Activar despiece 3D';
  }
}

function toggleExplode() {
  const next = !explodeOn;
  updateExplodeButtons(next);
  stage.setExplode(next);
  sound.playExplodeServo(next);
}

function toggleHardware() {
  hardwareOn = !hardwareOn;
  stage.setHardwareOnly(hardwareOn);
  dockHardware.classList.toggle('active', hardwareOn);
  dockHardware.setAttribute('aria-pressed', String(hardwareOn));
  if (archHardware) {
    archHardware.classList.toggle('active', hardwareOn);
    archHardware.setAttribute('aria-pressed', String(hardwareOn));
    archHardware.textContent = hardwareOn ? 'Mostrar busto' : 'Solo hardware';
  }
  sound.playClick('chrome');
}

function setOrbitMode(enabled) {
  orbitOn = enabled;
  stage.setFreeMode(enabled);
  document.body.classList.toggle('is-orbit-mode', enabled);
  dockOrbit.classList.toggle('active', enabled);
  dockOrbit.setAttribute('aria-pressed', String(enabled));
  orbitHint.classList.toggle('is-visible', enabled);
  sound.playClick(enabled ? 'cyan' : 'chrome');
}

dockExplode.addEventListener('click', toggleExplode);
archExplode?.addEventListener('click', toggleExplode);
dockHardware.addEventListener('click', toggleHardware);
archHardware?.addEventListener('click', toggleHardware);
dockOrbit.addEventListener('click', () => setOrbitMode(!orbitOn));
exitOrbitBtn.addEventListener('click', () => setOrbitMode(false));
heroExplore360?.addEventListener('click', () => setOrbitMode(true));
buyInspectBtn?.addEventListener('click', () => setOrbitMode(true));

dockBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.jump;
    if (orbitOn) setOrbitMode(false);
    const sec = document.getElementById(id);
    if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    sound.playClick('chrome');
  });
});

// ---------------------------------------------------------------------------
// 4. Amber Optical Vision Filter & Neural Chip Pulse & Material Swatches
// ---------------------------------------------------------------------------
const amberToggle = document.getElementById('amber-vision-toggle');
const amberLabel = document.getElementById('amber-vision-label');
const amberOverlay = document.getElementById('amber-filter-overlay');
let amberActive = false;

amberToggle?.addEventListener('click', () => {
  amberActive = !amberActive;
  amberOverlay.classList.toggle('is-active', amberActive);
  amberToggle.classList.toggle('active', amberActive);
  amberToggle.setAttribute('aria-pressed', String(amberActive));
  amberLabel.textContent = amberActive ? 'Desactivar filtro ámbar' : 'Probar filtro óptico ámbar';
  sound.playClick('amber');
});

const pulseBtn = document.getElementById('neural-pulse-btn');
pulseBtn?.addEventListener('click', () => {
  stage.triggerNeuralPulse();
  sound.playNeuralPulse();
});

const swatchCards = Array.from(document.querySelectorAll('.swatch-card'));
swatchCards.forEach((card) => {
  card.addEventListener('click', () => {
    const key = card.dataset.swatch;
    for (let i = 0; i < swatchCards.length; i++) {
      swatchCards[i].classList.toggle('active', swatchCards[i] === card);
    }
    stage.spotlightMaterial(key);
    sound.playClick(key);
  });
});

// ---------------------------------------------------------------------------
// 5. Luxury Reservation / Checkout Drawer (1.000 €)
// ---------------------------------------------------------------------------
const drawer = document.getElementById('checkout-drawer');
const backdrop = document.getElementById('checkout-backdrop');
const closeBtn = document.getElementById('close-checkout');
const doneBtn = document.getElementById('done-checkout');
const checkoutForm = document.getElementById('checkout-form');
const checkoutBody = document.getElementById('checkout-body');
const checkoutSuccess = document.getElementById('checkout-success');
const successSummary = document.getElementById('success-summary');
const receiptCode = document.getElementById('receipt-code');

let selectedSide = 'Izquierdo (Estándar)';
let selectedLens = 'Neutra 0.0';

function openCheckout() {
  if (orbitOn) setOrbitMode(false);
  drawer.classList.add('is-open');
  backdrop.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  backdrop.setAttribute('aria-hidden', 'false');
  checkoutBody.hidden = false;
  checkoutSuccess.hidden = true;
  sound.playClick('amber');
}

function closeCheckout() {
  drawer.classList.remove('is-open');
  backdrop.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  backdrop.setAttribute('aria-hidden', 'true');
  sound.playHoverTick(0.8);
}

document.querySelectorAll('[data-open-checkout]').forEach((b) => {
  b.addEventListener('click', openCheckout);
});
closeBtn.addEventListener('click', closeCheckout);
doneBtn.addEventListener('click', closeCheckout);
backdrop.addEventListener('click', closeCheckout);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (keynoteModal?.classList.contains('is-open')) closeKeynote();
    else if (drawer.classList.contains('is-open')) closeCheckout();
    else if (orbitOn) setOrbitMode(false);
  }
});

// Keynote 3D Video Cinema Modal
const keynoteModal = document.getElementById('keynote-modal');
const keynoteVideo = document.getElementById('keynote-video');
const openKeynoteBtn = document.getElementById('open-keynote-btn');
const closeKeynoteBtn = document.getElementById('close-keynote-btn');

function openKeynote() {
  if (!keynoteModal) return;
  if (orbitOn) setOrbitMode(false);
  keynoteModal.classList.add('is-open');
  keynoteModal.setAttribute('aria-hidden', 'false');
  keynoteVideo?.play?.().catch(() => {});
  sound.playClick('amber');
}

function closeKeynote() {
  if (!keynoteModal) return;
  keynoteModal.classList.remove('is-open');
  keynoteModal.setAttribute('aria-hidden', 'true');
  if (keynoteVideo) keynoteVideo.pause();
  sound.playHoverTick(0.8);
}

openKeynoteBtn?.addEventListener('click', openKeynote);
closeKeynoteBtn?.addEventListener('click', closeKeynote);
keynoteModal?.addEventListener('click', (e) => {
  if (e.target === keynoteModal) closeKeynote();
});

const sideBtns = Array.from(document.querySelectorAll('[data-side]'));
sideBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    sideBtns.forEach((b) => b.classList.toggle('active', b === btn));
    selectedSide = btn.dataset.side;
    sound.playClick('chrome');
  });
});

const lensBtns = Array.from(document.querySelectorAll('[data-lens]'));
lensBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    lensBtns.forEach((b) => b.classList.toggle('active', b === btn));
    selectedLens = btn.dataset.lens;
    sound.playClick('amber');
  });
});

checkoutForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = document.getElementById('buyer-name').value.trim() || 'Cliente';
  const city = document.getElementById('buyer-city').value.trim() || 'España';
  const eng = document.getElementById('engraving-input').value.trim();
  const num = String(Math.floor(100 + Math.random() * 390)).padStart(4, '0');
  receiptCode.textContent = `#AMB-01-${num}`;
  successSummary.textContent = `Gracias, ${name}. Configuración: implante ${selectedSide.toLowerCase()}, óptica ${selectedLens.toLowerCase()}${eng ? `, grabado «${eng}»` : ''}. Envío prioritario a ${city}.`;
  checkoutBody.hidden = true;
  checkoutSuccess.hidden = false;
  stage.triggerNeuralPulse();
  sound.playReserveConfirm();
});
