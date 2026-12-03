<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Checkbox as VarCheckbox,
  CheckboxGroup as VarCheckboxGroup,
  Code as VarCode,
  HighlighterProvider as VarHighlighterProvider,
  Icon as VarIcon,
  Input as VarInput,
  Snackbar,
} from '@varlet/ui';
import { computed, h, reactive, ref } from 'vue';

import TrendRadarKeywordGuide from '../components/TrendRadarKeywordGuide.vue';
import { useTrendRadarSettings } from '../use-trendradar-settings';
import KeywordReview from './KeywordReview.vue';
import ReaderRetryMessage from './ReaderRetryMessage.vue';
import ReportCollapse from './ReportCollapse.vue';
import { useSettingsWriteQueue } from './use-settings-write-queue';

// VarCode delegates rendering even for plain text. Preserve the example literally.
const plainTextRenderer = {
  codeToHtml(text: string) {
    const pre = document.createElement('pre');
    pre.appendChild(document.createElement('code')).textContent = text;
    return Promise.resolve(pre.outerHTML);
  },
};

const emit = defineEmits<{ expired: [] }>();
const {
  base,
  selected,
  words,
  busy,
  lastSection,
  error,
  notice,
  sourceChanged,
  wordsChanged,
  request,
} = useTrendRadarSettings(() => emit('expired'));
const groups = computed(
  () =>
    [
      {
        section: 'sources',
        title: '采集来源',
        label: '来源',
        changed: sourceChanged.value,
        undo: base.value?.undo_sources,
      },
      {
        section: 'keywords',
        title: '日报关键词',
        label: '关键词',
        changed: wordsChanged.value,
        undo: base.value?.undo_keywords,
      },
    ] as const,
);
const showRules = ref(false);
const errors = reactive({ sources: '', keywords: '' });
const sourceConflict = ref(false);
const replacingSources = ref(false);
let operation: Promise<void> | undefined;

function act(section: 'sources' | 'keywords', mode: 'read' | 'save' | 'undo') {
  if (busy.value) return;
  replacingSources.value = section === 'sources' && mode !== 'save';
  operation = request(section, mode).then((status) => {
    errors[section] = error.value;
    if (section === 'sources') {
      if (!error.value) sourceConflict.value = false;
      else if (status === 409) sourceConflict.value = true;
    }
    const message = notice.value;
    if (message && !(section === 'sources' && sourceChanged.value)) {
      Snackbar({ content: () => h('span', { role: 'status' }, message), position: 'bottom' });
    }
    replacingSources.value = false;
    operation = undefined;
  });
  return operation;
}

const { schedule, retry } = useSettingsWriteQueue(async () => {
  await operation;
  if (sourceChanged.value && !errors.sources) await act('sources', 'save');
});

function editSources(value: string[]) {
  selected.value = value;
  if (!sourceConflict.value) {
    errors.sources = '';
    schedule();
  }
}

function retrySources() {
  errors.sources = '';
  retry();
}
</script>

<template>
  <ReaderRetryMessage v-if="!base && error" :message="error" @retry="request()" />
  <p v-if="!base && busy" role="status">正在读取 TrendRadar 配置…</p>
  <template v-if="base">
    <section
      v-for="group in groups"
      :key="group.section"
      class="appearance-section"
      :aria-label="group.title"
    >
      <h2>{{ group.title }}</h2>
      <VarCard variant="filled">
        <VarCheckboxGroup
          v-if="group.section === 'sources'"
          :model-value="selected"
          class="push-choices"
          @update:model-value="editSources"
        >
          <VarCheckbox
            v-for="source in base.sources"
            :key="source.id"
            :checked-value="source.id"
            :disabled="replacingSources"
            >{{ source.name }}</VarCheckbox
          >
        </VarCheckboxGroup>
        <div v-else class="keyword-editor">
          <VarInput
            v-model="words"
            textarea
            :rows="8"
            size="small"
            variant="outlined"
            aria-label="关键词规则"
            placeholder="关键词规则"
            spellcheck="false"
            :disabled="busy && lastSection === 'keywords'"
          />
        </div>
        <div v-if="errors[group.section]" class="trend-feedback" role="alert">
          {{ errors[group.section] }}
          <VarButton
            v-if="group.section === 'sources' && sourceChanged && !sourceConflict"
            text
            size="small"
            type="primary"
            :disabled="busy"
            @click="retrySources"
          >
            <VarIcon name="refresh" aria-hidden="true" />重试保存
          </VarButton>
          <VarButton
            text
            size="small"
            type="primary"
            :disabled="busy"
            @click="act(group.section, 'read')"
            ><VarIcon name="refresh" aria-hidden="true" />重新读取{{ group.label }}</VarButton
          >
        </div>
        <div class="trend-actions">
          <VarButton
            v-if="group.section === 'keywords'"
            type="primary"
            tonal
            size="small"
            :disabled="busy || !group.changed"
            @click="act('keywords', 'save')"
            ><VarIcon name="check" aria-hidden="true" />保存关键词</VarButton
          >
          <VarButton
            type="primary"
            text
            size="small"
            :disabled="busy || group.changed || !group.undo"
            @click="act(group.section, 'undo')"
            ><VarIcon name="history" aria-hidden="true" />恢复上一版{{ group.label }}</VarButton
          >
        </div>
        <ReportCollapse
          v-if="group.section === 'keywords'"
          v-model="showRules"
          title="关键词规则说明"
          icon="information-outline"
        >
          <div class="keyword-guide">
            <p>关键词按报道标题筛选进入日报的内容。</p>
            <TrendRadarKeywordGuide>
              <template #example="{ code }">
                <VarHighlighterProvider :highlighter="plainTextRenderer">
                  <VarCode class="keyword-example" :code="code" word-wrap />
                </VarHighlighterProvider>
              </template>
            </TrendRadarKeywordGuide>
          </div>
        </ReportCollapse>
        <KeywordReview
          v-if="group.section === 'keywords'"
          :words="words"
          @expired="emit('expired')"
        />
      </VarCard>
    </section>
  </template>
</template>

<style scoped>
.keyword-editor {
  --input-input-font-size: 14px;
  --field-decorator-placeholder-size: 14px;

  padding: 16px 18px 4px;
}

.trend-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 18px 12px;
}

.trend-actions .var-icon,
.trend-feedback .var-icon {
  margin-inline-end: 4px;
  font-size: 1.2em;
}

.trend-feedback {
  padding: 8px 18px;
  color: var(--color-danger);
}

.keyword-guide {
  display: grid;
  gap: 6px;
}

.keyword-guide :deep(p),
.keyword-guide :deep(h3) {
  margin: 0;
}

.keyword-example {
  border-radius: var(--card-border-radius);
  padding: 8px 12px;
  background: light-dark(
    var(--color-surface-container-highest),
    var(--color-surface-container-low)
  );
}
</style>
