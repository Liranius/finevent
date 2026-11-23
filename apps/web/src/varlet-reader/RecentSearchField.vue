<script setup lang="ts">
import { Dialog, MenuOption as VarMenuOption, MenuSelect as VarMenuSelect } from '@varlet/ui';
import { computed, onUnmounted, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import { writeRecentSearches } from '../news-search';
import { useModalBackground } from './report-panels';
import ReportSearchField from './ReportSearchField.vue';

const VarDialog = Dialog.Component;
const query = defineModel<string>({ required: true });
const recent = defineModel<string[]>('recent', { required: true });
const emit = defineEmits<{ search: [word: string]; back: [] }>();
const field = ref<InstanceType<typeof ReportSearchField>>();
const active = ref(false);
const matches = computed(() => {
  const part = query.value.trim().toLocaleLowerCase();
  return recent.value.filter((word) => word.toLocaleLowerCase().includes(part));
});
const confirming = ref(false);
const showMenu = computed(() => active.value && !!matches.value.length && !confirming.value);
const removal = ref<string | null>(null);
useModalBackground(() => confirming.value);

function focus() {
  field.value?.focus();
}
defineExpose({ focus });

function leaveField(event: FocusEvent) {
  const next = event.relatedTarget;
  if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return;
  active.value = false;
}
function escape(event: KeyboardEvent) {
  if (event.cancelBubble || event.isComposing || event.keyCode === 229) return;
  // When open, MenuSelect handles Escape and returns focus to the field.
  if (!showMenu.value) emit('back');
}
function closeMenu() {
  focus();
  active.value = false;
}
function askToRemove(word: string | null) {
  cancelHold();
  removal.value = word;
  active.value = false;
  confirming.value = true;
}
function select(value: unknown) {
  if (confirming.value) return;
  if (typeof value === 'string') emit('search', value);
  else askToRemove(null);
}
function remove() {
  recent.value = writeRecentSearches(
    removal.value === null ? [] : recent.value.filter((word) => word !== removal.value),
  );
}
function focusCancel() {
  document
    .querySelector<HTMLButtonElement>('[role="alertdialog"][aria-label="删除搜索记录"] button')
    ?.focus();
}
onBeforeRouteLeave(() => {
  if (confirming.value) {
    confirming.value = false;
    return false;
  }
});

let hold: ReturnType<typeof setTimeout> | undefined;
let startX = 0;
let startY = 0;
function cancelHold() {
  clearTimeout(hold);
  hold = undefined;
}
function startHold(event: PointerEvent, word: string) {
  cancelHold();
  if (!event.isPrimary || event.button !== 0) return;
  startX = event.clientX;
  startY = event.clientY;
  hold = setTimeout(() => askToRemove(word), 550);
}
function move(event: PointerEvent) {
  if (hold && Math.hypot(event.clientX - startX, event.clientY - startY) > 8) cancelHold();
}
onUnmounted(cancelHold);
</script>

<template>
  <VarMenuSelect
    class="recent-search-field"
    :show="showMenu"
    trigger="manual"
    placement="bottom-start"
    same-width
    scrollable
    :teleport="false"
    :close-on-select="false"
    @focusout="leaveField"
    @click-outside="active = false"
    @key-escape="closeMenu"
    @select="select"
  >
    <ReportSearchField
      ref="field"
      v-model="query"
      maxlength="100"
      @focus="active = true"
      @click="active = true"
      @input="active = true"
      @search="emit('search', $event)"
      @keydown.esc="escape"
    />
    <template #options>
      <div role="group" aria-label="最近搜索" class="recent-search-options">
        <VarMenuOption
          v-for="word in matches"
          :key="word"
          role="button"
          size="large"
          :label="word"
          :value="word"
          aria-keyshortcuts="Delete"
          @pointerdown="startHold($event, word)"
          @pointermove="move"
          @pointerup="cancelHold"
          @pointercancel="cancelHold"
          @pointerleave="cancelHold"
          @contextmenu.prevent="askToRemove(word)"
          @keydown.delete.prevent.stop="askToRemove(word)"
        />
        <VarMenuOption role="button" size="large" label="清空最近搜索" :value="0" />
      </div>
    </template>
  </VarMenuSelect>
  <VarDialog
    v-model:show="confirming"
    title="删除搜索记录"
    role="alertdialog"
    aria-label="删除搜索记录"
    :message="removal === null ? '清空全部最近搜索？' : '删除最近搜索中的「' + removal + '」？'"
    cancel-button-text="取消"
    confirm-button-text="删除"
    confirm-button-text-color="var(--color-danger)"
    :close-on-click-overlay="false"
    @opened="focusCancel"
    @confirm="remove"
    @closed="focus"
  />
</template>
