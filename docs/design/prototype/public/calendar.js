import {
  asDate,
  byId,
  calendarDay,
  civilTime,
  dateKey,
  db,
  esc,
  eventById,
  eventCats,
  eventClock,
  localStamp,
  localZone,
  md,
  plans,
  safeURL,
  save,
  shift,
  today,
  two,
  unique,
} from './data.js';
import { handlers, isMobile, route, state } from './state.js';
import {
  $,
  action,
  badge,
  daysOf,
  empty,
  field,
  fold,
  ib,
  icon,
  modal,
  monthGrid,
  monthLabel,
  monthShift,
  navigate,
  notice,
  option,
  row,
  subsection,
  tone,
} from './ui.js';

const zones = unique([
  localZone,
  'Asia/Shanghai',
  'America/New_York',
  'Europe/London',
  'UTC',
  ...(Intl.supportedValuesOf?.('timeZone') || []),
]);
const eventSort = (a, b) =>
  calendarDay(a).localeCompare(calendarDay(b)) ||
  (a.time ? eventClock(a) : '').localeCompare(b.time ? eventClock(b) : '');
const includesDay = (e, day) => calendarDay(e) <= day && (e.end || calendarDay(e)) >= day;
const eventList = () =>
  db.events.filter((e) => !state.calCats.length || state.calCats.includes(e.cat)).sort(eventSort);
function eventCard(e) {
  return (
    '<button class="event-card ' +
    tone(e.cat) +
    '" data-do="event:' +
    esc(e.id) +
    '"><span class="eventmeta"><i></i>' +
    esc(e.cat) +
    '<small>' +
    esc(eventClock(e)) +
    '</small></span><strong>' +
    esc(e.title) +
    '</strong><small>' +
    esc(e.source) +
    (db.follow.includes(e.id) ? ' · 已关注' : '') +
    (e.status === '已取消' ? ' · 已取消' : '') +
    '</small></button>'
  );
}
function agenda() {
  const m = state.calMonth,
    first = m + '-01',
    last = m + '-' + two(daysOf(m)),
    start = today().slice(0, 7) === m ? today() : first;
  const events = eventList().filter(
    (e) => calendarDay(e) <= last && (e.end || calendarDay(e)) >= start,
  );
  const groups = new Map();
  for (const e of events) {
    const d = calendarDay(e) < start ? start : calendarDay(e);
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(e);
  }
  return groups.size
    ? [...groups]
        .map(
          ([d, ev]) =>
            '<div class="agenda-group"><div class="agdate"><b>' +
            Number(d.slice(8)) +
            '</b><small>' +
            (d === today() ? '今天 · ' : '') +
            ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][asDate(d).getDay()] +
            '</small></div><div>' +
            ev.map(eventCard).join('') +
            '</div></div>',
        )
        .join('')
    : empty('本月没有匹配的日程', '可切换月份或调整类别。', 'calendar');
}
function showCalendar() {
  const e = eventById(route.id);
  if (e) {
    showEvent(e);
    return;
  }
  const mode = state.calMode || (isMobile() ? '议程' : '月历'),
    month = state.calMonth,
    ev = eventList().filter((e) => includesDay(e, state.calDate));
  $('#page').innerHTML =
    '<div class="page-scroll"><div class="canvas"><div class="viewhead"><div><div class="overline">' +
    icon('calendar', 17) +
    ' 财经日历</div><h2>' +
    monthLabel(month) +
    '</h2></div><div class="headbuttons">' +
    action('补录事件', 'manual', 'btn', 'plus') +
    action('基金录入', 'fund', 'btn primary', 'file') +
    '</div></div><div class="toolbar"><div class="seg">' +
    ['月历', '议程']
      .map((v, i) =>
        action(v, 'calmode:' + v, 'segbtn ' + (mode === v ? 'on' : ''), i ? 'list' : 'calendar'),
      )
      .join('') +
    '</div><div class="tools">' +
    ib('上个月', 'calmonth:-1', 'prev') +
    action('今天', 'today', 'btn compact') +
    ib('下个月', 'calmonth:1', 'next') +
    '</div></div><div class="calfilters">' +
    action('全部类别', 'calcat:all', 'pill ' + (!state.calCats.length ? 'on' : '')) +
    eventCats
      .map((c) =>
        action(
          c,
          'calcat:' + c,
          'pill category-filter ' + tone(c) + ' ' + (state.calCats.includes(c) ? 'on' : ''),
        ),
      )
      .join('') +
    '</div>' +
    (mode === '月历'
      ? '<div class="calendar-layout"><section class="monthcard">' +
        monthGrid(month, state.calDate) +
        '</section><aside class="sideagenda"><div class="sidehead"><strong>' +
        md(state.calDate) +
        '</strong><small>' +
        ev.length +
        ' 个事件</small></div>' +
        (ev.length ? ev.map(eventCard).join('') : empty('当天暂无事件', '', 'calendar')) +
        '</aside></div>'
      : '<section class="agendacard">' + agenda() + '</section>') +
    '</div></div>';
}
function showEvent(e) {
  const links = db.links.filter((l) => l.event === e.id && byId(l.article)),
    f = db.follow.includes(e.id),
    p = plans().find((p) => p.event.id === e.id),
    original = e.time
      ? e.date + ' ' + e.time + ' · ' + e.zone
      : e.date + (e.end ? ' 至 ' + e.end : '') + ' · 仅日期';
  const data = (name, v) => '<div><dt>' + esc(name) + '</dt><dd>' + esc(v) + '</dd></div>';
  $('#page').innerHTML =
    '<div class="page-scroll"><div class="detailwrap"><article class="eventpaper"><div class="articlecat">' +
    badge(e.cat) +
    '<span class="status">' +
    esc(e.status) +
    '</span></div><h2>' +
    esc(e.title) +
    '</h2><div class="event-actions">' +
    action(
      f ? '已关注 · 取消' : '关注事件',
      'follow:' + e.id,
      'btn ' + (f ? '' : 'primary'),
      f ? 'check' : 'bell',
    ) +
    (e.kind !== 'official' ? action('编辑事件', 'edit:' + e.id, 'btn', 'edit') : '') +
    '</div><dl class="facts">' +
    data('原始日程', original) +
    (e.time
      ? data('设备本地时间', localStamp(civilTime(e.date, e.time, e.zone)) + ' · ' + localZone)
      : '') +
    data('来源', e.source) +
    (e.conditions ? data('办理条件', e.conditions) : '') +
    '</dl>' +
    subsection(
      '来源依据',
      '<blockquote>' +
        esc(e.evidence) +
        '</blockquote>' +
        (e.url
          ? '<a class="source-link" target="_blank" rel="noopener" href="' +
            esc(safeURL(e.url)) +
            '">打开来源原文 ' +
            icon('ext', 15) +
            '</a>'
          : '<a class="source-link" target="_blank" rel="noopener" href="source.html?event=' +
            encodeURIComponent(e.id) +
            '">查看来源快照 ' +
            icon('ext', 15) +
            '</a>'),
    ) +
    subsection(
      '待发送提醒',
      p
        ? '<div class="notice-line">' +
            icon('bell', 18) +
            '<span>' +
            localStamp(p.when) +
            '<small>' +
            esc(p.devices.join('、')) +
            '</small></span></div>'
        : '<p class="muted">当前没有待发送计划。</p>',
    ) +
    action('提醒设置', 'setting:reminders', 'btn text', 'settings') +
    subsection(
      '关联报道',
      links.length
        ? links
            .map((l) => row(byId(l.article).title, l.reason, 'article:' + l.article, 'news'))
            .join('')
        : '<p class="muted">可从报道详情填写依据，关联本事件。</p>',
    ) +
    fold(
      '修订记录',
      'history',
      e.history.length
        ? e.history
            .slice()
            .reverse()
            .map((h) => '<p><b>' + esc(h.at) + '</b><br>' + esc(h.note) + '</p>')
            .join('')
        : '<p>首次收录 · 已保存来源快照。</p>',
    ) +
    '</article></div></div>';
}
handlers.event = (id) => navigate('calendar/' + id);
handlers.day = (key) => {
  state.calDate = key;
  state.calMonth = key.slice(0, 7);
  showCalendar();
};
handlers.calmonth = (n) => {
  state.calMonth = monthShift(state.calMonth, +n);
  state.calDate = state.calMonth + '-01';
  showCalendar();
};
handlers.calmode = (v) => {
  state.calMode = v;
  showCalendar();
};
handlers.today = () => {
  state.calDate = today();
  state.calMonth = today().slice(0, 7);
  showCalendar();
};
handlers.calcat = (c) => {
  state.calCats =
    c === 'all'
      ? []
      : state.calCats.includes(c)
        ? state.calCats.filter((v) => v !== c)
        : [...state.calCats, c];
  showCalendar();
};
handlers.follow = (id) => {
  db.follow = db.follow.includes(id) ? db.follow.filter((v) => v !== id) : [...db.follow, id];
  save();
  const pos = $('.page-scroll').scrollTop;
  showCalendar();
  $('.page-scroll').scrollTop = pos;
  notice(db.follow.includes(id) ? '已关注事件' : '已取消单项关注');
};
const nowStamp = () => localStamp(Date.now());
const sampleNotice = () => {
  const start = shift(today(), 3),
    end = shift(today(), 7);
  return (
    '澄明稳享定期开放债券基金开放申购、赎回公告\n本基金将于 ' +
    start +
    ' 至 ' +
    end +
    ' 开放申购与赎回。\n办理条件：开放日按销售机构业务时间受理，遇非交易日顺延。'
  );
};
function extractDates(text) {
  const matches = [
    ...text.matchAll(/(?:(\d{4})\s*(?:年|[-/.])\s*)?(\d{1,2})\s*(?:月|[-/.])\s*(\d{1,2})(?:日)?/g),
  ];
  let year = +today().slice(0, 4),
    lastMonth = 0;
  const dates = matches.flatMap((m) => {
    const month = +m[2],
      day = +m[3];
    year = m[1] ? +m[1] : year + (lastMonth && month < lastMonth ? 1 : 0);
    lastMonth = month;
    const date = year + '-' + two(month) + '-' + two(day);
    return !Number.isNaN(+asDate(date)) && dateKey(asDate(date)) === date
      ? [{ date, start: m.index, end: m.index + m[0].length }]
      : [];
  });
  for (let i = 0; i < dates.length; i++) {
    const first = dates[i],
      next = dates[i + 1];
    if (next && /^\s*(?:至|到|[~～—–-])\s*$/.test(text.slice(first.end, next.start)))
      return [first.date, next.date];
    const shortEnd = text.slice(first.end).match(/^\s*(?:至|到|[~～—–-])\s*(\d{1,2})日/);
    if (shortEnd) {
      const end = first.date.slice(0, 8) + two(+shortEnd[1]);
      if (end >= first.date && dateKey(asDate(end)) === end) return [first.date, end];
    }
  }
  return dates
    .filter(
      (d) =>
        !/(?:发布|披露|落款|公告)日期[：:\s]*$/.test(
          text.slice(Math.max(0, d.start - 12), d.start),
        ),
    )
    .slice(0, 2)
    .map((d) => d.date);
}
handlers.fund = () => {
  modal(
    '基金公告录入',
    '<form id="fundform"><div class="steps"><b>1　粘贴公告</b><span>2　核对草稿</span></div>' +
      field('公告链接', '<input type="url" name="url" placeholder="https://…" required>') +
      field(
        '公告正文',
        '<textarea name="text" rows="7" required placeholder="粘贴含基金名称、开放日期和办理条件的原文"></textarea>',
      ) +
      '<div class="actions">' +
      action('填入示例公告', 'samplefund', 'btn plain', 'file') +
      '<button class="btn primary">生成窗口草稿</button></div></form>',
  );
  $('#fundform').onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target),
      url = safeURL(f.get('url')),
      txt = String(f.get('text')).trim();
    if (!url || !txt) {
      notice('请填写有效公告链接和正文');
      return;
    }
    const dates = extractDates(txt),
      name = txt.match(/([^\n。；：，]{2,40}?基金)(?:开放|关于|公告|将于|[\s，：])/u)?.[1] || '';
    const cond = txt.match(/办理条件[：:]\s*([^\n]+)/)?.[1] || '';
    eventForm(
      {
        kind: 'fund',
        title: name ? name + '开放期' : '',
        fund: name,
        cat: '基金窗口',
        date: dates[0] || '',
        end: dates[1] || '',
        conditions: cond,
        status: '已确认',
        source: name || '基金公告',
        evidence: txt,
        url,
      },
      true,
    );
  };
};
handlers.samplefund = () => {
  const f = $('#fundform');
  f.elements.url.value = new URL(
    'source.html?fund=sample&start=' + shift(today(), 3) + '&end=' + shift(today(), 7),
    location.href,
  ).href;
  f.elements.text.value = sampleNotice();
};
handlers.manual = () =>
  eventForm({ kind: 'manual', cat: '其他', date: state.calDate, source: '', status: '已确认' });
handlers.edit = (id) => {
  const e = eventById(id);
  if (e && e.kind !== 'official') eventForm(e);
};
function eventForm(e, draft = false) {
  const fund = e.kind === 'fund',
    input = (name, value = '', type = 'text', required = false) =>
      '<input name="' +
      name +
      '" type="' +
      type +
      '" value="' +
      esc(value) +
      '" ' +
      (required ? 'required' : '') +
      '>';
  const original = draft
    ? '<div class="steps"><span>1　粘贴公告</span><b>2　核对草稿</b></div><details open class="evidence"><summary>公告原文</summary><blockquote>' +
      esc(e.evidence) +
      '</blockquote></details>'
    : '';
  modal(
    draft ? '核对开放窗口草稿' : e.id ? '编辑事件' : '补录事件',
    original +
      '<form id="eventform">' +
      field('事件标题', input('title', e.title, 'text', true)) +
      (fund ? field('基金名称', input('fund', e.fund, 'text', true)) : '') +
      '<div class="formgrid">' +
      field(
        '类别',
        '<select name="cat">' + option(fund ? ['基金窗口'] : eventCats, e.cat) + '</select>',
      ) +
      field(
        '状态',
        '<select name="status">' + option(['已确认', '暂定', '已取消'], e.status) + '</select>',
      ) +
      field(fund ? '开放开始日期' : '日期', input('date', e.date, 'date', true)) +
      (fund
        ? field('开放结束日期', input('end', e.end, 'date'))
        : field(
            '时间精度',
            '<select name="precision"><option value="day">仅日期</option><option value="minute" ' +
              (e.time ? 'selected' : '') +
              '>精确到分钟</option></select>',
          )) +
      '</div>' +
      (!fund
        ? '<div id="timefields" class="formgrid">' +
          field('原始时刻', input('time', e.time, 'time')) +
          field(
            '原始时区',
            '<input name="zone" list="zones" value="' +
              esc(e.zone || localZone) +
              '"><datalist id="zones">' +
              zones.map((z) => '<option value="' + esc(z) + '">').join('') +
              '</datalist>',
          ) +
          '</div>'
        : '') +
      field(
        '条件或备注',
        '<textarea name="conditions" rows="2">' + esc(e.conditions) + '</textarea>',
      ) +
      field('来源名称', input('source', e.source, 'text', true)) +
      (!draft
        ? field('来源链接（选填）', input('url', e.url, 'url')) +
          field(
            '原文依据',
            '<textarea required name="evidence" rows="3">' + esc(e.evidence) + '</textarea>',
          )
        : '') +
      '<div class="actions">' +
      action('取消', 'close', 'btn plain') +
      '<button class="btn primary">' +
      (e.id ? '保存修改' : '确认入历') +
      '</button></div></form>',
    true,
  );
  const form = $('#eventform'),
    toggle = () => {
      if (fund) return;
      const precise = form.elements.precision.value === 'minute';
      $('#timefields').hidden = !precise;
      form.elements.time.required = precise;
      form.elements.zone.required = precise;
    };
  if (!fund) form.elements.precision.onchange = toggle;
  toggle();
  form.onsubmit = (evt) => {
    evt.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    for (const k of Object.keys(v)) v[k] = v[k].trim();
    if (!v.title || !v.source || (!draft && !v.evidence) || (fund && !v.fund)) {
      notice('请填写标题、来源及原文依据');
      return;
    }
    if (v.end && v.end < v.date) {
      notice('结束日期不能早于开始日期');
      return;
    }
    if (v.url && !safeURL(v.url)) {
      notice('请填写 http 或 https 来源链接');
      return;
    }
    const precise = !fund && v.precision === 'minute';
    if (precise) {
      try {
        civilTime(v.date, v.time, v.zone);
      } catch {
        notice('请输入有效的原始时区');
        return;
      }
    }
    const id =
      e.id || 'event-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const updated = {
      ...e,
      ...v,
      id,
      time: precise ? v.time : '',
      zone: precise ? v.zone : '',
      end: fund ? v.end : '',
      history: [
        ...(e.history || []),
        {
          at: nowStamp(),
          note: e.id
            ? '修改日程：' +
              e.date +
              ' → ' +
              v.date +
              '，状态「' +
              v.status +
              '」；条件：' +
              (v.conditions || '无')
            : fund
              ? '已对照公告确认开放窗口。'
              : '已按原文补录事件。',
        },
      ],
    };
    delete updated.precision;
    if (e.id) db.events = db.events.map((x) => (x.id === id ? updated : x));
    else db.events.push(updated);
    save();
    state.calDate = calendarDay(updated);
    state.calMonth = state.calDate.slice(0, 7);
    handlers.close();
    navigate('calendar/' + id);
    notice(e.id ? '已保存修改' : '事件已入历');
  };
}

export { eventList, includesDay, showCalendar };
