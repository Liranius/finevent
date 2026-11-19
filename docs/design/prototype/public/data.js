import { createReportCatalog } from './catalog.js';

const STORE = 'shixu.reader.v1';
const demoSessionKey = STORE + '.signed-in';
const demoPassword = 'finevent2026';
const isSignedIn = () => localStorage.getItem(demoSessionKey) === 'yes';
const readSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || {};
  } catch {
    return {};
  }
};
const saved = readSaved();
const two = (value) => String(value).padStart(2, '0');
const dateKey = (d) => [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join('-');
const today = () => dateKey(new Date());
const asDate = (day) => new Date(day + 'T12:00:00');
const shift = (day, delta) => {
  const dt = asDate(day);
  dt.setDate(dt.getDate() + delta);
  return dateKey(dt);
};
const baseDay = saved.seedDay || today();
const dayAt = (n) => shift(baseDay, n);
const md = (s) => (s ? Number(s.slice(5, 7)) + '月' + Number(s.slice(8, 10)) + '日' : '');
const relativeDay = (day) =>
  day === today() ? '今天' : day === shift(today(), -1) ? '昨天' : md(day);
const cats = ['货币政策', '宏观经济', '基金动态', '产业观察'];
const eventCats = ['宏观经济', '货币政策', '基金窗口', '其他'];
const articles = createReportCatalog(baseDay);
const sampleEvents = [
  [
    'omo',
    '公开市场操作公告',
    '货币政策',
    0,
    '09:20',
    'Asia/Shanghai',
    '中国人民银行',
    '公开市场业务交易公告列明当次操作的规模、期限和利率。',
  ],
  [
    'production',
    '月度工业运行数据发布',
    '宏观经济',
    2,
    '10:00',
    'Asia/Shanghai',
    '国家统计局',
    '发布安排注明统计口径与北京时间。',
  ],
  [
    'fomc',
    '联储政策声明发布',
    '货币政策',
    4,
    '14:00',
    'America/New_York',
    '联储日程简报',
    '会议日程以美国东部时间标注声明发布时刻。',
  ],
  [
    'window',
    '澄明定开债券基金开放期',
    '基金窗口',
    5,
    '',
    '',
    '澄明基金',
    '开放期内办理申购与赎回，以销售机构受理安排为准。',
  ],
  [
    'prices',
    '美国消费价格指数发布',
    '宏观经济',
    8,
    '08:30',
    'America/New_York',
    'BLS 日程简报',
    '月度消费价格数据按美东时间发布。',
  ],
  ['meeting', '月度政策例会', '货币政策', 12, '', '', '政策日历简报', '公告仅列会议日期。'],
  [
    'sales',
    '月度零售数据发布',
    '宏观经济',
    -3,
    '10:00',
    'Asia/Shanghai',
    '国家统计局',
    '国家统计指标发布日程。',
  ],
  ['oldfund', '基金季度披露日', '基金窗口', -6, '', '', '澄明基金', '管理人公布季度报告。'],
].map(([id, title, cat, n, time, zone, source, evidence]) => ({
  id,
  title,
  cat,
  date: dayAt(n),
  end: id === 'window' ? dayAt(9) : '',
  time,
  zone,
  source,
  evidence,
  conditions: id === 'window' ? '开放日受理申购、赎回。' : '',
  status: '已确认',
  kind: id === 'window' ? 'fund' : 'official',
  fund: id === 'window' ? '澄明定开债券基金' : '',
  history: [],
}));
const prefsDefault = {
  theme: 'system',
  devices: ['本机浏览器'],
  scopeCats: [],
  funds: [],
  lead: 30,
  reportCats: ['宏观经济', '货币政策'],
  sectors: [],
  reportDevices: ['本机浏览器'],
  ai: true,
  autoAI: false,
};
const db = {
  seedDay: baseDay,
  events: saved.events || sampleEvents,
  links: saved.links || [
    { article: 'fund', event: 'window', reason: '同一基金公告对应本期开放安排。' },
  ],
  follow: saved.follow || [],
  ai: saved.ai || { repo: true, industry: true },
  prefs: { ...prefsDefault, ...saved.prefs },
};
const save = () => {
  localStorage.setItem(STORE, JSON.stringify(db));
};
const sourcePeers = { repo: ['liquid'], liquid: ['repo'] };
const byId = (id) => articles.find((a) => a.id === id);
const eventById = (id) => db.events.find((e) => e.id === id);
const unique = (values) => [...new Set(values)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const safeURL = (v) => {
  try {
    const u = new URL(v);
    return ['http:', 'https:'].includes(u.protocol) ? u.href : '';
  } catch {
    return '';
  }
};
const stamp = (s) => s.replace('T', ' ');
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
function civilTime(date, time, zone) {
  const target = Date.parse(date + 'T' + time + ':00Z');
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let ms = target;
  for (let i = 0; i < 4; i++) {
    const p = Object.fromEntries(fmt.formatToParts(ms).map((x) => [x.type, x.value]));
    const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    if (wall === target) break;
    ms += target - wall;
  }
  return ms;
}
const localStamp = (ms) => {
  const d = new Date(ms);
  return dateKey(d) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
};
const calendarDay = (e) =>
  e.time ? localStamp(civilTime(e.date, e.time, e.zone)).slice(0, 10) : e.date;
const eventClock = (e) =>
  e.time ? localStamp(civilTime(e.date, e.time, e.zone)).slice(11) : '仅日期';
function plans() {
  const p = db.prefs;
  if (!p.devices.length) return [];
  return db.events
    .filter(
      (e) =>
        e.status !== '已取消' &&
        (db.follow.includes(e.id) ||
          p.scopeCats.includes(e.cat) ||
          (e.fund && p.funds.includes(e.fund))),
    )
    .flatMap((e) => {
      const start = e.time
        ? civilTime(e.date, e.time, e.zone)
        : new Date(e.date + 'T09:00:00').getTime();
      const when = start - p.lead * 60000;
      return when > Date.now() ? [{ event: e, when, devices: p.devices }] : [];
    })
    .sort((a, b) => a.when - b.when);
}
save();

export {
  STORE,
  articles,
  asDate,
  baseDay,
  byId,
  calendarDay,
  cats,
  civilTime,
  dateKey,
  dayAt,
  db,
  demoPassword,
  demoSessionKey,
  esc,
  eventById,
  eventCats,
  eventClock,
  isSignedIn,
  localStamp,
  localZone,
  md,
  plans,
  relativeDay,
  safeURL,
  save,
  shift,
  sourcePeers,
  stamp,
  today,
  two,
  unique,
};
