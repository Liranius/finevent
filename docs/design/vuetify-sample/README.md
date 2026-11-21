# Vuetify 与 Varlet 的 MD3 控件对照

此页保留初次选型时的小样和实测结果。当前使用项目 API 与部署策略的入口见 [Varlet 报道试点](../../implementation-status.md#varlet-报道试点)。

在本目录依次运行以下命令，打开 [Vuetify 本机预览](http://127.0.0.1:5195/)。[Varlet 版](../varlet-sample/README.md)可同时在 [5194 端口](http://127.0.0.1:5194/)预览。两版共用报道数据、配图和页面布局 CSS。Vuetify 版在入口启用官方 `md3` blueprint，使用本地 SVG 图标。[入口与配色](main.ts)

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

桌面按 Enter 打开账户菜单，用方向键选项，按 Escape 返回。手机宽度下通过底栏进入设置，切换日间、夜间或跟随系统。从报道进入搜索，先只填一端日期，再将起止日期颠倒，最后修正并打开一篇结果。两边均采用原生日期输入。

## 实测差异

| 比较项           | Varlet 3.20.11                                                                                                                                                     | Vuetify 4.3.4                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript 6.0.3 | 在正式依赖清单的副本中，严格解析报 `ERR_PNPM_PEER_DEP_ISSUES`。`api-farmer@0.1.6` 要求 `^5.3.3`，`openapi-typescript@7.13.0` 要求 `^5.x`。可运行小样固定在 5.9.3。 | 相同正式清单与锁文件副本通过严格解析和冻结安装。把账户菜单放入正式前端源码副本后，沿用其 `tsconfig.app.json` 通过 `vue-tsc --noEmit`。整套独立小样也用 6.0.3 通过类型检查和 Vite 构建。 |
| 手机底栏         | `variant` 提供选中胶囊，用公开变量调高度；`safe-area` 处理底部安全区。                                                                                             | 用稳定组件 `VBottomNavigation` 与 `VBtn`。四条项目 CSS 规则负责图标胶囊、选中色、标签字号和安全区。选择器均指向小样自己的元素或标准属性。                                               |
| 桌面账户菜单     | 弹层由库定位。项目维护打开时聚焦首项、方向键循环、Home/End、Tab/Escape 和返回焦点。                                                                                | `VMenu` 和 `VList` 已处理按键、关闭和返回焦点。小样通过 `after-enter` 调用列表的 `focus('first')`，保证按 Enter 打开后首项立即可操作。                                                  |
| 配色、搜索与日期 | MD3 明暗主题通过公开 CSS 变量映射到阅读配色；跟随系统通过 `matchMedia` 同步。                                                                                      | 在主题配置中设置阅读配色，通过 `useTheme()` 切换和跟随系统。两版都由页面维护跨字段日期校验、保留输入、定位错误和返回报道时的焦点。                                                      |

依赖实验使用项目的 Vue 3.5.43、pnpm 12.4.2 和 `strictPeerDependencies: true`。类型检查沿用前端的 `skipLibCheck` 设置，小样也开启 `strict` 与 `noUncheckedIndexedAccess`。对等依赖冲突发生在安装解析阶段。此次范围是控件选型，正式页面的迁移工作量需另行评估。

Vuetify 的样式增量可直接查看[控件 CSS](controls.css)。键盘行为可对照 [Vuetify 菜单](AccountMenu.vue)和 [Varlet 菜单](../varlet-sample/AccountMenu.vue)。Vuetify 4.3.4 关闭弹层后的 50ms 内会忽略再次点击触发器。对照用例等待菜单退出，再验证能否重新打开。

## Android PWA 适配

Vuetify 4.3.4 在 Chromium 触摸模拟中可区分顶部短拉、超过阈值的下拉和列表中段下拉。横移 190px、下移 100px 的斜滑也触发了刷新，因此当时的 Vuetify 迁移方案采用了[原型的方向判断与触点排除规则](../prototype/public/mobile-feed.js)。在先挂载短列表再异步填长的用例中，使用 `overflow-y: scroll` 的报道容器可触发刷新，使用 `auto` 的容器未触发。

在独立小样中将模拟的底部安全区从 0 调到 34px，底栏高度由 64px 增至 98px。Android 主屏 PWA 的系统返回和阅读位置恢复见 [Vuetify 迁移记录](../../implementation-status.md#vuetify-迁移记录)。

## 重跑双端对照

从仓库根目录安装仓库依赖，再分别安装并构建两版小样。运行下列命令，Playwright 会启动或复用两台预览服务，以相同的断言验证两套实现。覆盖 1280px 桌面菜单、390px 手机底栏、明暗主题，以及两个宽度下的搜索、日期错误、修正提交和详情返回焦点。截图生成在 `.validation/ui-comparison/`。

```sh
pnpm exec playwright test --config docs/design/component-tests/playwright.config.ts
```
