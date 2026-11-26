<script setup lang="ts">
import type { AIJob } from '../ai';
type Metric = NonNullable<NonNullable<AIJob['result']>['metrics']>[number];
defineProps<{ metric: Metric; index: number }>();
</script>
<template>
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
</template>
