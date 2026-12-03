<script setup lang="ts">
import ReportSourceLink from '../varlet-reader/ReportSourceLink.vue';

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
    在 <code>[WORD_GROUPS]</code> 下每行写一个词，空行分组。标题命中任一组即可入选。
    同组普通词至少命中一个，带 <code>+</code> 的词必须全部命中。
  </p>
  <p>
    需要全局排除的词写在 <code>[GLOBAL_FILTER]</code> 下。切换区域前留一空行。 以
    <code>#</code> 开头的行是注释。
  </p>
  <h3>示例</h3>
  <slot name="example" :code="keywordExample">
    <pre><code>{{ keywordExample }}</code></pre>
  </slot>
  <p>
    “央行宣布降息”和“芯片出口增长”都会入选。“出口增长”缺少“芯片”，不会入选。
    含“广告”的标题一律排除。
  </p>
  <ReportSourceLink href="https://github.com/sansan0/TrendRadar/blob/v6.11.0/README.md#21-基础语法">
    TrendRadar 关键词完整教程
  </ReportSourceLink>
</template>
