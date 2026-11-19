import { showCalendar } from './calendar.js';
import { byId, demoPassword, demoSessionKey, eventById, isSignedIn } from './data.js';
import { disposeMobileFeed, savePhoneReports } from './mobile-feed.js';
import { showReports } from './reports.js';
import { settingsEntries, showSettings } from './settings.js';
import { handlers, labels, mql, route } from './state.js';
import { $, $$, capture, chrome, closeAccount, icon } from './ui.js';

function validRoute(hash) {
  const [page, id, ...rest] = hash.split('/');
  if (!Object.hasOwn(labels, page) || rest.length) return 'reports';
  if (!id) return page;
  if (page === 'reports' && (byId(id) || ['search', 'results'].includes(id))) return hash;
  if (page === 'calendar' && eventById(id)) return hash;
  if (page === 'settings' && settingsEntries.some((entry) => entry[0] === id)) return hash;
  return page;
}
function showLogin() {
  Object.assign(route, { page: 'login', id: '' });
  document.body.dataset.section = 'login';
  document.body.classList.remove('single-article', 'searching');
  document.title = '登录 · Finevent（财事）';
  $('#workspace').setAttribute('aria-label', '登录');
  for (const selector of ['#rail', '#bottom', '#mast']) {
    const el = $(selector);
    el.replaceChildren();
    el.hidden = true;
  }
  if ($('#dialog').open) handlers.close();
  $('#toast').classList.remove('show');
  $('#toast').textContent = '';
  $('#page').innerHTML =
    `<section class="login-page"><form class="login-form" id="login-form" novalidate>
   <div class="login-brand"><img src="mark.svg?v=15" width="30" height="30" alt="">Finevent（财事）</div>
   <h1>登录</h1><label for="password">密码</label>
   <div class="password-field"><input id="password" name="password" type="password" autocomplete="current-password" required enterkeyhint="go" aria-describedby="login-error demo-hint">
   <button type="button" id="show-password" aria-label="显示密码" aria-pressed="false">${icon('eye', 20)}</button></div>
   <p id="login-error" role="alert" hidden></p>
   <button type="submit" class="login-submit">登录</button>
   <p id="demo-hint">示例密码 <code>${demoPassword}</code></p>
 </form></section>`;
  const input = $('#password'),
    error = $('#login-error'),
    toggle = $('#show-password');
  toggle.onclick = () => {
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    toggle.innerHTML = icon(visible ? 'eyeoff' : 'eye', 20);
    toggle.setAttribute('aria-pressed', String(visible));
    toggle.setAttribute('aria-label', visible ? '隐藏密码' : '显示密码');
  };
  input.oninput = () => {
    input.removeAttribute('aria-invalid');
    error.hidden = true;
  };
  $('#login-form').onsubmit = (event) => {
    event.preventDefault();
    if (input.value !== demoPassword) {
      input.setAttribute('aria-invalid', 'true');
      error.textContent = input.value ? '密码有误，请重新输入。' : '请输入密码。';
      error.hidden = false;
      input.focus();
      input.select();
      return;
    }
    localStorage.setItem(demoSessionKey, 'yes');
    resumeSession();
  };
}
function resumeSession() {
  const state = history.state;
  if (typeof state?.sourceQuery === 'string') {
    location.replace('source.html' + state.sourceQuery);
    return;
  }
  history.replaceState(
    state?.returnState || {},
    '',
    '#' + validRoute(state?.authReturn || 'reports'),
  );
  render();
}
handlers.logout = () => {
  savePhoneReports();
  localStorage.removeItem(demoSessionKey);
  history.replaceState({ authReturn: 'reports' }, '', '#login');
  render();
};
function render() {
  disposeMobileFeed();
  const hash = location.hash.slice(1);
  if (route.page && hash !== [route.page, route.id].filter(Boolean).join('/'))
    $('#toast').classList.remove('show');
  if (!isSignedIn()) {
    if (hash !== 'login') {
      const source = hash.startsWith('source?');
      const state = source
        ? { sourceQuery: hash.slice(6) }
        : { authReturn: validRoute(hash), returnState: history.state };
      history.replaceState(state, '', '#login');
    }
    showLogin();
    return;
  }
  if (hash === 'login') {
    resumeSession();
    return;
  }
  if (hash.startsWith('source?')) {
    location.replace('source.html' + hash.slice(6));
    return;
  }
  const [page, id = ''] = validRoute(hash).split('/');
  Object.assign(route, { page, id });
  $('#rail').hidden = false;
  document.title =
    (id === 'search'
      ? '搜索报道'
      : id === 'results'
        ? '搜索结果'
        : page === 'reports' && byId(id)
          ? byId(id).title
          : labels[page]) + ' · Finevent（财事）';
  chrome();
  if (page === 'reports') showReports();
  else if (page === 'calendar') showCalendar();
  else showSettings();
  if ($('.page-scroll')) $('.page-scroll').scrollTop = history.state?.pageTop || 0;
}
window.addEventListener('popstate', () => {
  if ($('#dialog').open) handlers.close();
  render();
});
window.addEventListener('storage', (event) => {
  if (event.key === demoSessionKey || event.key === null) render();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) render();
});
mql.addEventListener('change', () => {
  if (route.page === 'login') return;
  capture();
  render();
});
document.addEventListener('click', (event) => {
  if (!event.target.closest('.account-wrap')) closeAccount();
  const button = event.target.closest('[data-do]');
  if (!button || button.disabled || route.page === 'login') return;
  const [name, ...args] = button.dataset.do.split(':');
  if (handlers[name]) handlers[name](args.join(':'));
});
document.addEventListener('focusin', (event) => {
  if (!event.target.closest('.account-wrap')) closeAccount();
});
$('#dialog').addEventListener('click', (e) => {
  if (e.target === $('#dialog')) handlers.close();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && $('#account-menu') && !$('#account-menu').hidden) {
    event.preventDefault();
    closeAccount(true);
    return;
  }
  if (
    route.page === 'login' ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    $('#dialog').open
  )
    return;
  if (route.page === 'reports' && route.id === 'search' && event.key === 'Escape') {
    event.preventDefault();
    handlers.closesearch();
    return;
  }
  if (event.target.closest('input,select,textarea,[contenteditable="true"]')) return;
  if (event.key === '/') {
    event.preventDefault();
    handlers.search();
    return;
  }
  const index = { k: 0, j: 1 }[event.key],
    target = $$('.reader-turns button')[index];
  if (target && !target.disabled) {
    event.preventDefault();
    target.click();
  }
});
render();

export { render };
