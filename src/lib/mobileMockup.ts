// Only the review page loads these styles and controls. The iframe renders the
// actual routes so the recipe data, search, timers and planner stay interactive.
import styles from '../styles/mobileMockup.css?inline';
import { withBase } from '../utils/withBase';

const frame = document.querySelector('iframe')!;
const page = document.querySelector<HTMLSelectElement>('#page')!;
const width = document.querySelector<HTMLSelectElement>('#width')!;
const defaults: Record<string,string> = {
  version: 'new', nav: 'menu', recipe: 'tabs', home: 'cover', cards: 'grid', planner: 'inline',
};
const choices = { ...defaults };
const groups = document.querySelectorAll<HTMLElement>('[data-key]');
const start = withBase('/recipes/carnitas');

function resize() {
  frame.style.setProperty('--width', width.value + 'px');
  frame.style.setProperty('--height', ({320:568, 375:667, 390:844, 430:932} as Record<string,number>)[width.value] + 'px');
}
width.value = '390';
width.onchange = resize;
page.onchange = () => { frame.src = page.value; };

function render() {
  const doc = frame.contentDocument;
  if (!doc?.querySelector('.header-inner')) return;
  const root = doc.documentElement;
  const proposed = choices.version === 'new';
  let sheet = doc.querySelector<HTMLStyleElement>('#preview-styles');
  if (!sheet) {
    sheet = doc.createElement('style');
    sheet.id = 'preview-styles';
    sheet.textContent = styles;
    doc.head.append(sheet);
  }
  const mobile = doc.querySelector<HTMLLinkElement>('#mobile-layout');
  if (mobile) mobile.disabled = !proposed;
  sheet.disabled = !proposed;
  Object.assign(root.dataset, choices);
  const active = doc.querySelector('.rp-columns') ? 'recipe'
    : doc.querySelector('.hm-cover-hero') ? 'home'
    : doc.querySelector('.cpi-collection,.recipe-grid') ? 'cards'
    : doc.querySelector('.mp-week') ? 'planner' : '';
  for (const group of groups) {
    const key = group.dataset.key!;
    group.hidden = key !== 'version' && key !== 'nav' && key !== active;
    const disabled = key !== 'version' && !proposed;
    group.setAttribute('aria-disabled', String(disabled));
    for (const button of group.querySelectorAll('button')) {
      button.disabled = disabled;
      button.setAttribute('aria-pressed', String(choices[key] === button.value));
    }
  }
}

function syncPage() {
  const doc = frame.contentDocument!;
  const path = doc.location.pathname.replace(/\/$/, '');
  page.querySelector('[data-extra]')?.remove();
  const option = Array.from(page.options).find(o => o.value.replace(/\/$/, '') === path);
  if (!option) {
    const current = new Option(doc.title.split(' — ')[0], path);
    current.dataset.extra = '';
    page.add(current);
  }
  page.value = option?.value ?? path;
  render();
}

frame.onload = () => {
  const doc = frame.contentDocument;
  if (!doc) return;
  doc.addEventListener('astro:after-swap', syncPage);
  syncPage();
};
for (const group of groups) {
  const key = group.dataset.key!;
  for (const button of group.querySelectorAll('button')) {
    button.onclick = () => {
      choices[key] = button.value;
      render();
      const doc = frame.contentDocument!;
      if (key === 'recipe') {
        doc.querySelector('.rp-cooking')?.scrollIntoView({block:'start'});
      }
      if (key === 'home') frame.contentWindow?.scrollTo(0,0);
      if (key === 'version') frame.contentWindow?.scrollTo(0,frame.contentWindow.scrollY);
    };
  }
}
document.querySelector<HTMLButtonElement>('#reset')!.onclick = () => {
  Object.assign(choices, defaults);
  width.value = '390';
  resize();
  frame.src = start;
};
resize();
frame.src = start;
