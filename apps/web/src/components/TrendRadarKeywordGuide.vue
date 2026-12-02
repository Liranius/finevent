<script setup lang="ts">
const keywordExample = `[GLOBAL_FILTER]
广告

[WORD_GROUPS]
央行
降息

+芯片
出口
产能`;
</script>

<template>
  <p>
    在 <code>[WORD_GROUPS]</code> 下写想关注的词，每行一个。同组普通词命中任意一个即可；
    用空行另起一组。词前加 <code>+</code> 表示该组还必须包含这个词。
  </p>
  <p>
    要从所有组排除某个词，把它写在 <code>[GLOBAL_FILTER]</code> 下，每行一个。 以
    <code>#</code> 开头的行是注释。
  </p>
  <h3>示例</h3>
  <slot name="example" :code="keywordExample">
    <pre><code>{{ keywordExample }}</code></pre>
  </slot>
  <p>
    第一组关注“央行”或“降息”。第二组关注芯片，标题还须包含“出口”或“产能”。
    含“广告”的标题会从两组中排除。
  </p>
</template>
