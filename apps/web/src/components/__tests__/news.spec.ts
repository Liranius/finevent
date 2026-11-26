import { describe, expect, it } from 'vitest';

import {
  firstSeenName,
  newsDayHeading,
  newsDetailTimes,
  newsRowTimes,
  newsTime,
  safeNewsURL,
  sourceName,
  topicNames,
} from '../../news';

describe('新闻来源与时间展示', () => {
  it('详情的两个时间精确到北京时间的分钟，仅同日省略第二个日期', () => {
    const first_seen = Date.parse('2026-12-31T16:00:45Z') / 1000;
    expect(newsDetailTimes({ published_at: first_seen - 30, first_seen })).toEqual({
      published: '2027-01-01 00:00 发布',
      recorded: '00:00 首次记录',
    });
    expect(newsDetailTimes({ published_at: first_seen - 60, first_seen })).toEqual({
      published: '2026-12-31 23:59 发布',
      recorded: '2027-01-01 00:00 首次记录',
    });
    expect(newsDetailTimes({ published_at: 0, first_seen })).toEqual({
      published: '发布时间未知',
      recorded: '2027-01-01 00:00 首次记录',
    });
    expect(newsDetailTimes({ published_at: first_seen, first_seen: 0 }).recorded).toBe(
      '首次记录时间未知',
    );
  });
  it('北京时间跨年仍显示昨天，更早的分组保留月日和必要的年份', () => {
    const midnight = Date.parse('2026-12-31T16:00:00Z');
    expect(newsDayHeading(midnight / 1000, midnight)).toBe('今天');
    expect(newsDayHeading(midnight / 1000 - 1, midnight)).toBe('昨天');
    expect(newsDayHeading(midnight / 1000 - 86401, midnight)).toBe('2026-12-30');
    expect(newsDayHeading(midnight / 1000, midnight + 3 * 86400000)).toBe('1月1日');
  });
  it('保留未知发布时间并统一使用北京时间', () => {
    expect(newsTime(0)).toBe('未知');
    expect(newsTime(null)).toBe('未知');
    expect(newsTime(Date.parse('2026-11-01T20:30:00Z') / 1000)).toBe('2026-11-02 04:30:00');
  });
  it('按北京时间识别跨年，保留发布时间的年份', () => {
    const item = {
      published_at: Date.parse('2026-12-31T15:59:59Z') / 1000,
      first_seen: Date.parse('2026-12-31T16:00:01Z') / 1000,
    };
    expect(newsRowTimes(item, false)).toEqual({
      day: '2027-01-01',
      clock: '00:00',
      secondary: '2026-12-31 23:59 发布',
      earlierPublication: '2026-12-31发布',
    });
    expect(newsRowTimes(item, true)).toEqual({
      day: '2026-12-31',
      clock: '23:59',
      secondary: '2027-01-01 00:00 首次记录',
      earlierPublication: '',
    });
  });
  it('北京时间同日及发布时间晚于首次记录时均不显示早先发布注记', () => {
    const first_seen = Date.parse('2026-11-11T17:00:00Z') / 1000;
    expect(newsRowTimes({ first_seen, published_at: first_seen - 1800 }, false).secondary).toBe(
      '00:30 发布',
    );
    expect(
      newsRowTimes({ first_seen, published_at: first_seen - 1800 }, false).earlierPublication,
    ).toBe('');
    expect(
      newsRowTimes({ first_seen, published_at: first_seen + 86400 }, false).earlierPublication,
    ).toBe('');
  });
  it('原文链接拒绝脚本、相对地址和内嵌凭据', () => {
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,test',
      '/admin',
      'https://user:pass@example.org',
    ])
      expect(safeNewsURL(url)).toBe('');
    expect(safeNewsURL('https://example.org/news?id=1')).toBe('https://example.org/news?id=1');
  });
  it('明确区分直接快讯和 TrendRadar 通道', () => {
    expect(sourceName('wallstreetcn')).toBe('华尔街见闻快讯');
    expect(sourceName('trendradar:wallstreetcn-quick')).toBe('华尔街见闻快讯 · TrendRadar');
    expect(sourceName('other')).toBe('other');
    expect(firstSeenName('wallstreetcn')).toBe('首次发现');
    expect(firstSeenName('trendradar:cls-telegraph')).toBe('上游首次记录');
    const topics = [
      { id: 'macro', name: '宏观经济' },
      { id: 'rates', name: '货币政策' },
    ];
    expect(topicNames(['rates', 'macro'], topics)).toBe('货币政策 - 宏观经济');
    expect(topicNames(['macro', 'rates'], topics, '、')).toBe('宏观经济、货币政策');
  });
});
