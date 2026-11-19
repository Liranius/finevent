import {
  byId,
  db,
  demoSessionKey,
  esc,
  eventById,
  isSignedIn,
  shift,
  stamp,
  today,
} from './data.js';

function renderSource() {
  if (!isSignedIn()) {
    document.querySelector('#source').replaceChildren();
    location.replace('./#source' + (location.search || '?'));
    return;
  }
  const param = new URLSearchParams(location.search),
    a = byId(param.get('id')),
    e = eventById(param.get('event'));
  const fund = param.get('fund') === 'sample',
    fundStart = param.get('start') || shift(today(), 3),
    fundEnd = param.get('end') || shift(today(), 7);
  const title =
    a?.title ||
    e?.title ||
    (fund ? '澄明稳享定期开放债券基金开放申购、赎回公告' : '未找到来源快照');
  const body =
    a?.body ||
    (e
      ? [e.evidence]
      : fund
        ? [
            '本基金将于 ' + fundStart + ' 至 ' + fundEnd + ' 开放申购与赎回。',
            '办理条件：开放日按销售机构业务时间受理，遇非交易日顺延。',
          ]
        : []);
  document.documentElement.dataset.theme =
    db.prefs.theme === 'system'
      ? matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : db.prefs.theme;
  document.title = title + ' · 来源快照 · Finevent（财事）';
  document.documentElement.dataset.articleFont = db.prefs.readFont === 'serif' ? 'serif' : 'sans';
  document.documentElement.style.setProperty(
    '--reading-size',
    ([16, 18, 20, 22].includes(db.prefs.readSize) ? db.prefs.readSize : 18) + 'px',
  );
  document.querySelector('#source').innerHTML =
    '<div class="sourcebrand"><img width="32" height="32" src="mark.svg?v=15" alt=""> Finevent（财事） · 示例来源原文</div><h1>' +
    esc(title) +
    '</h1><p class="muted">' +
    esc(a?.source || e?.source || (fund ? '澄明基金' : '')) +
    '　' +
    esc(a ? stamp(a.pub) : e?.date || '') +
    '</p><div class="prose">' +
    body.map((p) => '<p>' + esc(p) + '</p>').join('') +
    '</div>';
}
window.addEventListener('storage', (event) => {
  if (event.key === demoSessionKey || event.key === null) renderSource();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) renderSource();
});
renderSource();
