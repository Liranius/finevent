import { today } from './data.js';

const mql = matchMedia('(max-width: 849px)');
const isMobile = () => mql.matches;
const labels = { reports: '报道', calendar: '财经日历', settings: '设置' };
const themeNames = { system: '跟随系统', light: '日间', dark: '夜间' };
const handlers = {};
const state = {
  filters: {
    q: '',
    cat: '',
    sector: '',
    importance: '',
    source: '',
    from: '',
    to: '',
    sort: '首次记录从新到旧',
  },
  calDate: today(),
  calMonth: today().slice(0, 7),
  calMode: null,
  calCats: [],
};
const route = {};

export { handlers, isMobile, labels, mql, route, state, themeNames };
