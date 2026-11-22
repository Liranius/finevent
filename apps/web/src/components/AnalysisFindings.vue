<script setup lang="ts">
import { directionName, type AIJob } from '../ai';
defineProps<{ result: NonNullable<AIJob['result']>; showEmptyMetrics?: boolean }>();
</script>
<template>
  <h4>事实摘要 · 模型整理</h4>
  <ol class="ai-facts">
    <li v-for="(fact, index) in result.facts" :key="index">
      <p>
        {{ fact.text }}
        <slot :id="fact.evidence" :anchor="'fact-' + index" name="citation" :quote="fact.quote" />
      </p>
    </li>
  </ol>
  <section class="ai-details">
    <h4>潜在影响 · 模型推断</h4>
    <article v-for="(impact, index) in result.impacts" :key="index" class="ai-impact">
      <div class="ai-impact-heading">
        <h5>{{ impact.target }}</h5>
        <strong>{{ directionName[impact.direction] }}</strong>
      </div>
      <p class="caption">{{ impact.market }} · {{ impact.industry }} · {{ impact.horizon }}</p>
      <p>{{ impact.path }}</p>
      <dl>
        <dt>成立条件</dt>
        <dd>{{ impact.conditions.join('；') }}</dd>
        <dt>反向因素</dt>
        <dd>{{ impact.counterfactors.join('；') }}</dd>
      </dl>
      <p class="caption impact-citations">
        依据
        <template v-for="id in impact.evidence" :key="id"
          ><slot :id="id" :anchor="'impact-' + index + '-' + id" name="citation" quote=""
        /></template>
      </p>
    </article>
    <section v-if="result.metrics?.length || showEmptyMetrics" aria-label="指标与口径">
      <h4>指标与口径</h4>
      <p v-if="!result.metrics?.length" class="caption">本次解读没有可核对的数值指标。</p>
      <article v-for="(metric, index) in result.metrics" :key="metric.name" class="ai-metric">
        <h5>{{ metric.name }}</h5>
        <dl>
          <template v-for="field in ['actual', 'expected', 'previous'] as const" :key="field">
            <dt>{{ { actual: '实际值', expected: '预期值', previous: '前值' }[field] }}</dt>
            <dd>
              {{ metric[field]?.value ?? '来源未提供'
              }}<span v-if="metric[field]" class="caption">
                ·
                <slot
                  :id="metric[field].evidence"
                  :anchor="'metric-' + index + '-' + field"
                  name="citation"
                  :quote="metric[field].quote"
                />
              </span>
            </dd>
          </template>
        </dl>
      </article>
    </section>
    <slot name="uncertainty" :text="result.uncertainty">
      <p class="message ai-uncertainty">不确定因素：{{ result.uncertainty }}</p>
    </slot>
    <p class="caption">
      引用已核对是否存在，推断仍需结合条件判断；未接入实际行情，不构成走势预测。
    </p>
  </section>
</template>
