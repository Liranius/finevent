<script setup lang="ts">
import { Button as VarButton, Icon as VarIcon, Menu as VarMenu } from '@varlet/ui';
import { nextTick, ref, watch } from 'vue';

defineProps({ dark: Boolean });
const emit = defineEmits(['settings', 'theme']);
const show = ref(false);
const items = ref<HTMLDivElement>();
const trigger = ref<{ $el: HTMLButtonElement }>();

function focusItem(last = false) {
  const options = items.value?.querySelectorAll('button');
  options?.[last ? options.length - 1 : 0]?.focus();
}

watch(show, async (opened) => {
  if (opened) {
    await nextTick();
    if (show.value) focusItem();
  }
});

function restore() {
  show.value = false;
  trigger.value?.$el.focus();
}

function onKeys(event: KeyboardEvent) {
  if (!items.value || !(event.target instanceof HTMLButtonElement)) return;
  const options = [...items.value.querySelectorAll('button')];
  const index = options.indexOf(event.target);
  if (event.key === 'Escape') {
    event.preventDefault();
    restore();
  } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    if (event.key === 'Home' || event.key === 'End') focusItem(event.key === 'End');
    else
      options[
        (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      ].focus();
  } else if (event.key === 'Tab') {
    // Resume the normal tab order from the trigger.
    restore();
  }
}
</script>
<template>
  <VarMenu
    v-model:show="show"
    placement="bottom-end"
    :offset-y="8"
    :teleport="false"
    close-on-click-reference
  >
    <VarButton
      ref="trigger"
      text
      round
      aria-label="账户菜单"
      aria-haspopup="menu"
      :aria-expanded="show"
      @keydown.down.prevent="show = true"
    >
      <VarIcon name="account-circle-outline" :size="23" aria-hidden="true" />
    </VarButton>
    <template #menu>
      <div ref="items" role="menu" aria-label="账户" class="account-options" @keydown="onKeys">
        <button
          role="menuitem"
          tabindex="-1"
          @click="
            show = false;
            emit('settings');
          "
        >
          <VarIcon name="cog-outline" aria-hidden="true" />设置
        </button>
        <button
          role="menuitem"
          tabindex="-1"
          @click="
            restore();
            emit('theme');
          "
        >
          <VarIcon name="weather-night" aria-hidden="true" />切换到{{ dark ? '日间' : '夜间' }}模式
        </button>
      </div>
    </template>
  </VarMenu>
</template>
