import { render } from './app.js';
import { eventList, includesDay } from './calendar.js';
import { asDate, byId, dateKey, db, esc, eventById, shift, today } from './data.js';
import { mobileFeed } from './mobile-feed.js';
import { searchReportContext } from './reports.js';
import { settingsEntries } from './settings.js';
import { handlers, isMobile, labels, route } from './state.js';

const $ = (q, r = document) => r.querySelector(q);
const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const glyphs = {
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2',
  logout: 'M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4',
  eye: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  eyeoff: 'M3 3l18 18 M10 5c7-1 12 7 12 7s-1 3-4 5 M6 6c-3 2-4 6-4 6s3 7 10 7c2 0 3 0 5-1',
  panel: 'M3 5h18v14H3z M9 5v14',
  news: 'M4 4h13v16H5a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1z M17 8h4v10a2 2 0 0 1-2 2h-2 M7 8h6 M7 12h6 M7 16h4',
  calendar: 'M4 6h16v14H4z M8 3v6 M16 3v6 M4 11h16 M8 15h2 M14 15h2',
  settings:
    'm10 3 4 0 .7 2.4 2 .9 2.3-.6 1.9 3.4-1.7 1.8v2.3l1.7 1.8-1.9 3.4-2.3-.6-2 .9-.7 2.3h-4l-.7-2.3-2-.9-2.3.6-1.9-3.4 1.7-1.8v-2.3L3.1 9.1 5 5.7l2.3.6 2-.9z M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0 M15 15l5 5',
  filter: 'M3 6h8m4 0h6 M3 12h3m4 0h11 M3 18h12m4 0h2 M11 4v4 M7 10v4 M16 16v4',
  refresh: 'M20 10a8 8 0 1 0-2 8 M20 4v6h-6',
  prev: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  back: 'M20 12H4m7-7-7 7 7 7',
  close: 'm6 6 12 12M18 6 6 18',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
  moon: 'M20 16a9 9 0 0 1-12-12A9 9 0 1 0 20 16z',
  system: 'M3 4h18v13H3z M12 17v3 M8 20h8',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 6v6l4 2',
  ext: 'M14 4h6v6 M20 4l-10 10 M10 5H5v14h14v-5',
  bank: 'm3 9 9-6 9 6z M5 20h14 M7 11v6 M12 11v6 M17 11v6',
  bars: 'M4 20V9h4v11 M10 20V4h4v16 M16 20v-8h4v8',
  file: 'M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5',
  sparkle: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z M20 2v4 M18 4h4',
  link: 'm10 14 4-4 M8 16l-1 1a3.5 3.5 0 0 1-5-5l5-5a3.5 3.5 0 0 1 5 0 M16 8l1-1a3.5 3.5 0 0 1 5 5l-5 5a3.5 3.5 0 0 1-5 0',
  bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20a2.5 2.5 0 0 0 4 0',
  check: 'm4 12 5 5L20 6',
  plus: 'M12 4v16 M4 12h16',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  book: 'M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1z M12 5v15',
  history: 'M4 10a8 8 0 1 1 2 8 M3 4v6h6 M12 7v6l3 2',
  list: 'M8 6h12 M8 12h12 M8 18h12 M3 6h1 M3 12h1 M3 18h1',
  edit: 'm4 16 11-11 4 4L8 20H4z M14 6l4 4',
  layers: 'm12 3 9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  phone: 'M7 2h10v20H7z M11 18h2',
  circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  sort: 'M4 6h16 M4 12h11 M4 18h6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6 M12 7v1',
  arrow: 'M4 12h15 M13 6l6 6-6 6',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c-5 5-5 13 0 18 5-5 5-13 0-18',
  wallet: 'M3 6h17v14H3z M3 6l13-3v3 M15 11h5v4h-5z',
};
const icon = (name, size = 20) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  (glyphs[name] || glyphs.file) +
  '"/></svg>';
const action = (text, fn, cl = 'btn', ic = '') =>
  '<button type="button" class="' +
  cl +
  '" data-do="' +
  esc(fn) +
  '">' +
  (ic ? icon(ic, 18) : '') +
  '<span>' +
  esc(text) +
  '</span></button>';
const ib = (label, fn, ic) =>
  '<button type="button" class="iconbtn" title="' +
  esc(label) +
  '" aria-label="' +
  esc(label) +
  '" data-do="' +
  esc(fn) +
  '">' +
  icon(ic, 19) +
  '</button>';
const badge = (c) => '<span class="category"><i></i>' + esc(c) + '</span>';
const empty = (title, hint = '', ic = 'search') =>
  '<div class="empty">' +
  icon(ic, 29) +
  '<strong>' +
  esc(title) +
  '</strong>' +
  (hint ? '<p>' + esc(hint) + '</p>' : '') +
  '</div>';
const option = (values, current) =>
  values
    .map(
      (x) =>
        '<option value="' +
        esc(x) +
        '" ' +
        (x === current ? 'selected' : '') +
        '>' +
        esc(x || '不限') +
        '</option>',
    )
    .join('');
const field = (title, control) =>
  '<label class="field"><span>' + esc(title) + '</span>' + control + '</label>';
const row = (title, desc, fn, ic = 'file') =>
  '<button type="button" class="row" data-do="' +
  esc(fn) +
  '"><span class="rowicon">' +
  icon(ic) +
  '</span><span class="rowcopy"><strong>' +
  esc(title) +
  '</strong>' +
  (desc ? '<small>' + esc(desc) + '</small>' : '') +
  '</span>' +
  icon('next', 16) +
  '</button>';
const fold = (title, ic, content, open = false, id = '') =>
  '<details class="fold" ' +
  (id ? 'id="' + id + '"' : '') +
  (open ? ' open' : '') +
  '><summary>' +
  icon(ic, 18) +
  '<b>' +
  esc(title) +
  '</b>' +
  icon('down', 16) +
  '</summary><div class="foldbody">' +
  content +
  '</div></details>';
const subsection = (title, html) =>
  '<section class="section"><h3>' + esc(title) + '</h3>' + html + '</section>';
const daysOf = (month) =>
  new Date(asDate(month + '-01').getFullYear(), asDate(month + '-01').getMonth() + 1, 0).getDate();
const monthShift = (month, n) => {
  const d = asDate(month + '-01');
  d.setMonth(d.getMonth() + n);
  return dateKey(d).slice(0, 7);
};
const monthLabel = (month) => month.slice(0, 4) + ' 年 ' + Number(month.slice(5)) + ' 月';
const chooseChecks = (name, values, selected) =>
  '<div class="checks">' +
  values
    .map(
      (v) =>
        '<label><input type="checkbox" name="' +
        esc(name) +
        '" value="' +
        esc(v) +
        '" ' +
        (selected.includes(v) ? 'checked' : '') +
        '>' +
        esc(v) +
        '</label>',
    )
    .join('') +
  '</div>';
let toastTimer;
function notice(msg) {
  if ($('#dialog').open) {
    let message = $('.form-message');
    if (!message) {
      message = document.createElement('p');
      message.className = 'form-message';
      message.setAttribute('role', 'alert');
      $('.modalhead').after(message);
    }
    message.textContent = msg;
    return;
  }
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
function modal(title, html, wide = false) {
  const dlg = $('#dialog');
  dlg.classList.toggle('wide', wide);
  $('#layer').innerHTML =
    '<div class="modalhead"><h2 id="modal-title">' +
    esc(title) +
    '</h2>' +
    ib('关闭', 'close', 'close') +
    '</div><div class="modalbody">' +
    html +
    '</div>';
  dlg.setAttribute('aria-labelledby', 'modal-title');
  if (!dlg.open) dlg.showModal();
  $('.modalbody').scrollTop = 0;
}
handlers.close = () => $('#dialog').close();
function applyTheme() {
  const scheme =
    db.prefs.theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : db.prefs.theme;
  document.documentElement.dataset.theme = scheme;
  const meta = $('meta[name="theme-color"]');
  if (meta)
    meta.content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
}
function sourceLink(a) {
  return (
    '<a class="source-link" href="source.html?id=' +
    encodeURIComponent(a.id) +
    '" target="_blank" rel="noopener">来源原文 ' +
    icon('ext', 14) +
    '</a>'
  );
}
function navBtn(key, active) {
  return (
    '<button type="button" class="navbtn ' +
    (active === key ? 'active' : '') +
    '" ' +
    (active === key ? 'aria-current="page"' : '') +
    ' data-do="nav:' +
    key +
    '">' +
    icon({ reports: 'news', calendar: 'calendar', settings: 'settings' }[key], 21) +
    '<span>' +
    labels[key] +
    '</span></button>'
  );
}
function monthGrid(month, selected) {
  const first = asDate(month + '-01'),
    offset = (first.getDay() + 6) % 7,
    days = daysOf(month);
  const events = eventList();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => {
    const key = shift(month + '-01', i - offset);
    const dayEvents = events.filter((event) => includesDay(event, key));
    const classes = [
      'day',
      key.slice(0, 7) !== month ? 'outside' : '',
      key === selected ? 'selected' : '',
      key === today() ? 'today' : '',
    ];
    const summaries = dayEvents
      .slice(0, 2)
      .map(
        (event) =>
          '<small class="' +
          tone(event.cat) +
          '" title="' +
          esc(event.cat + ' · ' + event.title) +
          '"><b>' +
          categoryShort[event.cat] +
          '</b> ' +
          esc(event.title) +
          '</small>',
      )
      .join('');
    const remaining = dayEvents.length > 2 ? '<small>+' + (dayEvents.length - 2) + '</small>' : '';
    return `<button class="${classes.join(' ')}" data-do="day:${key}" aria-label="${key}，${dayEvents.length} 个事件">
     <span>${Number(key.slice(8))}</span><div class="cell-events">${summaries}${remaining}</div></button>`;
  });
  return (
    '<div class="week">' +
    [...'一二三四五六日'].map((d) => '<span>' + d + '</span>').join('') +
    '</div><div class="days">' +
    cells.join('') +
    '</div>'
  );
}
const tone = (c) =>
  ({ 宏观经济: 'macro', 货币政策: 'policy', 基金窗口: 'amber', 其他: 'gray' })[c] || 'gray';
const categoryShort = { 宏观经济: '宏观', 货币政策: '政策', 基金窗口: '基金', 其他: '其他' };
function backLabel(fallback) {
  const [page, id] = (history.state?.from || fallback).split('/');
  if (page === 'calendar' && id) return '事件详情';
  if (page === 'reports' && id === 'results') return '搜索结果';
  if (page === 'reports' && id === 'search') return '搜索';
  if (page === 'reports' && id) return '报道详情';
  if (page === 'settings' && id)
    return settingsEntries.find((entry) => entry[0] === id)?.[1] || '设置';
  return labels[page] || labels[fallback];
}
function mobileBackButton(fallback, command) {
  return (
    '<button type="button" class="mobileback" aria-label="返回' +
    esc(backLabel(fallback)) +
    '" data-do="' +
    command +
    '">' +
    icon('back', 21) +
    '</button>'
  );
}
function backToOrigin(fallback) {
  if (history.state?.from) {
    history.back();
    return;
  }
  history.replaceState({}, '', '#' + fallback);
  render();
}
handlers.backdetail = () => backToOrigin(route.page);
function desktopBar(section) {
  const current = section === 'settings' ? ' active' : '';
  const links = ['reports', 'calendar']
    .map(
      (key) =>
        '<button class="desk-link' +
        (key === section ? ' active' : '') +
        '" ' +
        (key === section ? 'aria-current="page"' : '') +
        ' data-do="nav:' +
        key +
        '">' +
        labels[key] +
        '</button>',
    )
    .join('');
  return `<div class="topbar-inner">
   <button class="brand" aria-label="Finevent（财事），返回报道" data-do="nav:reports"><img src="mark.svg?v=15" width="29" height="29" alt=""><span>Finevent（财事）</span></button>
   <nav class="desk-nav" aria-label="主导航">${links}</nav>
   <div id="desktop-search-slot"><button class="global-search" data-do="search">${icon('search', 18)}<span>搜索报道</span><kbd>/</kbd></button></div>
   <div class="account-wrap"><button type="button" id="account-toggle" class="account-button${current}" data-do="account" aria-label="账户菜单" aria-expanded="false" aria-controls="account-menu">${icon('account', 21)}</button>
   <div id="account-menu" hidden>${action('设置', 'nav:settings', 'menu-item', 'settings')}${action('退出登录', 'logout', 'menu-item danger', 'logout')}</div></div></div>`;
}
function closeAccount(restoreFocus = false) {
  const menu = $('#account-menu');
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $('#account-toggle').setAttribute('aria-expanded', 'false');
  if (restoreFocus) $('#account-toggle').focus();
}
handlers.account = () => {
  const menu = $('#account-menu');
  if (!menu.hidden) {
    closeAccount();
    return;
  }
  menu.hidden = false;
  $('#account-toggle').setAttribute('aria-expanded', 'true');
  menu.querySelector('button').focus();
};
function chrome() {
  const section = route.page;
  const nested =
    (section === 'calendar' && !!eventById(route.id)) ||
    (section === 'settings' && settingsEntries.some((entry) => entry[0] === route.id));
  const article = section === 'reports' && !!byId(route.id);
  const searchPage = section === 'reports' && ['search', 'results'].includes(route.id);
  const activeNav = searchPage ? 'search' : section;
  document.body.dataset.section = section;
  document.body.classList.toggle('searching', section === 'reports' && route.id === 'search');
  document.body.classList.toggle('single-article', article);
  $('#workspace').setAttribute(
    'aria-label',
    searchPage ? (route.id === 'search' ? '搜索报道' : '搜索结果') : labels[section],
  );
  $('#rail').innerHTML = isMobile() ? '' : desktopBar(activeNav);
  const bottom = $('#bottom');
  bottom.innerHTML = isMobile()
    ? Object.keys(labels)
        .map((key) => navBtn(key, activeNav))
        .join('')
    : '';
  bottom.hidden = !isMobile() || nested || article || searchPage;
  const mast = $('#mast');
  mast.hidden = !isMobile() || !nested;
  mast.innerHTML = mast.hidden ? '' : mobileBackButton(section, 'backdetail');
}
function go(hash) {
  const from = location.hash.slice(1) || 'reports';
  if (from !== hash) {
    const searchContext = searchReportContext() && hash.includes('/');
    history.pushState({ from, searchContext }, '', '#' + hash);
  }
  render();
}
function capture() {
  mobileFeed?.remember();
  const data = { ...history.state, pageTop: $('.page-scroll')?.scrollTop || 0 };
  const reader = $('#reader');
  if (reader) {
    data.readerTop = reader.scrollTop;
    data.readerFolds = $$('details[id][open]', reader).map((section) => section.id);
  }
  history.replaceState(data, '');
}
function navigate(hash) {
  capture();
  go(hash);
}
handlers.nav = (key) => navigate(key);

handlers.refresh = () => mobileFeed?.refresh();
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

export {
  $,
  $$,
  action,
  applyTheme,
  backToOrigin,
  badge,
  capture,
  chooseChecks,
  chrome,
  closeAccount,
  daysOf,
  empty,
  field,
  fold,
  go,
  ib,
  icon,
  mobileBackButton,
  modal,
  monthGrid,
  monthLabel,
  monthShift,
  navigate,
  notice,
  option,
  row,
  sourceLink,
  subsection,
  tone,
};
