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
      preloader.addEventListener('transitionend', () => preloader.remove(), { once: true });
      setTimeout(() => preloader?.remove(), 900);
    }, 150);
  },
  (ratio) => setPreloaderProgress(0.2 + ratio * 0.78)
);

window.__AMB_STAGE__ = stage;
window.__AMB_SOUND__ = sound;

// 1. Sound toggle (minimal tactile clicks only)
const soundBtn = document.getElementById('sound-toggle');
soundBtn?.addEventListener('click', async () => {
  const on = await sound.toggle();
  soundBtn.classList.toggle('is-on', on);
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.textContent = on ? 'Sonido activo' : 'Sonido';
});

// 2. Scroll chapter observer + left rail sync
const sections = Array.from(document.querySelectorAll('.stage-section'));
const railLinks = Array.from(document.querySelectorAll('.chapter-rail a'));
let activePreset = 'inicio';

function syncRail(preset) {
  for (const link of railLinks) {
    link.classList.toggle('active', link.dataset.chapter === preset);
  }
}

const chapterObserver = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const preset = entry.target.dataset.preset;
      if (preset && preset !== activePreset) {
        activePreset = preset;
        stage.setPreset(preset);
        syncRail(preset);
        if (!stage.manualExplode) {
          updateExplodeUI(preset === 'arquitectura');
        }
      }
    }
  },
  { threshold: 0.45 }
);
sections.forEach((sec) => chapterObserver.observe(sec));

const revealObserver = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        revealObserver.unobserve(e.target);
      }
    }
  },
  { threshold: 0.16 }
);
document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

// 3. Free 360° orbit, explode & hardware-only toggles
const toggleOrbitBtn = document.getElementById('toggle-orbit-btn');
const heroExplore360 = document.getElementById('hero-explore-360');
const closingInspectBtn = document.getElementById('closing-inspect-btn');
const orbitHint = document.getElementById('orbit-hint');
const exitOrbitBtn = document.getElementById('exit-orbit-btn');
const archExplodeBtn = document.getElementById('arch-explode-btn');
const archHardwareBtn = document.getElementById('arch-hardware-btn');
const chipHardwareBtn = document.getElementById('chip-hardware-btn');

let orbitOn = false;
let explodeOn = false;
let hardwareOn = false;

function setOrbitMode(enabled) {
  orbitOn = enabled;
  stage.setFreeMode(enabled);
  document.body.classList.toggle('is-orbit-mode', enabled);
  toggleOrbitBtn?.classList.toggle('is-on', enabled);
  toggleOrbitBtn?.setAttribute('aria-pressed', String(enabled));
  orbitHint?.classList.toggle('is-visible', enabled);
  sound.playClick(enabled ? 'cyan' : 'chrome');
}

function updateExplodeUI(state) {
  explodeOn = state;
  if (archExplodeBtn) {
    archExplodeBtn.classList.toggle('active', state);
    archExplodeBtn.setAttribute('aria-pressed', String(state));
    archExplodeBtn.textContent = state ? 'Despiece abierto' : 'Abrir despiece';
  }
}

function toggleExplode() {
  const next = !explodeOn;
  updateExplodeUI(next);
  stage.setExplode(next);
  sound.playClick('amber');
}

function toggleHardware() {
  hardwareOn = !hardwareOn;
  stage.setHardwareOnly(hardwareOn);
  if (archHardwareBtn) {
    archHardwareBtn.classList.toggle('active', hardwareOn);
    archHardwareBtn.setAttribute('aria-pressed', String(hardwareOn));
    archHardwareBtn.textContent = hardwareOn ? 'Mostrar busto' : 'Solo hardware';
  }
  if (chipHardwareBtn) {
    chipHardwareBtn.setAttribute('aria-pressed', String(hardwareOn));
    chipHardwareBtn.textContent = hardwareOn ? 'Mostrar busto' : 'Ocultar busto';
  }
  sound.playClick('chrome');
}

toggleOrbitBtn?.addEventListener('click', () => setOrbitMode(!orbitOn));
heroExplore360?.addEventListener('click', () => setOrbitMode(true));
closingInspectBtn?.addEventListener('click', () => setOrbitMode(true));
exitOrbitBtn?.addEventListener('click', () => setOrbitMode(false));
archExplodeBtn?.addEventListener('click', toggleExplode);
archHardwareBtn?.addEventListener('click', toggleHardware);
chipHardwareBtn?.addEventListener('click', toggleHardware);

// 4. Wavelength Lens Switcher (Monóculo section)
const lensOverlay = document.getElementById('lens-overlay');
const lensBtns = Array.from(document.querySelectorAll('[data-lens-mode]'));

function applyLensMode(mode, withOverlay = true) {
  for (const btn of lensBtns) {
    btn.classList.toggle('active', btn.dataset.lensMode === mode);
  }
  stage.setLensMode(mode);
  if (lensOverlay) {
    lensOverlay.className = 'lens-overlay';
    if (withOverlay && mode !== 'off') {
      lensOverlay.classList.add(`mode-${mode}`);
    }
  }
}

lensBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.lensMode;
    applyLensMode(mode, mode !== 'off');
    sound.playClick(mode === 'off' ? 'chrome' : mode);
  });
});

// 5. Microchip Pulse & Material Swatches
document.getElementById('neural-pulse-btn')?.addEventListener('click', () => {
  stage.triggerNeuralPulse();
  sound.playPulse();
});

const matBtns = Array.from(document.querySelectorAll('.mat-btn'));
matBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.swatch;
    matBtns.forEach((b) => b.classList.toggle('active', b === btn));
    stage.spotlightMaterial(key);
    sound.playClick(key);
  });
});

// 6. Inline Hardware Configurator (no fake checkout)
const sideBtns = Array.from(document.querySelectorAll('[data-side]'));
const lensChoiceBtns = Array.from(document.querySelectorAll('[data-lens-choice]'));
const engravingInput = document.getElementById('engraving-input');
const configSummary = document.getElementById('config-summary');

let selectedSide = 'Izquierdo';
let selectedLensChoice = 'Ámbar (luz azul)';

function updateConfigSummary() {
  if (!configSummary) return;
  const eng = engravingInput?.value.trim();
  const engPart = eng ? `, grabado «${eng}»` : '';
  configSummary.textContent = `Configuración actual: AMB-01 lado ${selectedSide.toLowerCase()}, lente ${selectedLensChoice.toLowerCase()}${engPart}. A partir de 1.000 €.`;
}

sideBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    sideBtns.forEach((b) => b.classList.toggle('active', b === btn));
    selectedSide = btn.dataset.side;
    updateConfigSummary();
    sound.playClick('chrome');
  });
});

lensChoiceBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    lensChoiceBtns.forEach((b) => b.classList.toggle('active', b === btn));
    selectedLensChoice = btn.dataset.lensChoice;
    updateConfigSummary();
    sound.playClick('amber');
  });
});

engravingInput?.addEventListener('input', updateConfigSummary);

// 7. Keynote Video Modal
const keynoteModal = document.getElementById('keynote-modal');
const keynoteVideo = document.getElementById('keynote-video');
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
  keynoteVideo?.pause?.();
}

document.getElementById('open-keynote-btn')?.addEventListener('click', openKeynote);
document.getElementById('hero-video-btn')?.addEventListener('click', openKeynote);
document.getElementById('closing-video-btn')?.addEventListener('click', openKeynote);
closeKeynoteBtn?.addEventListener('click', closeKeynote);
keynoteModal?.addEventListener('click', (e) => {
  if (e.target === keynoteModal) closeKeynote();
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (keynoteModal?.classList.contains('is-open')) closeKeynote();
    else if (orbitOn) setOrbitMode(false);
  }
});
