<script setup lang="ts">
import {
  Alert as VarAlert,
  Button as VarButton,
  Cell as VarCell,
  Form as VarForm,
  Icon as VarIcon,
  Input as VarInput,
  Link as VarLink,
} from '@varlet/ui';
import { ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';

import { api, ApiError } from '../api';
import type { CalendarEvent, FundDraft } from '../calendar';
import { safeNewsURL } from '../news';
import { useOverlayNavigation } from '../overlay-navigation';
import CalendarEventForm from './CalendarEventForm.vue';
import ReportPanel from './ReportPanel.vue';

const emit = defineEmits<{ saved: [CalendarEvent]; expired: [] }>();
const router = useRouter();
const entry = useOverlayNavigation(['fund-entry']);
const review = useOverlayNavigation(['fund-review']);
const url = ref('');
const text = ref('');
const drafts = ref<FundDraft[]>();
const draft = ref<FundDraft>();
const listError = ref('');
const readError = ref('');
const extractError = ref('');
const listRetry = ref(0);
const readRetry = ref(0);
const extracting = ref(false);
const confirming = ref(false);

function errorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) emit('expired');
  return error instanceof Error ? error.message : '请求失败，请重试。';
}
watch(
  [entry.visible, listRetry],
  async ([visible], _, onCleanup) => {
    if (!visible) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    drafts.value = undefined;
    listError.value = '';
    extractError.value = '';
    try {
      const result = await api<FundDraft[]>('fund-drafts');
      if (active) drafts.value = result;
    } catch (error) {
      if (active) listError.value = errorMessage(error);
    }
  },
  { immediate: true },
);

watch(
  [review.visible, review.item, readRetry],
  async ([visible, id], _, onCleanup) => {
    if (!visible) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    draft.value = undefined;
    readError.value = '';
    if (!id) {
      readError.value = '缺少草稿编号。';
      return;
    }
    try {
      const result = await api<FundDraft>('fund-drafts/' + encodeURIComponent(id));
      if (active) draft.value = result;
    } catch (error) {
      if (active) readError.value = errorMessage(error);
    }
  },
  { immediate: true },
);

function openDraft(id: string) {
  router.options.history.replace(router.currentRoute.value.fullPath, {
    reportFocus: 'fund-draft-' + id,
  });
  void review.show('fund-review', id);
}
function validateAnnouncement(value: string) {
  const length = new TextEncoder().encode(value.trim()).length;
  return (length >= 20 && length <= 12000) || '请填写 20 至 12000 字节的公告正文。';
}
async function extract(valid: boolean) {
  if (!valid || extracting.value) return;
  extracting.value = true;
  extractError.value = '';
  try {
    const result = await api<FundDraft>('fund-drafts', 'POST', {
      url: url.value.trim(),
      text: text.value.trim(),
    });
    url.value = '';
    text.value = '';
    extracting.value = false;
    openDraft(result.id);
  } catch (error) {
    extractError.value = errorMessage(error);
  } finally {
    extracting.value = false;
  }
}
onBeforeRouteLeave(() => !extracting.value);
onBeforeRouteUpdate(() => !extracting.value);
</script>
<template>
  <ReportPanel
    :show="entry.visible.value"
    title="基金公告录入"
    step="fund-entry"
    class="fund-entry-panel"
    :busy="extracting"
    :ready="!!drafts || !!listError"
    @back="entry.close()"
  >
    <VarForm
      class="calendar-edit-form fund-entry"
      aria-label="留存基金公告"
      :disabled="extracting"
      @submit="extract"
    >
      <VarInput
        v-model="url"
        size="small"
        variant="outlined"
        placeholder="公告原文链接"
        aria-label="公告原文链接"
        inputmode="url"
        maxlength="2048"
        :rules="[
          (value: string) => !!safeNewsURL(value) || '请填写有效的 HTTP 或 HTTPS 公告链接。',
        ]"
      />
      <VarInput
        v-model="text"
        size="small"
        variant="outlined"
        placeholder="公告正文"
        aria-label="公告正文"
        textarea
        rows="5"
        :rules="[validateAnnouncement]"
      />
      <VarAlert v-if="extractError" type="warning" variant="tonal" role="alert">{{
        extractError
      }}</VarAlert>
      <div>
        <VarButton
          native-type="submit"
          type="primary"
          size="small"
          :loading="extracting"
          :disabled="extracting"
          >提取草稿</VarButton
        >
      </div>
    </VarForm>
    <h3>待确认草稿</h3>
    <p v-if="listError" role="alert">
      {{ listError }} <VarButton size="small" text @click="listRetry++">重试</VarButton>
    </p>
    <p v-else-if="!drafts" role="status">正在读取草稿…</p>
    <p v-else-if="!drafts.length">暂无待确认草稿。</p>
    <VarCell
      v-for="item in drafts"
      :id="'fund-draft-' + item.id"
      :key="item.id"
      ripple
      role="button"
      tabindex="0"
      :title="(item.event.fund_code || '代码待核对') + ' · ' + (item.event.start || '日期待核对')"
      :description="item.text.slice(0, 80)"
      @click="openDraft(item.id)"
      @keydown.enter.prevent="openDraft(item.id)"
      @keydown.space.prevent="openDraft(item.id)"
    />
  </ReportPanel>
  <ReportPanel
    :show="review.visible.value"
    title="核对基金草稿"
    step="fund-review"
    class="fund-review-panel"
    :busy="confirming"
    :ready="!!draft || !!readError"
    @back="review.close()"
  >
    <p v-if="readError" role="alert">
      {{ readError }} <VarButton size="small" text @click="readRetry++">重试</VarButton>
    </p>
    <p v-else-if="!draft" role="status">正在读取草稿…</p>
    <div v-else class="fund-review">
      <section aria-label="公告原文">
        <h3>公告原文</h3>
        <VarLink
          v-if="safeNewsURL(draft.url)"
          :href="safeNewsURL(draft.url)"
          type="primary"
          underline="none"
          target="_blank"
          rel="noopener noreferrer"
          >打开原文链接
          <VarIcon name="chevron-right" aria-hidden="true" />
        </VarLink>
        <blockquote>
          <p class="fund-original">{{ draft.text }}</p>
        </blockquote>
      </section>
      <section aria-label="开放窗口草稿">
        <h3>开放窗口草稿</h3>
        <template v-if="draft.confirmed_id">
          <p>这份草稿已确认入历。</p>
          <VarButton size="small" @click="emit('saved', draft.event)">在日历中查看</VarButton>
        </template>
        <template v-else>
          <VarAlert v-if="draft.warnings?.length" type="info" variant="tonal"
            ><ul class="fund-warnings">
              <li v-for="warning in draft.warnings" :key="warning">{{ warning }}</li>
            </ul></VarAlert
          >
          <CalendarEventForm
            :key="draft.id"
            v-model:busy="confirming"
            :show="review.visible.value"
            :fund-draft="draft"
            @saved="emit('saved', $event)"
            @back="review.close()"
            @expired="emit('expired')"
          />
        </template>
      </section>
    </div>
  </ReportPanel>
</template>
<style scoped>
.fund-entry {
  display: grid;
  gap: 1rem;
  margin-bottom: 8px;
}

.fund-entry-panel h3 {
  margin: 1rem 0 0;
  font-size: 14px;
}

.fund-review {
  display: grid;
  gap: 1rem;
}

.fund-review h3 {
  margin-block: 0 0.75rem;
  font-size: 1rem;
}

.fund-original {
  font-size: 14px;
  white-space: pre-wrap;
}

.fund-warnings {
  margin: 0;
  padding-inline-start: 1rem;
}

.fund-review .calendar-edit-form {
  margin-top: 1rem;
}

@media (width >= 850px) {
  :global(.report-panel.fund-review-panel) {
    width: min(55rem, calc(100% - 2rem));
  }

  .fund-review {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
  }
}
</style>
