<script setup lang="ts">
import { Button as VarButton } from '@varlet/ui';
import { computed, onUnmounted, ref, watch } from 'vue';

import { api, ApiError } from '../api';
import ReportCollapse from './ReportCollapse.vue';

const props = defineProps<{ words: string }>();
const emit = defineEmits<{ expired: [] }>();
const expanded = ref(false);
const pending = ref(false);
const error = ref('');
const result = ref<{ meaning: string; issues: string[] }>();
const tooLong = computed(() => new TextEncoder().encode(props.words).length > 16 * 1024);
let revision = 0;
let disposed = false;
onUnmounted(() => {
  disposed = true;
});
watch(
  () => props.words,
  () => {
    revision++;
    result.value = undefined;
    error.value = '';
  },
);

async function check() {
  if (pending.value || !props.words.trim() || tooLong.value) return;
  const submitted = revision;
  pending.value = true;
  result.value = undefined;
  error.value = '';
  try {
    const response = await api<{ meaning: string; issues: string[] }>(
      'news/trendradar-settings/check',
      'POST',
      { words: props.words },
      25000,
    );
    if (!disposed && submitted === revision) result.value = response;
  } catch (cause) {
    if (disposed) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else if (submitted === revision)
      error.value =
        cause instanceof ApiError ? cause.message : '未收到检查结果，请核对 AI 用量后再试。';
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <ReportCollapse v-model="expanded" title="AI 检查关键词" icon="magnify">
    <div class="keyword-review">
      <p>
        点击检查会将框内全文（含注释）发送给 DeepSeek，计入本月 AI
        预算。建议仅供参考，规则不会自动修改或保存。
      </p>
      <p v-if="tooLong" role="alert">单次检查最多支持 16 KiB，请缩短规则后再试。仍可直接保存。</p>
      <VarButton
        size="small"
        type="primary"
        tonal
        :disabled="pending || !words.trim() || tooLong"
        @click="check"
      >
        {{ pending ? '正在检查…' : '检查当前规则' }}
      </VarButton>
      <p v-if="error" role="alert">{{ error }}</p>
      <div role="status">
        <template v-if="result">
          <h3>匹配含义</h3>
          <p>{{ result.meaning }}</p>
          <h3 v-if="result.issues.length">请核对</h3>
          <ul v-if="result.issues.length">
            <li v-for="(issue, index) in result.issues" :key="index">{{ issue }}</li>
          </ul>
          <p v-else>AI 未发现明显问题。</p>
        </template>
      </div>
    </div>
  </ReportCollapse>
</template>

<style scoped>
.keyword-review {
  display: grid;
  justify-items: start;
  gap: 8px;
  overflow-wrap: anywhere;
}

.keyword-review :is(p, h3, ul) {
  margin: 0;
}

.keyword-review h3 {
  font-size: inherit;
  margin-block: 8px 4px;
}

.keyword-review ul {
  padding-inline-start: 1.25em;
}

.keyword-review [role='alert'] {
  color: var(--color-danger);
}
</style>
