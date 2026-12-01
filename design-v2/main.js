const menuToggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('#primary-nav');

const intro = document.querySelector('#intro-screen');
const introPercent = document.querySelector('#intro-percent');
const introProgress = document.querySelector('.intro-loader i');
const skipIntro = document.querySelector('#skip-intro');
let introTimer;
let introExitTimer;

const finishIntro = () => {
  if (!intro || intro.classList.contains('is-hidden')) return;
  window.clearInterval(introTimer);
  window.clearTimeout(introExitTimer);
  intro.classList.add('is-leaving');
  document.body.classList.remove('intro-playing');
  window.setTimeout(() => intro.classList.add('is-hidden'), 750);
};

const playIntro = () => {
  if (!intro) return;
  intro.classList.remove('is-hidden', 'is-leaving');
  document.body.classList.add('intro-playing');
  let progress = 0;
  introPercent && (introPercent.textContent = '00%');
  if (introProgress) introProgress.style.width = '0%';
  introTimer = window.setInterval(() => {
    progress = Math.min(progress + 2, 100);
    if (introPercent) introPercent.textContent = `${String(progress).padStart(2, '0')}%`;
    if (introProgress) introProgress.style.width = `${progress}%`;
    if (progress >= 100) {
      window.clearInterval(introTimer);
      introExitTimer = window.setTimeout(finishIntro, 220);
    }
  }, 90);
};

if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  intro?.classList.add('is-hidden');
} else {
  playIntro();
}

skipIntro?.addEventListener('click', finishIntro);
intro?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && event.target === intro) finishIntro();
});
document.querySelector('#replay-intro')?.addEventListener('click', (event) => {
  event.preventDefault();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  window.setTimeout(playIntro, 400);
});

menuToggle?.addEventListener('click', () => {
  const open = menuToggle.getAttribute('aria-expanded') !== 'true';
  menuToggle.setAttribute('aria-expanded', String(open));
  nav?.classList.toggle('is-open', open);
});

nav?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    menuToggle?.setAttribute('aria-expanded', 'false');
    nav.classList.remove('is-open');
  });
});

const themeCord = document.querySelector('#theme-cord');
let ignoreCordClick = false;
const toggleTheme = () => {
  document.body.classList.toggle('night-mode');
  themeCord?.setAttribute('aria-label', document.body.classList.contains('night-mode') ? 'Switch to light mode' : 'Switch to dark mode');
};
themeCord?.addEventListener('click', () => {
  if (ignoreCordClick) return;
  toggleTheme();
});
themeCord?.addEventListener('pointerdown', (event) => {
  themeCord.setPointerCapture(event.pointerId);
  themeCord.classList.add('is-pulled');
});
themeCord?.addEventListener('pointerup', () => {
  if (themeCord.classList.contains('is-pulled')) {
    toggleTheme();
    ignoreCordClick = true;
    window.setTimeout(() => { ignoreCordClick = false; }, 120);
  }
  themeCord.classList.remove('is-pulled');
});
themeCord?.addEventListener('pointercancel', () => themeCord.classList.remove('is-pulled'));

const chapters = [
  {
    category: 'THE INVITATION',
    title: 'A question can<br />change <em>everything.</em>',
    description: 'Somewhere between “what if?” and “why not?”, a new idea takes shape. This is where your VAYUTHON story begins.',
    link: 'Explore open innovation', href: '#build', symbol: '?', labelA: 'FIND A QUESTION', labelB: 'MAKE IT REAL', next: '02 — THE BUILD',
  },
  {
    category: 'THE BUILD',
    title: 'Your idea gets<br />its <em>first heartbeat.</em>',
    description: 'Turn a sketch into a prototype. Write the first line, connect the first circuit, test the first version. Progress starts when you begin.',
    link: 'See what you can build', href: '#build', symbol: '{ }', labelA: 'CODE / CRAFT', labelB: 'TEST / LEARN', next: '03 — THE NIGHT',
  },
  {
    category: 'THE NIGHT',
    title: 'Keep going.<br />The sun can <em>wait.</em>',
    description: 'A full night of making, debugging, teamwork and small wins. Ask a mentor, take a breather, and keep shaping your solution.',
    link: 'Explore the 24-hour sprint', href: '#journey', symbol: '24', labelA: '19 DEC · 9 AM', labelB: '20 DEC · 9 AM', next: '04 — THE REVEAL',
  },
  {
    category: 'THE REVEAL',
    title: 'This is what<br />you made <em>possible.</em>',
    description: 'Put your working build in front of the room. Share what you learned, meet other makers, and see where your idea goes next.',
    link: 'See prizes and recognition', href: '#prizes', symbol: '↗', labelA: 'SHOW THE BUILD', labelB: 'MEET THE WORLD', next: '01 — THE INVITATION',
  },
];

let activeChapter = 0;
let chapterTimer;
const orbit = document.querySelector('#orbit');
const orbitDots = [...document.querySelectorAll('.orbit-dots button')];
const orbitFields = {
  current: document.querySelector('#orbit-current'),
  category: document.querySelector('#orbit-category'),
  title: document.querySelector('#orbit-title'),
  description: document.querySelector('#orbit-description'),
  link: document.querySelector('#orbit-link'),
  symbol: document.querySelector('#orbit-symbol'),
  labelA: document.querySelector('#orbit-label-a'),
  labelB: document.querySelector('#orbit-label-b'),
  hint: document.querySelector('#orbit-next-hint'),
  progress: document.querySelector('#orbit-progress'),
};

function showChapter(index) {
  if (!orbit) return;
  activeChapter = (index + chapters.length) % chapters.length;
  const chapter = chapters[activeChapter];
  orbit.classList.add('is-changing');
  window.clearTimeout(chapterTimer);
  chapterTimer = window.setTimeout(() => {
    if (orbitFields.current) orbitFields.current.textContent = String(activeChapter + 1).padStart(2, '0');
    if (orbitFields.category) orbitFields.category.textContent = chapter.category;
    if (orbitFields.title) orbitFields.title.innerHTML = chapter.title;
    if (orbitFields.description) orbitFields.description.textContent = chapter.description;
    if (orbitFields.link) {
      orbitFields.link.textContent = '';
      orbitFields.link.append(chapter.link, Object.assign(document.createElement('span'), { textContent: '↗' }));
      orbitFields.link.href = chapter.href;
    }
    if (orbitFields.symbol) orbitFields.symbol.textContent = chapter.symbol;
    if (orbitFields.labelA) orbitFields.labelA.textContent = chapter.labelA;
    if (orbitFields.labelB) orbitFields.labelB.textContent = chapter.labelB;
    if (orbitFields.hint) orbitFields.hint.textContent = chapter.next;
    if (orbitFields.progress) orbitFields.progress.style.width = `${((activeChapter + 1) / chapters.length) * 100}%`;
    orbitDots.forEach((dot, dotIndex) => {
      dot.classList.toggle('is-active', dotIndex === activeChapter);
      dot.setAttribute('aria-selected', String(dotIndex === activeChapter));
    });
    orbit.classList.remove('is-changing');
  }, 180);
}

document.querySelector('#orbit-prev')?.addEventListener('click', () => showChapter(activeChapter - 1));
document.querySelector('#orbit-next')?.addEventListener('click', () => showChapter(activeChapter + 1));
orbitDots.forEach((dot, index) => dot.addEventListener('click', () => showChapter(index)));
orbit?.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight') showChapter(activeChapter + 1);
  if (event.key === 'ArrowLeft') showChapter(activeChapter - 1);
});

let lastWheelChapterChange = 0;
let pendingWheelDelta = 0;
orbit?.addEventListener('wheel', (event) => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(event.deltaY) < 24) return;
  const canMoveChapter = (event.deltaY > 0 && activeChapter < chapters.length - 1) || (event.deltaY < 0 && activeChapter > 0);
  if (!canMoveChapter) return;
  event.preventDefault();
  const now = Date.now();
  if (now - lastWheelChapterChange < 560) return;
  pendingWheelDelta += event.deltaY;
  if (Math.abs(pendingWheelDelta) >= 75) {
    showChapter(activeChapter + (pendingWheelDelta > 0 ? 1 : -1));
    pendingWheelDelta = 0;
    lastWheelChapterChange = now;
  }
}, { passive: false });

let touchStartX = 0;
orbit?.addEventListener('touchstart', (event) => { touchStartX = event.changedTouches[0].screenX; }, { passive: true });
orbit?.addEventListener('touchend', (event) => {
  const delta = event.changedTouches[0].screenX - touchStartX;
  if (Math.abs(delta) > 65) showChapter(activeChapter + (delta < 0 ? 1 : -1));
}, { passive: true });

const revealObserver = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.manifesto-grid,.medium-card,.journey-heading,.timeline-item,.journey-note,.prize-copy,.prize-art,.event-card,.pass-card,.quick-details>a,.faq-layout>div').forEach((element, index) => {
  element.classList.add('reveal-on-scroll');
  element.style.setProperty('--reveal-delay', `${Math.min(index % 4, 3) * 75}ms`);
  revealObserver.observe(element);
});

window.addEventListener('scroll', () => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const heroArt = document.querySelector('.hero-art');
  if (!heroArt) return;
  const offset = Math.min(window.scrollY, 480);
  heroArt.style.setProperty('--scroll-shift', `${offset * 0.12}px`);
}, { passive: true });
