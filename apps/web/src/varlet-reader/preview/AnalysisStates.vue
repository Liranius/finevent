<script setup lang="ts">
import { Button as VarButton } from '@varlet/ui';
import { ref } from 'vue';

import type { AIJob } from '../../ai';
import ReportAnalysisStatus from '../ReportAnalysisStatus.vue';

const running: AIJob = {
  id: 'demo',
  status: 'running',
  model: '演示模型',
  prompt_version: '',
  evidence: [],
  created: Date.UTC(2026, 10, 21, 2) / 1000,
  completed: 0,
  expires: 0,
  error: '',
  attempts: 1,
  stale: false,
  calls: [],
  result: null,
};
const examples = [
  null,
  running,
  { ...running, status: 'http_error', error: '模型服务返回 503，请稍后重试。' },
];
const jobs = ref([...examples]);
</script>
<template>
  <div class="examples">
    <h1>AI 解读状态</h1>
    <p>这里展示已启用解读的三种状态。请求和重试只在本页演示。</p>
    <ReportAnalysisStatus
      v-for="(job, index) in jobs"
      :key="index"
      :job="job"
      loaded
      configured
      enabled
      @request="jobs[index] = running"
    />
    <VarButton text type="primary" @click="jobs = [...examples]">恢复示例</VarButton>
  </div>
</template>
<style scoped>
.examples {
  display: grid;
  gap: 1rem;
  max-width: 42rem;
  margin: auto;
  padding: 1.5rem 1rem;
}

.examples :is(h1, p) {
  margin: 0;
}

.examples > button {
  justify-self: start;
}
</style>
