<script setup lang="ts">
import { Alert as VarAlert } from '@varlet/ui';
import { onMounted, onUnmounted, ref, watch } from 'vue';

import { api, ApiError } from '../api';
import ReportInlineAction from './ReportInlineAction.vue';

const props = defineProps<{
  watermark?: number;
  busy: boolean;
  refresh: () => Promise<boolean>;
}>();
const emit = defineEmits<{ expired: [] }>();
let baseline = props.watermark;
const pending = ref<number>();
const checkError = ref('');
const applyFailed = ref(false);
const applying = ref(false);
let checking = false;
let disposed = false;
let timer: ReturnType<typeof setInterval>;

watch(
  () => props.watermark,
  (watermark) => {
    baseline = watermark;
    pending.value = undefined;
    checkError.value = '';
    applyFailed.value = false;
  },
);

async function check() {
  if (document.visibilityState !== 'visible' || checking || applying.value) return;
  const after = baseline;
  checking = true;
  try {
    const changes = await api<{ watermark: number; changed: number; reset: boolean }>(
      'news/changes?after=' + (after ?? 0),
    );
    if (disposed || after !== baseline) return;
    if (after === undefined) baseline = changes.watermark;
    else if (changes.changed || changes.reset) pending.value = changes.watermark;
    checkError.value = '';
  } catch (cause) {
    if (disposed || after !== baseline) return;
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else checkError.value = '暂时无法检查报道更新。';
  } finally {
    checking = false;
  }
}

async function applyUpdate() {
  const watermark = pending.value;
  if (watermark === undefined || applying.value || props.busy) return;
  applying.value = true;
  try {
    if (await props.refresh()) {
      baseline = props.watermark ?? watermark;
      pending.value = undefined;
      checkError.value = '';
      applyFailed.value = false;
    } else applyFailed.value = true;
  } finally {
    applying.value = false;
  }
}

function onVisible() {
  void check();
}
onMounted(() => {
  onVisible();
  timer = setInterval(onVisible, 30000);
  document.addEventListener('visibilitychange', onVisible);
});
onUnmounted(() => {
  disposed = true;
  clearInterval(timer);
  document.removeEventListener('visibilitychange', onVisible);
});
</script>

<template>
  <VarAlert v-if="checkError" type="warning" variant="tonal" role="alert">
    {{ checkError }}<ReportInlineAction @activate="check">重试更新检查</ReportInlineAction>
  </VarAlert>
  <VarAlert v-if="pending !== undefined" type="info" variant="tonal" role="status">
    {{ applyFailed ? '更新未完成。' : '有新增报道或修订。' }}
    <ReportInlineAction :disabled="busy || applying" @activate="applyUpdate"
      >更新当前内容</ReportInlineAction
    >
  </VarAlert>
</template>
