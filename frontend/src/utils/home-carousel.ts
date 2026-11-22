export function initializeHomeCarousel(bannerEl: HTMLElement) {
  const slides = bannerEl.querySelectorAll('.banner-slide');
  let currentSlide = 0;
  let bannerTimer: ReturnType<typeof setInterval> | null = null;
  const bannerMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const bannerHover = window.matchMedia('(hover: hover)');
  const pauseButton = bannerEl.querySelector<HTMLButtonElement>('#campaignPause');
  let userPaused = false;

  function showSlide(index: number) {
    if (!slides.length) return;
    const nextIndex = (index + slides.length) % slides.length;
    if (nextIndex === currentSlide) return;
    const previous = slides[currentSlide];
    previous.classList.remove('active');
    previous.setAttribute('aria-hidden', 'true');
    previous.setAttribute('inert', '');
    currentSlide = nextIndex;
    bannerEl.classList.add('has-switched');
    slides[currentSlide]?.classList.add('active');
    slides[currentSlide]?.removeAttribute('inert');
    slides[currentSlide]?.removeAttribute('aria-hidden');
    bannerEl.querySelectorAll('[data-banner-index]').forEach((button, i) => button.setAttribute('aria-pressed', String(i === currentSlide)));
  }

  function nextSlide() {
    showSlide(currentSlide + 1);
  }

  function startAutoPlay() {
    stopAutoPlay();
    if (!userPaused && !document.hidden && !bannerMotion.matches && slides.length > 1 &&
        !bannerEl.contains(document.activeElement) &&
        !(bannerHover.matches && bannerEl.matches(':hover'))) {
      bannerTimer = setInterval(nextSlide, 5000);
    }
  }

  function stopAutoPlay() {
    if (bannerTimer !== null) clearInterval(bannerTimer);
    bannerTimer = null;
  }

  bannerEl.addEventListener('mouseenter', stopAutoPlay);
  bannerEl.addEventListener('mouseleave', startAutoPlay);
  bannerEl.addEventListener('focusin', stopAutoPlay);
  bannerEl.addEventListener('focusout', () => queueMicrotask(startAutoPlay));
  bannerEl.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault(); stopAutoPlay(); showSlide(currentSlide + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  bannerEl.querySelectorAll<HTMLButtonElement>('[data-banner-index]').forEach(button => button.addEventListener('click', () => { stopAutoPlay(); showSlide(Number(button.dataset.bannerIndex)); }));
  function updatePauseButton() {
    if (pauseButton) pauseButton.hidden = bannerMotion.matches || slides.length < 2;
    startAutoPlay();
  }

  pauseButton?.addEventListener('click', () => {
    userPaused = !userPaused;
    pauseButton.textContent = userPaused ? 'Play highlights' : 'Pause highlights';
    startAutoPlay();
  });
  bannerMotion.addEventListener('change', updatePauseButton);
  document.addEventListener('visibilitychange', startAutoPlay);
  updatePauseButton();
}
