<script setup lang="ts">
import {
  Button as VarButton,
  Checkbox as VarCheckbox,
  Input as VarInput,
  Link as VarLink,
  Snackbar,
} from '@varlet/ui';
import { computed, h, nextTick, ref, watch } from 'vue';

import type { AIPrice } from '../ai';
import { api, ApiError } from '../api';
import { beijingDay, isISODay } from '../calendar';

const props = defineProps<{ price: AIPrice }>();
const emit = defineEmits<{ saved: [price: AIPrice]; refresh: []; expired: [] }>();
const fields = [
  { key: 'input_nano_per_token', label: '输入（缓存未命中）' },
  { key: 'cached_nano_per_token', label: '输入（缓存命中）' },
  { key: 'output_nano_per_token', label: '输出' },
] as const;
const editing = ref(false);
const saving = ref(false);
const error = ref('');
const conflict = ref(false);
const editor = ref<HTMLElement>();
const actions = ref<HTMLElement>();
function draftFor(price: AIPrice) {
  return {
    version: price.peak.version,
    rates: fields.map(({ key }) => String(price.peak[key] / 1000)),
    half: price.off_peak_half,
    until: price.suggested_until,
  };
}
const draft = ref(draftFor(props.price));
const stale = computed(() => editing.value && draft.value.version !== props.price.peak.version);
watch(
  () => props.price.peak.version,
  () => {
    if (!editing.value) {
      conflict.value = false;
      error.value = '';
    }
  },
);

function edit() {
  draft.value = draftFor(props.price);
  editing.value = true;
  conflict.value = false;
  error.value = '';
  void nextTick(() => editor.value?.querySelector('input')?.focus());
}
function close() {
  editing.value = false;
  conflict.value = false;
  error.value = '';
  void nextTick(() => actions.value?.querySelector('button')?.focus());
}
function invalid(index: number, message: string) {
  error.value = message;
  editor.value?.querySelectorAll('input')[index]?.focus();
}
async function save() {
  if (saving.value || stale.value || conflict.value) return;
  const data = editing.value ? draft.value : draftFor(props.price);
  const rates = data.rates.map((value) => Math.round(Number(value) * 1000));
  for (const [i, value] of data.rates.entries()) {
    if (!/^\d+(?:\.\d{1,3})?$/.test(value) || rates[i]! > 100000 || (i !== 1 && rates[i] === 0)) {
      invalid(i, '请输入不超过 100 元的单价，最多三位小数。只有缓存命中价可为零。');
      return;
    }
  }
  if (rates[1]! > rates[0]!) {
    invalid(1, '缓存命中价不能高于未命中价。');
    return;
  }
  if (!isISODay(data.until) || data.until <= beijingDay(new Date())) {
    invalid(3, '请按 YYYY-MM-DD 填写晚于北京时间今天的日期。');
    return;
  }
  saving.value = true;
  error.value = '';
  try {
    const updated = await api<AIPrice>('ai/pricing', 'PUT', {
      version: data.version,
      input_nano_per_token: rates[0],
      cached_nano_per_token: rates[1],
      output_nano_per_token: rates[2],
      off_peak_half: data.half,
      prices_valid_until: data.until,
    });
    emit('saved', updated);
    close();
    Snackbar({
      content: () => h('span', { role: 'status' }, '价格已复核，新配置已生效。'),
      position: 'bottom',
    });
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) emit('expired');
    else {
      conflict.value = cause instanceof ApiError && cause.status === 409;
      error.value = cause instanceof Error ? cause.message : '价格保存失败，请重试。';
      if (conflict.value) emit('refresh');
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="price-review">
    <table>
      <caption>
        每百万 Token 单价（元）
      </caption>
      <thead>
        <tr>
          <th scope="col">用量</th>
          <th scope="col">高峰</th>
          <th scope="col">闲时</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="field in fields" :key="field.key">
          <th scope="row">{{ field.label }}</th>
          <td>{{ price.peak[field.key] / 1000 }}</td>
          <td>{{ price.peak[field.key] / (price.off_peak_half ? 2000 : 1000) }}</td>
        </tr>
      </tbody>
    </table>
    <p>
      请先核对<VarLink
        href="https://api-docs.deepseek.com/zh-cn/quick_start/pricing/"
        target="_blank"
        rel="noopener noreferrer"
        type="primary"
        >DeepSeek 官方价格</VarLink
      >。截止日北京时间零点起暂停调用。
    </p>
    <div v-if="editing" ref="editor" class="price-editor" @keydown.esc.prevent="!saving && close()">
      <strong>高峰单价（元 / 百万 Token）</strong>
      <VarInput
        v-for="(field, i) in fields"
        :key="field.key"
        v-model="draft.rates[i]"
        variant="outlined"
        size="small"
        inputmode="decimal"
        :placeholder="field.label"
        :aria-label="field.label"
        :disabled="saving"
      />
      <VarInput
        v-model="draft.until"
        variant="outlined"
        size="small"
        placeholder="新截止日期（YYYY-MM-DD）"
        aria-label="新截止日期"
        :disabled="saving"
      />
      <VarCheckbox v-model="draft.half" :disabled="saving">闲时按高峰单价的 50% 计费</VarCheckbox>
    </div>
    <div v-if="stale || conflict" role="alert">
      {{ stale ? '价格已在其他页面更新。当前草稿尚未保存。' : error }}
      <VarButton text type="primary" size="small" @click="emit('refresh')">刷新价格</VarButton>
      <VarButton v-if="stale" text type="primary" size="small" @click="edit"
        >放弃草稿并载入新价格</VarButton
      >
    </div>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <div ref="actions" class="price-actions">
      <VarButton v-if="!editing" text type="primary" :disabled="saving" @click="edit"
        >修改价格或日期</VarButton
      >
      <VarButton v-else text type="primary" :disabled="saving" @click="close">取消</VarButton>
      <VarButton
        type="primary"
        :loading="saving"
        :disabled="saving || stale || conflict"
        @click="save"
      >
        {{ editing ? '确认复核并保存' : '确认价格不变，延至 ' + price.suggested_until }}
      </VarButton>
    </div>
  </div>
</template>

<style scoped>
.price-review {
  margin-inline: 18px;
  padding-block: 14px 16px;
  border-top: 1px solid var(--color-outline-variant);
  font-size: 14px;
  line-height: 1.5;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

caption {
  font-weight: 600;
  margin-bottom: 6px;
}

th,
td {
  padding-block: 4px;
}

th {
  font-weight: 400;
  color: var(--color-on-surface-variant);
}

caption,
th:first-child {
  text-align: left;
}

p {
  color: var(--color-on-surface-variant);
  margin-block: 12px;
}

.price-editor {
  display: grid;
  gap: 14px;
  margin-bottom: 16px;
}

.price-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
}

[role='alert'] {
  color: var(--color-danger);
  margin-block: 12px;
}
</style>
