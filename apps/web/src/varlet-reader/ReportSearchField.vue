<script setup lang="ts">
import { Icon as VarIcon, Input as VarInput } from '@varlet/ui';
import { ref } from 'vue';

withDefaults(defineProps<{ size?: 'normal' | 'small' }>(), { size: 'small' });
const query = defineModel<string>({ required: true });
const emit = defineEmits<{ search: [keyword: string] }>();
const field = ref<InstanceType<typeof VarInput>>();
const composing = ref(false);

function focus() {
  field.value?.focus();
}

function onEnter(event: KeyboardEvent) {
  if (!(event.target instanceof HTMLInputElement)) return;
  event.preventDefault();
  if (event.isComposing || composing.value) return;
  emit('search', query.value.trim());
}

defineExpose({ focus });
</script>

<template>
  <VarInput
    ref="field"
    v-model="query"
    class="report-search-field"
    :size="size"
    variant="filled"
    :line="false"
    :hint="false"
    clearable
    aria-label="搜索报道标题或正文"
    placeholder="搜索报道标题或正文"
    enterkeyhint="search"
    autocomplete="off"
    @click="focus"
    @clear="focus"
    @compositionstart="composing = true"
    @compositionend="composing = false"
    @keydown.enter="onEnter"
  >
    <template #prepend-icon>
      <slot name="prepend-icon">
        <VarIcon name="magnify" class="search-symbol" :size="24" aria-hidden="true" />
      </slot>
    </template>
    <template #clear-icon="{ clear }">
      <button type="button" class="clear-query" aria-label="清空关键词" @click.stop="clear($event)">
        <VarIcon name="window-close" :size="22" aria-hidden="true" />
      </button>
    </template>
  </VarInput>
</template>

<style scoped>
.report-search-field {
  --field-decorator-filled-border-radius: 999px;

  min-width: 0;
  border-radius: var(--field-decorator-filled-border-radius);
  color: var(--color-on-surface-variant);
}

.report-search-field :deep(.var-field-decorator:focus-within) {
  border-radius: var(--field-decorator-filled-border-radius);
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.search-symbol {
  margin-inline-end: 12px;
  color: var(--color-on-surface-variant);
}

.clear-query {
  display: inline-grid;
  width: 44px;
  height: 44px;
  margin-block: -10px;
  margin-inline: 4px -8px;
  padding: 0;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--color-on-surface-variant);
  cursor: pointer;
}

.clear-query:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -4px;
}
</style>
