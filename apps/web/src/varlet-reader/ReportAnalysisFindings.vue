<script setup lang="ts">
import { Cell as VarCell } from '@varlet/ui';

import { directionName, type AIJob } from '../ai';
import AnalysisMetricValues from '../components/AnalysisMetricValues.vue';
defineProps<{ result: NonNullable<AIJob['result']> }>();
</script>
<template>
  <section>
    <h4>事实摘要</h4>
    <VarCell>
      <ol class="ai-facts">
        <li v-for="(fact, index) in result.facts" :key="index">
          <p>
            {{ fact.text }}
            <slot
              :id="fact.evidence"
              :anchor="'fact-' + index"
              name="citation"
              :quote="fact.quote"
            />
          </p>
        </li>
      </ol>
    </VarCell>
  </section>
  <section>
    <h4>潜在影响</h4>
    <VarCell>
      <article v-for="(impact, index) in result.impacts" :key="index">
        <dl>
          <dt>目标</dt>
          <dd>{{ impact.target }}</dd>
          <dt>路径</dt>
          <dd>{{ impact.path }}</dd>
          <dt>影响</dt>
          <dd>{{ directionName[impact.direction] }}</dd>
          <dt>市场</dt>
          <dd>{{ impact.market }}</dd>
          <dt>行业</dt>
          <dd>{{ impact.industry }}</dd>
          <dt>时机</dt>
          <dd>{{ impact.horizon }}</dd>
          <dt>成立条件</dt>
          <dd>{{ impact.conditions.join('；') }}</dd>
          <dt>反向因素</dt>
          <dd>{{ impact.counterfactors.join('；') }}</dd>
          <dt>依据</dt>
          <dd>
            <template v-for="id in impact.evidence" :key="id">
              <slot :id="id" :anchor="'impact-' + index + '-' + id" name="citation" quote="" />
            </template>
          </dd>
        </dl>
      </article>
    </VarCell>
  </section>
  <section aria-label="指标与口径">
    <h4>指标与口径</h4>
    <p v-if="!result.metrics?.length" class="caption">本次解读没有可核对的数值指标。</p>
    <article v-for="(metric, index) in result.metrics" :key="metric.name" class="ai-metric">
      <h5>{{ metric.name }}</h5>
      <VarCell>
        <AnalysisMetricValues :metric="metric" :index="index">
          <template #citation="citation"><slot name="citation" v-bind="citation" /></template>
        </AnalysisMetricValues>
      </VarCell>
    </article>
  </section>
  <section>
    <slot name="uncertainty" :text="result.uncertainty" />
  </section>
</template>
