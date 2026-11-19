import {
  articles,
  byId,
  cats,
  dayAt,
  db,
  esc,
  eventCats,
  localStamp,
  localZone,
  md,
  plans,
  save,
  unique,
} from './data.js';
import { bindReadingPrefs, readingPrefsForm } from './reports.js';
import { handlers, isMobile, route } from './state.js';
import {
  $,
  action,
  chooseChecks,
  empty,
  field,
  icon,
  modal,
  navigate,
  notice,
  row,
  subsection,
} from './ui.js';

const settingsGroups = [
  ['阅读', [['appearance', '阅读与外观', '字号、字体、配图与日夜模式', 'sun']]],
  [
    '通知与提醒',
    [
      ['push', '报道关注与推送', '关注类别、行业及接收设备', 'bell'],
      ['pushlog', '报道通知记录', '服务接受、设备回执与点击', 'list'],
      ['reminders', '日历提醒设置', '设备、关注范围、提前时间与待发送计划', 'calendar'],
      ['reminderlog', '提醒记录', '查看已发送提醒的状态', 'history'],
    ],
  ],
  [
    '来源状态',
    [
      ['trend', 'TrendRadar 设置', '新闻来源与日报关键词', 'filter'],
      ['channels', '采集通道状态', '最近采集、失败与恢复', 'layers'],
      ['official', '日历官方来源', '同步覆盖、快照与 ICS 预览', 'globe'],
    ],
  ],
  [
    'AI 解读',
    [
      ['ai', 'AI 设置与预算', '生成策略、月预算与用量', 'sparkle'],
      ['ailog', 'AI 解读记录', '查看结果与引用快照', 'book'],
    ],
  ],
  ['开发者功能', [['dev', '设备、测试通知与诊断', '设备登记、测试记录与运行指标', 'system']]],
];
const settingsEntries = settingsGroups.flatMap((x) => x[1]);
const deviceNames = ['本机浏览器', '手机浏览器'];
const sectorNames = unique(articles.map((a) => a.sector));
const leadChoices = [
  [0, '准时'],
  [10, '提前 10 分钟'],
  [30, '提前 30 分钟'],
  [60, '提前 1 小时'],
  [1440, '提前 1 天'],
];
handlers.setting = (id) => {
  if ($('#dialog').open) handlers.close();
  navigate('settings/' + id);
};
function savedChoices(title, name, values, selected) {
  return (
    '<fieldset><legend>' +
    esc(title) +
    '</legend>' +
    chooseChecks(name, values, selected) +
    '</fieldset>'
  );
}
function planList() {
  const list = plans();
  return list.length
    ? list
        .map((p) =>
          row(
            p.event.title,
            localStamp(p.when) + ' · ' + p.devices.join('、'),
            'event:' + p.event.id,
            'bell',
          ),
        )
        .join('')
    : empty('暂无待发送计划', '关注未来事件或选择类别，并选定接收设备。', 'bell');
}
function metric(label, value) {
  return '<div class="metric"><small>' + esc(label) + '</small><b>' + esc(value) + '</b></div>';
}
function settingsBody(id) {
  const p = db.prefs;
  switch (id) {
    case 'appearance':
      return readingPrefsForm();
    case 'reminders':
      return (
        '<form id="reminderform">' +
        savedChoices('接收设备', 'devices', deviceNames, p.devices) +
        subsection(
          '关注范围',
          '<p class="muted">单独关注的事件会加入计划。也可接收以下类别或基金的提醒。</p>',
        ) +
        savedChoices('事件类别', 'scopeCats', eventCats, p.scopeCats) +
        savedChoices(
          '基金',
          'funds',
          unique(db.events.map((e) => e.fund).filter(Boolean)),
          p.funds,
        ) +
        field(
          '提醒时间',
          '<select name="lead">' +
            leadChoices
              .map(
                ([v, t]) =>
                  '<option value="' +
                  v +
                  '" ' +
                  (v === p.lead ? 'selected' : '') +
                  '>' +
                  t +
                  '</option>',
              )
              .join('') +
            '</select>',
        ) +
        '<p class="muted">仅日期事件以设备当地 09:00 计算提醒；具体时刻按原始时区换算。</p><button class="btn primary">保存提醒设置</button></form>' +
        subsection('待发送计划', planList())
      );
    case 'push':
      return (
        '<form id="pushform">' +
        savedChoices('关注类别', 'reportCats', cats, p.reportCats) +
        savedChoices('提及行业', 'sectors', sectorNames, p.sectors) +
        savedChoices('接收设备', 'reportDevices', deviceNames, p.reportDevices) +
        '<button class="btn primary">保存推送设置</button></form>'
      );
    case 'pushlog':
      return subsection(
        '示例通知',
        row(
          articles[0].title,
          '已接受 10:42 · 设备回执 10:43 · 已点击 10:46',
          'article:repo',
          'check',
        ) +
          row(byId('industry').title, '已接受 10:18 · 设备回执 10:18', 'article:industry', 'bell'),
      );
    case 'reminderlog':
      return subsection(
        '历史示例',
        row(
          '月度零售数据发布',
          md(dayAt(-3)) + ' 09:30 · 本机浏览器 · 已送达',
          'event:sales',
          'check',
        ),
      );
    case 'trend':
      return (
        '<form id="trendform">' +
        savedChoices(
          '启用新闻来源',
          'sources',
          ['统计公报', '公开市场业务公告', '基金公告'],
          p.sources || ['统计公报', '公开市场业务公告', '基金公告'],
        ) +
        field(
          '日报关键词',
          '<input name="keywords" value="' +
            esc(p.keywords ?? '货币政策，基金开放期，工业生产') +
            '">',
        ) +
        '<button class="btn primary">保存来源设置</button></form>'
      );
    case 'channels':
      return (
        '<div class="metrics">' +
        metric('采集通道', '3') +
        metric('已恢复', '1') +
        '</div>' +
        subsection(
          '最近采集',
          '<div class="logline"><b>公开市场业务公告</b><span>10:42 · 采集成功</span></div><div class="logline"><b>统计公报</b><span>10:18 · 已恢复，补齐 1 条缺失记录</span></div><div class="logline"><b>基金公告</b><span>09:56 · 采集成功</span></div>',
        ) +
        '<p class="muted">以上为本地示例通道记录。</p>'
      );
    case 'official':
      return (
        '<div class="metrics">' +
        metric('已同步来源', '2') +
        metric('快照版本', '3') +
        '</div>' +
        subsection(
          '官方日程快照',
          row(
            'BLS · 经济数据发布日期',
            dayAt(0) + ' 至 ' + dayAt(30) + ' · 已同步',
            'icspreview',
            'calendar',
          ) + row('联储 · 政策声明发布', '保留 America/New_York 原始时区', 'event:fomc', 'globe'),
        )
      );
    case 'ai':
      return (
        '<form id="aiform">' +
        chooseChecks('ai', ['启用 AI 解读'], p.ai ? ['启用 AI 解读'] : []) +
        chooseChecks('autoAI', ['自动解读高重要性报道'], p.autoAI ? ['自动解读高重要性报道'] : []) +
        '<div class="metrics">' +
        metric('示例月预算', '¥ 30.00') +
        metric('示例用量', '¥ ' + (Object.keys(db.ai).length * 0.12).toFixed(2)) +
        '</div><button class="btn primary">保存 AI 设置</button></form>'
      );
    case 'ailog':
      return (
        Object.keys(db.ai)
          .filter((id) => byId(id))
          .reverse()
          .map((id) =>
            row(byId(id).title, '解读已完成 · 原文引用快照', 'aisnapshot:' + id, 'sparkle'),
          )
          .join('') || empty('暂无解读记录')
      );
    case 'dev':
      return (
        '<div class="metrics">' +
        metric('登记设备', '2') +
        metric('示例采集延迟', '42 秒') +
        '</div>' +
        subsection(
          '设备与送达',
          '<div class="logline"><b>本机浏览器</b><span>已登记 · 当前设备</span></div><div class="logline"><b>手机浏览器</b><span>已登记 · 示例设备</span></div>' +
            action('模拟测试送达', 'testdelivery', 'btn', 'bell'),
        ) +
        subsection(
          '本地诊断',
          '<p>当前时区：' +
            esc(localZone) +
            '</p><p>本地状态占用：' +
            Math.ceil(new Blob([JSON.stringify(db)]).size / 1024) +
            ' KB</p><p>已保存 ' +
            db.events.length +
            ' 个事件、' +
            db.links.length +
            ' 个报道关联。</p>',
        )
      );
    default:
      return '';
  }
}
function showSettings() {
  const entry = settingsEntries.find((x) => x[0] === route.id);
  let content;
  if (entry) {
    const title = esc(entry[1]);
    const heading = isMobile()
      ? `<div class="settingtitle"><span class="largeicon">${icon(entry[3], 24)}</span><h2>${title}</h2></div>`
      : `<nav class="settingtitle setting-path" aria-label="面包屑"><a href="#settings">设置</a>
          <span aria-hidden="true">/</span><h2 aria-current="page">${title}</h2></nav>`;
    content = '<div class="settingscard">' + heading + settingsBody(entry[0]) + '</div>';
  } else {
    const groups = settingsGroups.map(([name, items]) => {
      const rows = items
        .map(([key, title, description, glyph]) => row(title, description, 'setting:' + key, glyph))
        .join('');
      return '<section class="settingscard" aria-label="' + esc(name) + '">' + rows + '</section>';
    });
    if (isMobile())
      groups.push(
        '<section class="settingscard account-group" aria-label="账户">' +
          action('退出登录', 'logout', 'logout-row danger', 'logout') +
          '</section>',
      );
    content = '<div class="settingsgrid">' + groups.join('') + '</div>';
  }
  $('#page').innerHTML =
    '<div class="page-scroll"><div class="canvas settingscanvas">' + content + '</div></div>';
  if (entry?.[0] === 'appearance') bindReadingPrefs();
  const bind = (id, fn) => {
    const f = $('#' + id);
    if (f)
      f.onsubmit = (e) => {
        e.preventDefault();
        const d = new FormData(f);
        fn(d);
        save();
        const top = $('.page-scroll').scrollTop;
        showSettings();
        $('.page-scroll').scrollTop = top;
        notice('设置已保存');
      };
  };
  bind('reminderform', (d) => {
    for (const k of ['devices', 'scopeCats', 'funds']) db.prefs[k] = d.getAll(k);
    db.prefs.lead = +d.get('lead');
  });
  bind('pushform', (d) => {
    for (const k of ['reportCats', 'sectors', 'reportDevices']) db.prefs[k] = d.getAll(k);
  });
  bind('trendform', (d) => {
    db.prefs.sources = d.getAll('sources');
    db.prefs.keywords = d.get('keywords');
  });
  bind('aiform', (d) => {
    db.prefs.ai = d.has('ai');
    db.prefs.autoAI = d.has('autoAI');
    if (db.prefs.ai && db.prefs.autoAI) {
      for (const a of articles.filter((a) => a.importance === '高')) db.ai[a.id] = true;
    }
  });
}
handlers.aisnapshot = (id) => {
  const a = byId(id);
  modal(
    '解读与引用快照',
    '<h3>' +
      esc(a.title) +
      '</h3>' +
      a.body
        .slice(0, 2)
        .map(
          (p, i) =>
            '<p class="muted">引用 [' +
            (i + 1) +
            '] · 原文第 ' +
            (i + 1) +
            ' 段</p><blockquote>' +
            esc(p) +
            '</blockquote>',
        )
        .join('') +
      action('查看报道与解读', 'openaiarticle:' + id, 'btn', 'news'),
  );
};
handlers.openaiarticle = (id) => {
  handlers.close();
  handlers.article(id);
  const d = $('#ai-fold');
  if (d) {
    d.open = true;
    d.scrollIntoView({ block: 'start' });
  }
};
handlers.icspreview = () => {
  modal(
    'BLS 官方 ICS · 示例快照',
    '<p>消费价格指数发布</p><blockquote>DTSTART;TZID=America/New_York:' +
      dayAt(8).replaceAll('-', '') +
      'T083000<br>SUMMARY: Consumer Price Index</blockquote><p>快照中的事件已收录，可打开核对原始时刻。</p>' +
      action('打开已收录事件', 'openics', 'btn primary', 'calendar'),
  );
};
handlers.openics = () => {
  handlers.close();
  handlers.event('prices');
};
handlers.testdelivery = () => notice('本机已收到示例测试通知');

export { settingsEntries, showSettings };
