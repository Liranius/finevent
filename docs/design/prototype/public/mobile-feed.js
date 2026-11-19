import { render } from './app.js';
import { filterReportCatalog } from './catalog.js';
import { STORE, articles, baseDay, byId, esc } from './data.js';
import {
  activeChips,
  currentReportFilters,
  feedCards,
  filterActive,
  filterLabels,
  importantTab,
  reportFilterFields,
  searchReportContext,
  showReports,
  sortTypes,
} from './reports.js';
import { handlers, isMobile, route, state } from './state.js';
import {
  $,
  action,
  backToOrigin,
  capture,
  empty,
  go,
  ib,
  icon,
  mobileBackButton,
  notice,
} from './ui.js';

let mobileFeed = null;
const phoneReports = { tab: 'all', all: { top: 0, limit: 8 }, important: { top: 0, limit: 8 } };
const phoneSearch = { filters: { ...state.filters }, top: 0, limit: 8, expanded: false };
const phoneSessionKey = STORE + '.mobile-list';
const searchHistoryKey = STORE + '.search-history';

function restorePhoneReports() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(phoneSessionKey));
    if (!saved || saved.day !== baseDay) return;
    phoneReports.tab = saved.tab === 'important' ? 'important' : 'all';
    for (const tab of ['all', 'important']) {
      const view = saved[tab];
      if (Number.isFinite(view?.top) && Number.isInteger(view.limit)) {
        phoneReports[tab] = {
          top: Math.max(0, view.top),
          limit: Math.max(8, Math.min(articles.length, view.limit)),
        };
      }
    }
    for (const key of Object.keys(state.filters)) {
      if (typeof saved.filters?.[key] === 'string') state.filters[key] = saved.filters[key];
      const value = saved.search?.filters?.[key];
      if (typeof value === 'string') phoneSearch.filters[key] = value;
    }
    if (saved.search) {
      phoneSearch.top = Math.max(0, Number(saved.search.top) || 0);
      phoneSearch.limit = Math.max(8, Math.min(articles.length, Number(saved.search.limit) || 8));
      phoneSearch.expanded = saved.search.expanded === true;
    }
    // A saved source filter can predate the publication's name change.
    for (const filters of [state.filters, phoneSearch.filters]) {
      if (filters.source === '时序研究札记') filters.source = byId('liquid').source;
    }
  } catch {
    /* Storage may be unavailable; keep using the in-memory page state. */
  }
}
restorePhoneReports();
function savePhoneReports() {
  mobileFeed?.remember();
  try {
    sessionStorage.setItem(
      phoneSessionKey,
      JSON.stringify({
        ...phoneReports,
        filters: state.filters,
        search: phoneSearch,
        day: baseDay,
      }),
    );
  } catch {
    /* Storage may be unavailable; keep using the in-memory page state. */
  }
}
window.addEventListener('pagehide', savePhoneReports);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) savePhoneReports();
});

function changePhoneFilters(values) {
  const changed = Object.keys(values).filter((key) => state.filters[key] !== values[key]);
  if (!changed.length) return;
  Object.assign(state.filters, values);
  const tabs = changed.some((key) => key !== 'importance') ? ['all', 'important'] : ['all'];
  for (const tab of tabs) Object.assign(phoneReports[tab], { top: 0, limit: 8 });
}
function switchReportTab(tab) {
  if (phoneReports.tab === tab) return;
  mobileFeed?.remember();
  phoneReports.tab = tab;
  showReports();
}
function disposeMobileFeed() {
  if (mobileFeed) mobileFeed.dispose();
  mobileFeed = null;
}
function searchHistory() {
  try {
    const entries = JSON.parse(localStorage.getItem(searchHistoryKey));
    return Array.isArray(entries)
      ? entries.filter((value) => typeof value === 'string' && value.trim()).slice(0, 10)
      : [];
  } catch {
    return [];
  }
}
function saveSearchHistory(entries) {
  try {
    localStorage.setItem(searchHistoryKey, JSON.stringify(entries));
  } catch {
    /* Storage may be unavailable; keep using the in-memory page state. */
  }
}
function rememberKeyword(keyword) {
  if (!keyword) return;
  saveSearchHistory(
    [
      keyword,
      ...searchHistory().filter((item) => item.toLocaleLowerCase() !== keyword.toLocaleLowerCase()),
    ].slice(0, 10),
  );
}
function paintSearchHistory() {
  const entries = searchHistory();
  $('#recent-searches').innerHTML = entries.length
    ? '<div class="recent-heading"><h2>最近搜索</h2>' +
      action('清空', 'clearhistory', 'btn text') +
      '</div><div class="recent-words">' +
      entries
        .map(
          (word, index) =>
            '<div class="recent-word"><button type="submit" name="keyword" value="' +
            esc(word) +
            '">' +
            esc(word) +
            '</button>' +
            '<button type="button" aria-label="删除关键词 ' +
            esc(word) +
            '" data-do="deletekeyword:' +
            index +
            '">' +
            icon('close', 14) +
            '</button></div>',
        )
        .join('') +
      '</div>'
    : '<p class="recent-empty">暂无最近搜索</p>';
}
handlers.clearhistory = () => {
  saveSearchHistory([]);
  paintSearchHistory();
};
handlers.deletekeyword = (index) => {
  saveSearchHistory(searchHistory().filter((_, i) => i !== Number(index)));
  paintSearchHistory();
};
handlers.search = () => {
  if (route.id === 'search') return;
  capture();
  if (!searchReportContext()) {
    phoneSearch.top = 0;
    phoneSearch.limit = 8;
    phoneSearch.expanded = false;
  }
  go('reports/search');
};
handlers.closesearch = () => backToOrigin('reports');
function submitPhoneSearch(value) {
  const keyword = value.trim();
  if (phoneSearch.filters.q !== keyword) {
    phoneSearch.top = 0;
    phoneSearch.limit = 8;
  }
  phoneSearch.filters.q = keyword;
  rememberKeyword(keyword);
  if (history.state?.from === 'reports/results') {
    history.back();
    return;
  }
  history.replaceState({ from: history.state?.from, searchContext: true }, '', '#reports/results');
  render();
}
function moveSearchBar(toolbar) {
  const slot = $('#desktop-search-slot');
  if (slot) slot.replaceChildren(toolbar);
}
function searchBoxWithBack(command, content) {
  const back = mobileBackButton('reports', command);
  if (isMobile()) return back + '<div class="searchbox">' + content + '</div>';
  return '<div class="searchbox">' + back + content + '</div>';
}
function showSearchInput() {
  const filters = phoneSearch.filters;
  const inputField = `<input id="search-query" form="search-input-form" type="search" enterkeyhint="search" autocomplete="off" maxlength="160"
   aria-label="搜索标题或正文" placeholder="搜索标题或正文" value="${esc(filters.q)}">
   <button type="button" class="clear-query" aria-label="清空关键词">${icon('close', 18)}</button>`;
  $('#page').innerHTML = `<section id="phone-search-page" aria-label="搜索报道">
   <form id="search-input-form" role="search" novalidate>
     <div class="search-topbar">
       ${searchBoxWithBack('closesearch', inputField)}
       <button type="button" class="search-filter" aria-controls="search-filters">${isMobile() ? icon('filter', 20) : '筛选'}</button>
     </div>
     <div class="search-options">
       <section id="search-filters" aria-label="高级筛选">
         ${reportFilterFields(filters)}
         <p class="filter-error" id="date-range-error" role="alert" hidden></p>
         <div class="filter-actions">
           <button type="button" class="btn text reset-filters">清除筛选</button>
           <button type="submit" class="btn primary see-results"></button>
         </div>
       </section>
       <div id="recent-searches"></div>
     </div>
   </form></section>`;
  paintSearchHistory();
  const form = $('#search-input-form'),
    input = $('#search-query'),
    panel = $('#search-filters');
  const toggle = $('.search-filter', form),
    clear = $('.clear-query', form),
    error = $('.filter-error', panel);
  function refreshControls() {
    const active = Object.keys(filterLabels).some((key) => filterActive(key, filters[key]));
    toggle.classList.toggle('has-filters', active);
    toggle.setAttribute('aria-label', active ? '筛选，已有生效条件' : '筛选');
    toggle.setAttribute('aria-expanded', String(phoneSearch.expanded));
    panel.hidden = !phoneSearch.expanded;
    clear.hidden = !input.value;
    const preview = { ...filters, q: input.value.trim() };
    $('.see-results', panel).textContent = error.hidden
      ? '查看 ' + filterReportCatalog(articles, preview).length + ' 篇报道'
      : '查看结果';
  }
  function changeFilters() {
    const values = Object.fromEntries(new FormData(form));
    const { from, to } = form.elements;
    let invalid = [from, to].find((field) => field.validity.badInput);
    let message = '';
    if (invalid) {
      message = '请填写完整、有效的日期。';
    } else if (Boolean(from.value) !== Boolean(to.value)) {
      invalid = from.value ? to : from;
      message = from.value ? '请补全结束日期。' : '请补全开始日期。';
    } else if (from.valueAsNumber > to.valueAsNumber) {
      invalid = to;
      message = '结束日期不能早于开始日期。';
    }
    error.textContent = message;
    error.hidden = !invalid;
    for (const field of [from, to]) field.setAttribute('aria-invalid', String(field === invalid));
    if (invalid) {
      delete values.from;
      delete values.to;
    }
    if (Object.keys(values).some((key) => filters[key] !== values[key])) {
      Object.assign(filters, values);
      phoneSearch.top = 0;
      phoneSearch.limit = 8;
    }
    refreshControls();
    return invalid;
  }
  toggle.onclick = () => {
    phoneSearch.expanded = !phoneSearch.expanded;
    refreshControls();
    $('.search-options', form).scrollTop = 0;
  };
  panel.onchange = changeFilters;
  $('.reset-filters', panel).onclick = () => {
    for (const control of panel.querySelectorAll('[name]'))
      control.value = control.name === 'sort' ? sortTypes[0] : '';
    changeFilters();
  };
  input.oninput = refreshControls;
  clear.onclick = () => {
    input.value = '';
    refreshControls();
    input.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const invalid = changeFilters();
    if (invalid) {
      phoneSearch.expanded = true;
      refreshControls();
      invalid.focus();
      return;
    }
    const button = event.submitter;
    submitPhoneSearch(button?.name === 'keyword' ? button.value : input.value);
  };
  refreshControls();
  moveSearchBar($('.search-topbar', form));
  input.focus({ preventScroll: true });
  input.setSelectionRange?.(input.value.length, input.value.length);
}

function showReportFeed(results = false) {
  const desktop = !isMobile();
  const filters = results ? phoneSearch.filters : state.filters;
  const important = importantTab();
  const view = results ? phoneSearch : phoneReports[phoneReports.tab];
  const effectiveFilters = currentReportFilters();
  const prompt = '搜索标题或正文';
  const searchEntry =
    '<button type="button" id="list-query" class="search-entry searchbox" data-do="search">' +
    icon('search', 19) +
    '<span class="placeholder">' +
    prompt +
    '</span></button>';
  const refreshButton =
    desktop && !results
      ? '<div class="feed-refresh">' + ib('刷新报道', 'refresh', 'refresh') + '</div>'
      : '';
  const resultQuery = `<button type="button" class="result-query" id="result-query" data-do="search"
   aria-label="修改搜索，${esc(filters.q || prompt)}">${desktop ? '' : icon('search', 19)}<span>${esc(filters.q || prompt)}</span></button>`;
  const resultHeader = `<div class="result-toolbar"><div class="search-topbar">${searchBoxWithBack('backdetail', resultQuery)}</div></div>`;
  const listHeader =
    (desktop ? '' : '<div class="search-home">' + searchEntry + '</div>') +
    '<div class="feed-dock"><div class="feedtoggle">' +
    '<button class="feedtab ' +
    (important ? '' : 'on') +
    '" aria-pressed="' +
    !important +
    '" data-do="allreports">全部</button>' +
    '<button class="feedtab ' +
    (important ? 'on' : '') +
    '" aria-pressed="' +
    important +
    '" data-do="important">重要</button>' +
    '<small class="feed-count"></small><button class="dock-search iconbtn" type="button" data-do="search" aria-label="搜索报道">' +
    icon('search', 19) +
    '</button></div></div>';
  const result = filterReportCatalog(articles, effectiveFilters);
  $('#page').innerHTML =
    '<div class="reports"><section class="feed phone-feed ' +
    (results ? 'search-results' : '') +
    '" aria-label="' +
    (results ? '搜索结果' : '报道列表') +
    '">' +
    (results ? resultHeader : '') +
    '<div id="feed-scroll">' +
    (results ? '' : listHeader) +
    '<div class="feed-results">' +
    (results
      ? '<div class="result-summary" role="status" aria-live="polite"><span>搜索结果</span><span class="feed-count"></span></div>'
      : '<div class="chips"></div>') +
    '<div class="phone-rows"></div><div class="page-status" aria-live="polite"></div><div class="page-sentinel" aria-hidden="true"></div></div></div>' +
    '<div class="pull-indicator" role="status" hidden></div></section>' +
    refreshButton +
    '</div>';
  if (results && desktop) moveSearchBar($('.result-toolbar .search-topbar'));

  const feed = $('.phone-feed'),
    scroll = $('#feed-scroll'),
    home = $('.search-home');
  const rows = $('.phone-rows'),
    status = $('.page-status'),
    sentinel = $('.page-sentinel'),
    indicator = $('.pull-indicator');
  let shown = 0,
    request = null,
    failure = '',
    touch = null;
  let disposed = false,
    observer = null;
  const disposals = new AbortController();
  const on = (node, type, listener, options = {}) =>
    node.addEventListener(type, listener, { ...options, signal: disposals.signal });

  function syncHeader() {
    if (home) feed.classList.toggle('collapsed', scroll.scrollTop >= home.offsetHeight - 1);
  }
  function remember() {
    if (scroll.clientHeight) view.top = scroll.scrollTop;
  }
  function showChips() {
    if (results) return;
    const keyword = filters.q
      ? '<button class="chip" data-do="removefilter:q" aria-label="移除关键词">关键词 · ' +
        esc(filters.q) +
        ' ' +
        icon('close', 13) +
        '</button>'
      : '';
    $('.chips', feed).innerHTML = keyword + activeChips();
  }
  function paintRows() {
    shown = Math.min(view.limit, result.length);
    rows.innerHTML = shown
      ? feedCards(result.slice(0, shown), '', effectiveFilters)
      : empty('没有匹配的报道', '调整关键词或移除筛选条件。');
    $('.feed-count', feed).textContent = result.length + ' 篇';
    status.replaceChildren();
    sentinel.hidden = shown >= result.length;
    showChips();
    if (observer) {
      observer.unobserve(sentinel);
      observer.observe(sentinel);
    }
  }
  function abortRequest() {
    request?.abort();
    request = null;
    failure = '';
    indicator.hidden = true;
  }
  async function fetchPage(refresh = false) {
    if (disposed || request || (!refresh && shown >= result.length)) return;
    const start = refresh ? 0 : shown,
      count = refresh ? 8 : 6;
    const controller = new AbortController();
    request = controller;
    failure = '';
    const params = new URLSearchParams({
      ...effectiveFilters,
      day: baseDay,
      offset: String(start),
      count: String(count),
    });
    if (refresh) {
      indicator.textContent = '正在刷新…';
      indicator.hidden = false;
      status.replaceChildren();
    } else status.textContent = '正在加载…';
    try {
      const response = await fetch('/api/reports?' + params, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw Error('page unavailable');
      const page = await response.json();
      if (request !== controller || disposed) return;
      if (
        page.total !== result.length ||
        !Array.isArray(page.items) ||
        page.items.length !== Math.min(count, page.total - start) ||
        page.items.some((article, i) => article.id !== result[start + i]?.id)
      )
        throw Error('page changed');
      if (refresh) {
        view.limit = count;
        paintRows();
        scroll.scrollTop = 0;
        notice('报道已刷新');
      } else {
        const previous = result[start - 1];
        const lastDay = previous
          ? (filters.sort === sortTypes[2] ? previous.pub : previous.record).slice(0, 10)
          : '';
        rows.insertAdjacentHTML('beforeend', feedCards(page.items, lastDay, effectiveFilters));
        shown += page.items.length;
        view.limit = Math.max(view.limit, shown);
        status.replaceChildren();
        sentinel.hidden = shown >= page.total;
      }
    } catch {
      if (controller.signal.aborted || disposed || request !== controller) return;
      failure = refresh ? 'refresh' : 'more';
      if (refresh) {
        indicator.hidden = false;
        indicator.innerHTML = '刷新失败 <button type="button">重试</button>';
      } else status.innerHTML = '加载失败 <button type="button">重试</button>';
    } finally {
      if (request === controller) {
        request = null;
        if (failure !== 'refresh') indicator.hidden = true;
      }
    }
  }

  paintRows();
  scroll.scrollTop = view.top;
  syncHeader();
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !failure && !sentinel.hidden)
        fetchPage(false);
    },
    { root: scroll, rootMargin: '0px 0px 36px 0px' },
  );
  observer.observe(sentinel);
  on(
    scroll,
    'scroll',
    () => {
      remember();
      syncHeader();
    },
    { passive: true },
  );
  on(status, 'click', (event) => {
    if (event.target.closest('button') && failure === 'more') fetchPage(false);
  });
  on(indicator, 'click', (event) => {
    if (event.target.closest('button') && failure === 'refresh') fetchPage(true);
  });
  on(
    scroll,
    'touchstart',
    (e) => {
      touch = null;
      if (
        scroll.scrollTop > 0 ||
        request ||
        e.touches.length !== 1 ||
        e.target.closest('.phone-search,.feed-dock')
      )
        return;
      touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, distance: 0 };
    },
    { passive: true },
  );
  on(
    scroll,
    'touchmove',
    (e) => {
      if (!touch) return;
      const dy = e.touches[0].clientY - touch.y,
        dx = Math.abs(e.touches[0].clientX - touch.x);
      if (e.touches.length !== 1 || dy < 0 || dx > Math.max(10, dy) || scroll.scrollTop > 0) {
        touch = null;
        indicator.hidden = true;
        return;
      }
      if (dy < 8) return;
      if (e.cancelable) e.preventDefault();
      touch.distance = dy;
      indicator.textContent = dy >= 72 ? '松开刷新' : '下拉刷新';
      indicator.hidden = false;
    },
    { passive: false },
  );
  on(
    scroll,
    'touchend',
    () => {
      if (!touch) return;
      const trigger = touch.distance >= 72;
      touch = null;
      indicator.hidden = true;
      if (trigger) fetchPage(true);
    },
    { passive: true },
  );
  on(
    scroll,
    'touchcancel',
    () => {
      touch = null;
      if (!request) indicator.hidden = true;
    },
    { passive: true },
  );

  mobileFeed = {
    refresh: () => fetchPage(true),
    remember,
    dispose() {
      disposed = true;
      observer.disconnect();
      disposals.abort();
      abortRequest();
    },
  };
}

export {
  changePhoneFilters,
  disposeMobileFeed,
  mobileFeed,
  phoneReports,
  phoneSearch,
  savePhoneReports,
  showReportFeed,
  showSearchInput,
  switchReportTab,
};
