import { render } from './app.js';
import { filterReportCatalog } from './catalog.js';
import {
  articles,
  byId,
  cats,
  db,
  esc,
  eventById,
  md,
  relativeDay,
  save,
  sourcePeers,
  stamp,
  unique,
} from './data.js';
import {
  changePhoneFilters,
  disposeMobileFeed,
  phoneReports,
  phoneSearch,
  showReportFeed,
  showSearchInput,
  switchReportTab,
} from './mobile-feed.js';
import { handlers, isMobile, route, state, themeNames } from './state.js';
import {
  $,
  $$,
  action,
  applyTheme,
  backToOrigin,
  badge,
  capture,
  chrome,
  field,
  fold,
  icon,
  mobileBackButton,
  modal,
  navigate,
  notice,
  option,
  row,
  sourceLink,
} from './ui.js';

const filterLabels = {
  cat: '类别',
  sector: '行业',
  importance: '重要性',
  source: '来源',
  from: '首次记录自',
  to: '首次记录至',
  sort: '排序',
};
const sortTypes = ['首次记录从新到旧', '首次记录从旧到新', '发布时间从新到旧'];
const filterActive = (key, value) => value && !(key === 'sort' && value === sortTypes[0]);
const summaries = {
  repo: '7 天期中标利率维持 1.40%。当日有 1200 亿元逆回购到期。',
  industry: '通用设备与电气机械生产改善，装备制造业继续支撑工业增长。',
  fund: '新一轮开放期可办理申购和赎回，非交易日与提前结束条款见公告。',
  liquid: '本期投放 1800 亿元，到期 1200 亿元。两项数据共同反映当日资金变化。',
  trade: '机电产品仍是出口的主要类别，月报同步更新各贸易方式的占比。',
  fed: '声明发布时间以美东时间列示。声明和会议纪要分别登记。',
  energy: '电网项目更新设备交付安排，新签订单将按工程进度执行。',
  bond: '季报列出期末债券组合及久期，利率债和信用债配置有所调整。',
  cpi: '月度发布将分别列出服务与商品价格的同比、环比变动。',
  chip: '新设备进入验证和试产阶段，实际产量仍取决于客户验证进度。',
  deposit: '新版说明列明起息日、产品期限及提前支取条件。',
  retail: '新日程列出月度零售数据的披露安排，并附线上零售统计范围。',
};
function searchReportContext() {
  return (
    route.page === 'reports' &&
    (route.id === 'results' ||
      (route.id === 'search' && history.state?.from === 'reports/results') ||
      !!history.state?.searchContext)
  );
}
function importantTab() {
  return !searchReportContext() && phoneReports.tab === 'important';
}
function reportFilters() {
  return searchReportContext() ? phoneSearch.filters : state.filters;
}
function currentReportFilters() {
  const filters = reportFilters();
  return importantTab() ? { ...filters, importance: '高' } : filters;
}
function matches() {
  return filterReportCatalog(articles, currentReportFilters());
}
function activeChips() {
  return Object.entries(reportFilters())
    .filter(([k, v]) => k !== 'q' && !(k === 'importance' && importantTab()) && filterActive(k, v))
    .map(
      ([k, v]) =>
        '<button class="chip" data-do="removefilter:' +
        k +
        '" aria-label="移除' +
        filterLabels[k] +
        '条件">' +
        esc(filterLabels[k] + ' · ' + v) +
        icon('close', 13) +
        '</button>',
    )
    .join('');
}
function feedCards(list, previousDay = '', filters = currentReportFilters()) {
  return list
    .map((article) => {
      const time = filters.sort === sortTypes[2] ? article.pub : article.record;
      const day = time.slice(0, 10);
      const dateLabel =
        day !== previousDay
          ? `<h3 class="daylabel"><time datetime="${day}">${relativeDay(day)}</time></h3>`
          : '';
      previousDay = day;
      const late = article.pub.slice(0, 10) !== article.record.slice(0, 10);
      const priority =
        article.importance === '高'
          ? `<button class="highflag" data-do="rule:${article.id}" aria-label="查看重要性依据">重要</button>`
          : '';
      const thumb =
        article.id === 'repo'
          ? '<img class="story-thumb" src="pbc.jpg" alt="" width="85" height="72">'
          : '';
      return `${dateLabel}<div class="story">
     <button type="button" class="storybtn" data-do="article:${article.id}">
       <span class="storymeta"><span>${esc(article.source)}</span>
         <time title="首次记录 ${stamp(article.record)}">${article.record.slice(11)}</time></span>
       <span class="story-content"><span class="story-text"><strong>${esc(article.title)}</strong>
         <span class="snippet">${esc(summaries[article.id] || article.body[0])}</span></span>${thumb}</span>
       ${late ? '<span class="original-date">' + md(article.pub) + ' 发布</span>' : ''}
     </button>${priority}
   </div>`;
    })
    .join('');
}
function showReports() {
  disposeMobileFeed();
  if (route.id === 'search') {
    showSearchInput();
    return;
  }
  const article = byId(route.id);
  if (article) {
    const list = matches();
    $('#page').innerHTML =
      `<div class="reports reading"><section id="reader" aria-label="报道详情">${reader(article)}</section>
     <nav class="reader-turns" aria-label="报道换篇">${turnButtons(article, list, isMobile())}</nav></div>`;
    const pane = $('#reader'),
      saved = history.state;
    if (Array.isArray(saved?.readerFolds)) {
      for (const section of $$('details[id]', pane))
        section.open = saved.readerFolds.includes(section.id);
    }
    pane.scrollTop = saved?.readerTop || 0;
    return;
  }
  showReportFeed(route.id === 'results');
}
function articlePhoto() {
  return `<figure class="editorial-photo">
   <img src="pbc.jpg" width="1280" height="1026"
     alt="北京金融街的中国人民银行总行大楼，玻璃与石材立面在街角交汇。">
   <figcaption><span>中国人民银行总行，北京。2025 年资料照片</span>
     <a href="https://commons.wikimedia.org/wiki/File:Beijing_PBC_NewHQ.jpg" target="_blank" rel="noopener">Boubloub / Wikimedia Commons</a></figcaption>
 </figure>`;
}
function headline(title) {
  const split = title.indexOf('，');
  if (split < 0) return esc(title);
  return (
    '<span class="headline-clause">' +
    esc(title.slice(0, split + 1)) +
    '</span><wbr><span class="headline-clause">' +
    esc(title.slice(split + 1)) +
    '</span>'
  );
}
function aiBox(a) {
  const ready = db.ai[a.id];
  if (!ready)
    return (
      '<p>' +
      (db.prefs.ai
        ? '可根据本篇报道生成解读，并保留引用段落。'
        : 'AI 解读已关闭。可在设置中开启。') +
      '</p>' +
      (db.prefs.ai
        ? action('请求本篇解读', 'requestai:' + a.id, 'btn primary', 'sparkle')
        : action('打开 AI 设置', 'setting:ai', 'btn'))
    );
  const lines =
    a.id === 'repo'
      ? ['本次操作期限为 7 天，利率维持 1.40%。', '投放量扣除当日到期量后，净投放为 600 亿元。']
      : a.body.slice(0, 2).map((p) => p.split('。')[0] + '。');
  return lines
    .map(
      (t, i) =>
        '<p>' +
        esc(t) +
        ' <button class="citation" data-do="cite:' +
        i +
        '" aria-label="核对引用 ' +
        (i + 1) +
        '">[' +
        (i + 1) +
        ']</button></p>',
    )
    .join('');
}
function turnButtons(article, list, withLabels = false) {
  const index = list.findIndex((item) => item.id === article.id);
  return [-1, 1]
    .map((offset) => {
      const item = index >= 0 ? list[index + offset] : null;
      const label = offset < 0 ? '上一篇' : '下一篇',
        arrow = icon(offset < 0 ? 'prev' : 'next', 19);
      const content = withLabels ? (offset < 0 ? arrow + label : label + arrow) : arrow;
      const command = item ? 'data-do="turnarticle:' + item.id + '"' : 'disabled';
      return `<button class="${withLabels ? 'turn' : 'iconbtn'}" ${command} aria-label="${label}" title="${label}">${content}</button>`;
    })
    .join('');
}
function reader(article) {
  const peers = sourcePeers[article.id] || [];
  const linked = db.links.filter((link) => link.article === article.id && eventById(link.event));
  const details = `
   <h4>规则依据</h4><p>${esc(article.rule)}</p>
   <h4>跨来源报道</h4>
   ${peers.length ? peers.map((id) => row(byId(id).title, byId(id).source, 'article:' + id, 'news')).join('') : '<p>暂无其他来源的报道。</p>'}
   <h4>历史修订</h4><p>${esc(stamp(article.record))}　首次收录并保存原文。</p>
   ${article.id === 'repo' ? '<p>收录后 8 分钟　补充到期规模的原文对照。</p>' : ''}`;
  const linkedRows = linked
    .map((link) => row(eventById(link.event).title, link.reason, 'event:' + link.event, 'calendar'))
    .join('');
  const published =
    article.pub.slice(0, 10) === article.record.slice(0, 10)
      ? article.record.slice(11)
      : stamp(article.record);
  const paragraphs = article.body
    .map(
      (text, i) =>
        `<p id="para-${i}" tabindex="-1">${esc(text)}</p>
    ${article.id === 'repo' && i === 0 ? articlePhoto() : ''}`,
    )
    .join('');
  const backBar = isMobile()
    ? '<div class="readbar">' + mobileBackButton('reports', 'returnfeed') + '</div>'
    : '';
  return `${backBar}
   <article class="paper">
     <header class="article-head">
       <div class="kicker">${esc(article.cat)}</div>
       <h2>${headline(article.title)}</h2>
       <div class="byline"><b>${esc(article.source)}</b><span class="byline-sep">/</span>${sourceLink(article)}</div>
       <div class="timestamps"><time title="发布时间 ${stamp(article.pub)}">${esc(stamp(article.pub))} 发布</time>
         <span title="首次记录 ${stamp(article.record)}">${esc(published)} 首次记录</span></div>
     </header>
     <div class="prose">${paragraphs}</div>
     <footer class="readextras">
       ${fold('AI 解读与引用', 'book', aiBox(article), false, 'ai-fold')}
       ${fold('来源、规则与修订', 'history', details, false, 'sources-fold')}
       <section class="related"><div class="related-head"><h3>关联日程</h3>
         ${action('关联已有事件', 'linkevent:' + article.id, 'btn plain', 'plus')}</div>${linkedRows}</section>
     </footer>
   </article>`;
}
function applyReadingPrefs() {
  const root = document.documentElement;
  const size = [16, 18, 20, 22].includes(db.prefs.readSize) ? db.prefs.readSize : 18;
  root.style.setProperty('--reading-size', size + 'px');
  root.dataset.articleFont = db.prefs.readFont === 'serif' ? 'serif' : 'sans';
  root.classList.toggle('text-only', db.prefs.readImages === false);
}
function readingPrefsForm() {
  const size = db.prefs.readSize || 18;
  const choices = (label, name, items, value) =>
    `<fieldset class="reading-choice"><legend>${label}</legend><div>${items
      .map(
        ([key, title]) =>
          `<label><input type="radio" name="${name}" value="${key}" ${String(key) === String(value) ? 'checked' : ''}>
         <span>${title}</span></label>`,
      )
      .join('')}</div></fieldset>`;
  return `<form id="reading-prefs">
   ${choices(
     '正文字号',
     'size',
     [
       [16, '小'],
       [18, '标准'],
       [20, '大'],
       [22, '特大'],
     ],
     size,
   )}
   ${choices(
     '正文字体',
     'font',
     [
       ['sans', '黑体'],
       ['serif', '宋体'],
     ],
     db.prefs.readFont || 'sans',
   )}
   ${choices('外观', 'theme', Object.entries(themeNames), db.prefs.theme)}
   <label class="image-pref"><input name="photos" type="checkbox" ${db.prefs.readImages !== false ? 'checked' : ''}>显示报道配图</label>
   <p class="type-sample">市场流动性与公开市场操作</p></form>`;
}
function bindReadingPrefs() {
  $('#reading-prefs').onchange = (event) => {
    const form = event.currentTarget;
    db.prefs.readSize = Number(form.elements.size.value);
    db.prefs.readFont = form.elements.font.value;
    db.prefs.theme = form.elements.theme.value;
    db.prefs.readImages = form.elements.photos.checked;
    save();
    applyReadingPrefs();
    applyTheme();
    chrome();
  };
}
applyReadingPrefs();
handlers.article = (id) => {
  const target = 'reports/' + id;
  if (route.page === 'calendar' && history.state?.from === target) {
    history.back();
    return;
  }
  navigate(target);
};
handlers.turnarticle = (id) => {
  history.replaceState({ ...history.state, readerTop: 0, readerFolds: [] }, '', '#reports/' + id);
  render();
};
handlers.returnfeed = () => backToOrigin('reports');
handlers.allreports = () => switchReportTab('all');
handlers.important = () => switchReportTab('important');
handlers.removefilter = (key) => {
  changePhoneFilters({ [key]: key === 'sort' ? sortTypes[0] : '' });
  showReports();
};
handlers.rule = (id) => {
  const a = byId(id);
  modal(
    '重要性依据',
    '<div class="tags">' +
      badge(a.cat) +
      badge(a.sector) +
      '</div><h3>' +
      esc(a.title) +
      '</h3><p>' +
      esc(a.rule) +
      '</p><p class="muted">规则重要性 · ' +
      esc(a.importance) +
      '</p>',
  );
};
function reportFilterFields(filters) {
  const select = (key, values) =>
    field(
      filterLabels[key],
      '<select name="' + key + '">' + option(values, filters[key]) + '</select>',
    );
  return (
    '<div class="formgrid">' +
    select('cat', ['', ...cats]) +
    select('sector', ['', ...unique(articles.map((a) => a.sector))]) +
    select('importance', ['', '高', '普通']) +
    select('source', ['', ...unique(articles.map((a) => a.source))]) +
    field(
      '首次记录 · 开始',
      '<input type="date" name="from" aria-describedby="date-range-error" value="' +
        esc(filters.from) +
        '">',
    ) +
    field(
      '首次记录 · 结束',
      '<input type="date" name="to" aria-describedby="date-range-error" value="' +
        esc(filters.to) +
        '">',
    ) +
    '</div>' +
    select('sort', sortTypes)
  );
}
handlers.requestai = (id) => {
  if (!db.prefs.ai) return;
  db.ai[id] = true;
  save();
  const f = $('#ai-fold');
  if (f) {
    $('.foldbody', f).innerHTML = aiBox(byId(id));
    f.open = true;
  }
  notice('示例解读已生成');
};
handlers.cite = (i) => {
  const p = $('#para-' + Number(i));
  if (!p) return;
  p.focus({ preventScroll: true });
  p.scrollIntoView({ block: 'center', behavior: 'smooth' });
  p.classList.add('highlight');
  setTimeout(() => p.classList.remove('highlight'), 3000);
};
handlers.linkevent = (id) => {
  modal(
    '关联已有事件',
    '<form id="linkform">' +
      field(
        '查找日程',
        '<input id="eventsearch" type="search" placeholder="搜索事件标题、基金或类别">',
      ) +
      '<div id="candidates" class="candidates"></div>' +
      field(
        '关联依据',
        '<textarea required name="reason" rows="3" placeholder="说明报道中的哪一段与该事件有关"></textarea>',
      ) +
      '<div class="actions"><button class="btn primary">保存关联</button></div></form>',
  );
  const choices = () => {
    const q = $('#eventsearch').value.trim(),
      ev = db.events.filter(
        (e) =>
          [e.title, e.cat, e.fund].join(' ').includes(q) &&
          !db.links.some((l) => l.article === id && l.event === e.id),
      );
    $('#candidates').innerHTML =
      ev
        .map(
          (e) =>
            '<label><input required type="radio" name="event" value="' +
            esc(e.id) +
            '"><span><strong>' +
            esc(e.title) +
            '</strong><small>' +
            esc(e.date) +
            ' · ' +
            esc(e.cat) +
            '</small></span></label>',
        )
        .join('') || '<p class="muted">没有可关联的匹配事件。</p>';
  };
  choices();
  $('#eventsearch').oninput = choices;
  $('#linkform').onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(e.target),
      ev = data.get('event'),
      reason = String(data.get('reason')).trim();
    if (!ev || !reason) {
      notice('请选择事件并填写关联依据');
      return;
    }
    db.links.push({ article: id, event: ev, reason });
    save();
    handlers.close();
    capture();
    showReports();
    notice('已保存关联，可从报道和事件双向打开');
  };
};

export {
  activeChips,
  bindReadingPrefs,
  currentReportFilters,
  feedCards,
  filterActive,
  filterLabels,
  importantTab,
  readingPrefsForm,
  reportFilterFields,
  searchReportContext,
  showReports,
  sortTypes,
};
