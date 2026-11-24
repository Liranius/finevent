<script setup lang="ts">
import {
  Button as VarButton,
  Dialog,
  Icon as VarIcon,
  MenuOption as VarMenuOption,
  MenuSelect as VarMenuSelect,
} from '@varlet/ui';
import { computed, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

import { writeRecentSearches } from '../news-search';
import { useModalBackground } from './report-panels';
import ReportSearchField from './ReportSearchField.vue';

const VarDialog = Dialog.Component;
const props = defineProps<{ desktop: boolean }>();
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
function moveBetweenWords(event: KeyboardEvent) {
  if (!props.desktop) return;
  // Arrow keys select search options. Each desktop delete button is reachable with Tab.
  const options = Array.from(
    (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-history-choice]'),
  );
  const index = options.indexOf(event.target as HTMLElement);
  if (index < 0) return;
  event.preventDefault();
  event.stopPropagation();
  const step = event.key === 'ArrowDown' ? 1 : -1;
  options[(index + step + options.length) % options.length]?.focus();
}
function select(value: unknown) {
  if (confirming.value) return;
  if (typeof value === 'string') emit('search', value);
  else {
    active.value = false;
    confirming.value = true;
  }
}
function removeWord(word: string) {
  focus();
  recent.value = writeRecentSearches(recent.value.filter((item) => item !== word));
}
function focusCancel() {
  document
    .querySelector<HTMLButtonElement>('[role="alertdialog"][aria-label="清空最近搜索"] button')
    ?.focus();
}
onBeforeRouteLeave(() => {
  if (confirming.value) {
    confirming.value = false;
    return false;
  }
});

let press: { word: string; x: number; y: number; start: number } | undefined;
function startHold(event: PointerEvent, word: string) {
  press =
    event.isPrimary && event.button === 0
      ? { word, x: event.clientX, y: event.clientY, start: performance.now() }
      : undefined;
}
function move(event: PointerEvent) {
  if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) press = undefined;
}
function finishHold(event: MouseEvent | TouchEvent, word: string) {
  const held = press?.word === word && performance.now() - press.start >= 550;
  press = undefined;
  if (!held) return;
  // Consume the release before removing the row so the next word cannot receive its tap.
  event.preventDefault();
  event.stopImmediatePropagation();
  removeWord(word);
}
</script>

<template>
  <VarMenuSelect
    class="recent-search-field"
    reference=".recent-search-anchor"
    :show="showMenu"
    trigger="manual"
    placement="bottom"
    size="large"
    same-width
    scrollable
    :teleport="false"
    :close-on-select="false"
    @focusout="leaveField"
    @click-outside="active = false"
    @key-escape="closeMenu"
    @select="select"
  >
    <span class="recent-search-anchor" aria-hidden="true"></span>
    <ReportSearchField
      ref="field"
      v-model="query"
      :desktop="desktop"
      maxlength="100"
      @focus="active = true"
      @click="active = true"
      @input="active = true"
      @search="emit('search', $event)"
      @keydown.esc="escape"
    />
    <template #options>
      <div
        role="list"
        aria-label="最近搜索"
        class="recent-search-options"
        @keydown.down="moveBetweenWords"
        @keydown.up="moveBetweenWords"
      >
        <VarMenuOption
          v-for="word in matches"
          :key="word"
          role="listitem"
          :tabindex="undefined"
          :label="word"
          :value="word"
          @pointerdown="startHold($event, word)"
          @pointermove="move"
          @pointercancel="press = undefined"
          @pointerleave="$event.pointerType !== 'touch' && (press = undefined)"
          @mousedown.prevent
          @contextmenu.prevent
          @touchend="finishHold($event, word)"
          @click.capture="finishHold($event, word)"
        >
          <button
            type="button"
            class="recent-search-term"
            data-history-choice
            tabindex="-1"
            aria-keyshortcuts="Delete"
            @keydown.delete.prevent.stop="removeWord(word)"
          >
            {{ word }}
          </button>
          <VarButton
            v-if="desktop"
            native-type="button"
            text
            round
            size="small"
            :aria-label="'删除关键词「' + word + '」'"
            @pointerdown.stop
            @click.stop="removeWord(word)"
          >
            <VarIcon name="window-close" aria-hidden="true" />
          </VarButton>
        </VarMenuOption>
        <div role="listitem">
          <VarMenuOption
            role="button"
            data-history-choice
            class="clear-recent-searches"
            label="清空最近搜索"
            :value="0"
          />
        </div>
      </div>
    </template>
  </VarMenuSelect>
  <VarDialog
    v-model:show="confirming"
    title="清空最近搜索"
    role="alertdialog"
    aria-label="清空最近搜索"
    message="清空全部最近搜索？"
    cancel-button-text="取消"
    confirm-button-text="清空"
    confirm-button-text-color="var(--color-danger)"
    :close-on-click-overlay="false"
    @opened="focusCancel"
    @confirm="recent = writeRecentSearches([])"
    @closed="focus"
  />
</template>
