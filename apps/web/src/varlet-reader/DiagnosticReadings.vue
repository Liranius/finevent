<script setup lang="ts">
import { Alert as VarAlert, Card as VarCard, Cell as VarCell } from '@varlet/ui';
import { computed } from 'vue';

import type { Status } from '../api';
import { newsTime, safeNewsURL, sourceName } from '../news';

const props = defineProps<{ tab: string; status: Status }>();
const latest = computed(() => props.status.resources[0]);
function memory(bytes: number | undefined) {
  return bytes ? (bytes / 1048576).toFixed(1) + ' MiB' : '待采样';
}
</script>

<template>
  <template v-if="tab === 'sources'">
    <VarAlert
      v-if="!status.collection_enabled"
      variant="tonal"
      message="当前服务未开启来源采样。"
    />
    <section class="appearance-section" aria-label="近七天入库时效">
      <h2>近七天入库时效</h2>
      <VarCard variant="filled">
        <p class="settings-hint">
          目标 3–5 分钟。首次拉取的历史消息和发布时间未知的报道不计入延迟。
        </p>
        <p v-if="!status.latencies.length" class="settings-hint">尚无有效时效样本。</p>
        <VarCell
          v-for="(s, i) in status.latencies"
          :key="s.source"
          :border="i < status.latencies.length - 1"
        >
          <strong>{{ sourceName(s.source) }}</strong>
          <dl class="diagnostic-values">
            <dt>有效样本</dt>
            <dd>{{ s.samples }}</dd>
            <dt>P50 / P95</dt>
            <dd>{{ s.samples ? s.p50_seconds + ' 秒 / ' + s.p95_seconds + ' 秒' : '—' }}</dd>
            <dt>5 分钟内</dt>
            <dd>{{ s.samples ? Math.round(s.within_5_minutes * 100) + '%' : '—' }}</dd>
            <dt>发布时间未知</dt>
            <dd>{{ s.unknown_publication }}</dd>
            <template v-if="s.clock_errors"
              ><dt>时钟异常</dt>
              <dd>{{ s.clock_errors }}</dd></template
            >
          </dl>
        </VarCell>
      </VarCard>
    </section>
    <section class="appearance-section" aria-label="采集覆盖">
      <h2>采集覆盖</h2>
      <p v-if="!status.coverage.length">暂无采集覆盖记录。</p>
      <ul v-else class="delivery-list">
        <li v-for="(item, i) in status.coverage" :key="item.source">
          <VarCell :border="i < status.coverage.length - 1">
            <strong>{{ sourceName(item.source) }}</strong>
            <p>{{ item.successes }}/{{ item.polls }} 次成功 · {{ item.gaps }} 次缺口</p>
            <p class="delivery-detail">
              {{ newsTime(item.first_poll) }} — {{ newsTime(item.last_poll) }}
            </p>
          </VarCell>
        </li>
      </ul>
    </section>
    <section class="appearance-section" aria-label="采集记录">
      <h2>采集记录</h2>
      <p v-if="!status.polls.length">暂无采集记录。</p>
      <ol v-else class="delivery-list">
        <li v-for="(poll, i) in status.polls" :key="poll.id">
          <VarCell :border="i < status.polls.length - 1">
            <div class="delivery-meta">
              <strong>{{ sourceName(poll.source) }}</strong
              ><span>{{ newsTime(poll.completed) }}</span>
            </div>
            <p :class="{ 'delivery-error': !poll.success }">
              {{
                poll.success
                  ? '新增 ' + poll.added + ' · 修订 ' + poll.changed
                  : poll.error || '采集失败'
              }}
            </p>
            <p v-if="poll.gap" class="delivery-error">{{ poll.gap }}</p>
          </VarCell>
        </li>
      </ol>
    </section>
    <section class="appearance-section" aria-label="最近发现">
      <h2>最近发现</h2>
      <p v-if="!status.news.length">暂无新发现的报道。</p>
      <ol v-else class="delivery-list">
        <li v-for="(item, i) in status.news" :key="item.id">
          <VarCell :border="i < status.news.length - 1">
            <a
              v-if="safeNewsURL(item.url)"
              :href="safeNewsURL(item.url)"
              target="_blank"
              rel="noopener noreferrer"
              class="delivery-title"
              >{{ item.title }}</a
            >
            <strong v-else>{{ item.title }}</strong>
            <p class="delivery-detail">
              {{ sourceName(item.source) }} · 发布 {{ newsTime(item.published_at) }} · 发现
              {{ newsTime(item.first_seen) }}<span v-if="item.baseline"> · 启动历史样本</span>
            </p>
          </VarCell>
        </li>
      </ol>
    </section>
  </template>
  <section v-else class="appearance-section" aria-label="最近资源采样">
    <h2>最近资源采样</h2>
    <VarCard variant="filled">
      <template v-if="latest">
        <p class="settings-hint">{{ newsTime(latest.at) }} · 北京时间</p>
        <dl class="diagnostic-values resource-values">
          <dt>进程常驻内存 RSS</dt>
          <dd>{{ memory(latest.rss) }}</dd>
          <dt>Go 运行时申请内存</dt>
          <dd>{{ memory(latest.go_sys) }}</dd>
          <dt>服务器可用内存</dt>
          <dd>{{ memory(latest.available) }}</dd>
          <dt>服务内存峰值（cgroup）</dt>
          <dd>{{ memory(latest.cgroup_peak) }}</dd>
          <dt>OOM 终止次数</dt>
          <dd>{{ latest.cgroup_peak ? latest.oom_kills : '待 Linux 服务采样' }}</dd>
        </dl>
      </template>
      <p v-else class="settings-hint">尚无资源采样。</p>
    </VarCard>
    <p class="resource-note">
      生产服务内存上限为 96 MiB。AI 与 TrendRadar 的并发运行验证以服务器验收报告为准。
    </p>
  </section>
</template>

<style scoped>
.diagnostic-values {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, auto);
  gap: 5px 14px;
  margin: 6px 0 0;
  font-size: 14px;
  overflow-wrap: anywhere;
}

.diagnostic-values dt,
.resource-note {
  color: var(--color-on-surface-variant);
}

.diagnostic-values dd {
  margin: 0;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.resource-values {
  margin: 0;
  padding: 0 18px 14px;
  gap: 12px;
}

.resource-note {
  font-size: 14px;
  margin: 12px 0;
}
</style>
