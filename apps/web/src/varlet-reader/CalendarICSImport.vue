<script setup lang="ts">
import {
  Button as VarButton,
  Card as VarCard,
  Cell as VarCell,
  Icon as VarIcon,
  Snackbar,
  Uploader as VarUploader,
  type VarFile,
} from '@varlet/ui';
import { computed, nextTick, ref, useTemplateRef } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

import { eventTime, states } from '../calendar';
import { useOverlayNavigation } from '../overlay-navigation';
import { importLabels, useBLSCalendarImport } from '../use-bls-calendar-import';
import ReportPanel from './ReportPanel.vue';

const emit = defineEmits<{ imported: []; expired: [] }>();
const { file, preview, busy, message, error, visibleRows, summary, inspectFile, submit, reset } =
  useBLSCalendarImport(
    () => emit('imported'),
    () => emit('expired'),
  );
const { visible, show, close } = useOverlayNavigation(['ics-preview']);
// A quick Escape or system Back can arrive before Varlet finishes entering.
const entering = ref(false);
const uploader = useTemplateRef<VarUploader>('uploader');
const selectionError = ref<HTMLElement>();
// Keep the reviewed rows on screen until the Popup finishes its closing transition.
const review = ref<{
  name: string;
  result: typeof preview.value;
  limit: number;
  summary: string;
  error: string;
}>();
const VarSnackbar = Snackbar.Component;
const showNotice = ref(false);
const notice = ref('');
const uploadDisabled = computed(() => busy.value || !!review.value || visible.value);

function focusUpload() {
  document.getElementById('bls-choose-file')?.focus({ preventScroll: true });
}
function updateReview() {
  if (file.value)
    review.value = {
      name: file.value.name,
      result: preview.value,
      limit: visibleRows.value,
      summary: summary.value,
      error: error.value,
    };
}
function announce() {
  notice.value = message.value;
  showNotice.value = true;
}
async function chooseFile(selected: VarFile) {
  if (!selected.file || busy.value || visible.value) return;
  showNotice.value = false;
  await inspectFile(selected.file);
  await nextTick();
  if (message.value) {
    announce();
    focusUpload();
  } else if (file.value && (preview.value || error.value)) {
    updateReview();
    await show('ics-preview');
  } else {
    selectionError.value?.focus();
  }
}
async function submitReview(confirm: boolean) {
  if (!visible.value || busy.value) return;
  await submit(confirm);
  if (message.value) {
    announce();
    close();
  } else {
    updateReview();
  }
}
async function finishClose() {
  if (visible.value) return;
  review.value = undefined;
  reset();
  await nextTick();
  focusUpload();
}
onBeforeRouteUpdate(() => !(visible.value && busy.value));
onBeforeRouteLeave(() => !(visible.value && busy.value));
</script>

<template>
  <section class="appearance-section" aria-labelledby="bls-import-heading">
    <h2 id="bls-import-heading">手动导入 BLS 日历</h2>
    <VarCard variant="filled" class="import-card">
      <p id="bls-import-help">
        选择 BLS 的 .ics 文件（最多 2 MiB），核对变更后再导入。文件未列出的事件会保留。
      </p>
      <VarUploader
        ref="uploader"
        hidden
        accept=".ics,text/calendar"
        resolve-type="file"
        hide-list
        :disabled="uploadDisabled"
        @after-read="chooseFile"
      />
      <VarButton
        id="bls-choose-file"
        size="small"
        type="primary"
        text
        :disabled="uploadDisabled"
        aria-describedby="bls-import-help"
        @click="uploader?.chooseFile()"
        ><VarIcon name="file-document-outline" aria-hidden="true" />选择 ICS 文件</VarButton
      >
      <p v-if="busy && !visible" role="status">正在读取日历文件…</p>
      <p v-if="error && !file" ref="selectionError" tabindex="-1" role="alert" class="import-error">
        {{ error }}
      </p>
    </VarCard>
    <ReportPanel
      :show="visible || entering"
      title="BLS 日历导入预览"
      :step="review?.error ? 'import-error' : 'import-preview'"
      :busy="busy"
      @back="close()"
      @open="entering = true"
      @opened="entering = false"
      @closed="finishClose"
    >
      <div class="import-review">
        <template v-if="review">
          <h3 :data-panel-focus="review.error ? undefined : ''" tabindex="-1">
            导入预览 · {{ review.name }}
          </h3>
          <p v-if="review.error" data-panel-focus tabindex="-1" role="alert" class="import-error">
            {{ review.error }}
          </p>
          <template v-if="review.result">
            <p role="status">{{ review.summary || '没有需要导入的变更。' }}</p>
            <ol v-if="review.result.changes.length" class="change-list">
              <li
                v-for="(item, index) in review.result.changes.slice(0, review.limit)"
                :key="index"
              >
                <VarCell :border="index < Math.min(review.limit, review.result.changes.length) - 1">
                  <strong>{{ importLabels[item.action] }} · {{ item.title }}</strong>
                  <template #description>
                    <p v-if="item.previous_title">原标题：{{ item.previous_title }}</p>
                    <p v-if="item.previous_status && item.previous_status !== item.status">
                      {{ states[item.previous_status] }} → {{ states[item.status] }}
                    </p>
                    <p v-if="item.action === 'reschedule' && item.before">
                      原定 {{ eventTime(item.before) }}
                    </p>
                    <p>
                      {{ item.action === 'reschedule' ? '改为 ' : '' }}{{ eventTime(item.after) }}
                    </p>
                  </template>
                </VarCell>
              </li>
            </ol>
            <VarButton
              v-if="review.limit < review.result.changes.length"
              size="small"
              text
              type="primary"
              @click="review.limit += 24"
              >显示更多变更</VarButton
            >
          </template>
        </template>
        <p v-else data-panel-focus tabindex="-1">请重新选择 ICS 文件以预览变更。</p>
        <div class="import-actions">
          <VarButton
            v-if="review?.error"
            size="small"
            type="primary"
            text
            :loading="busy"
            @click="submitReview(false)"
            ><VarIcon name="refresh" aria-hidden="true" />重新预览</VarButton
          >
          <VarButton
            v-if="review?.result?.changes.length"
            size="small"
            type="primary"
            :loading="busy"
            @click="submitReview(true)"
            ><VarIcon name="check" aria-hidden="true" />确认导入
            {{ review.result.changes.length }} 项</VarButton
          >
          <VarButton size="small" text :disabled="busy" @click="close()">{{
            review?.result?.changes.length ? '放弃本次导入' : '关闭预览'
          }}</VarButton>
        </div>
      </div>
    </ReportPanel>
    <VarSnackbar v-model:show="showNotice" position="bottom"
      ><span role="status">{{ notice }}</span></VarSnackbar
    >
  </section>
</template>

<style scoped>
.import-card {
  --card-padding: 14px 18px;
}

.import-card p,
.import-review p {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--color-on-surface-variant);
}

.import-review h3 {
  margin: 0 0 4px;
  font-size: 16px;
  overflow-wrap: anywhere;
}

.import-card .import-error,
.import-review .import-error {
  color: var(--color-danger);
}

.change-list {
  --cell-padding: 8px 0;
  --cell-border-left: 0px;
  --cell-border-right: 0px;

  margin: 4px 0 8px;
  padding: 0;
  list-style: none;
  overflow-wrap: anywhere;
}

.change-list p {
  margin: 2px 0 0;
}

.import-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-top: 12px;
}

.var-button .var-icon {
  margin-inline-end: 4px;
}
</style>
