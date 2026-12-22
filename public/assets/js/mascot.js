// Integrasi maskot 3D. Fallback SVG tetap dipakai bila WebGL atau aset gagal.
(() => {
  const stage = document.getElementById('sista-mascot');

  if (!stage) {
    return;
  }

  const heroMedia = stage.closest('.hero__media');
  const fallback = heroMedia ? heroMedia.querySelector('.hero__mascot') : null;
  let mascot = null;

  const showFallback = (reason) => {
    if (heroMedia) {
      heroMedia.classList.remove('hero__media--ready');
      heroMedia.classList.add('hero__media--fallback');
    }

    stage.setAttribute('aria-hidden', 'true');

    if (fallback) {
      fallback.removeAttribute('aria-hidden');
    }

    if (mascot) {
      mascot.destroy();
      mascot = null;
    }

    if (reason) {
      console.warn('[SISTA] Maskot 3D diganti fallback SVG:', reason);
    }
  };

  if (!window.THREE || !window.SistaMascot) {
    showFallback('Three.js atau skrip maskot tidak tersedia.');
    return;
  }

  try {
    mascot = window.SistaMascot.mount(stage, {
      base: 'assets/maskot/layers-webp/',
      ext: '.webp',
      fallbackBase: 'assets/maskot/layers/',
      flip: true,
      introDelay: 0.35,
      headroom: 0.2,
      onReady() {
        if (heroMedia) {
          heroMedia.classList.remove('hero__media--fallback');
          heroMedia.classList.add('hero__media--ready');
        }

        stage.removeAttribute('aria-hidden');

        if (fallback) {
          fallback.setAttribute('aria-hidden', 'true');
        }
      },
      onError(error) {
        showFallback(error);
      }
    });
  } catch (error) {
    showFallback(error);
  }
})();
