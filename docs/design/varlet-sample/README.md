# Varlet MD3 控件小样

在本目录依次运行以下命令，打开 [本机预览](http://127.0.0.1:5194/)。示例报道取自双端原型，以 2026 年 11 月 19 日为当天。生产前端和此预览分别构建。

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

- 桌面从账户菜单切换日夜模式。键盘可用 Enter 打开，方向键选择，Escape 返回账户按钮。
- 手机宽度下切换报道、财经日历、设置。设置中可切换日夜模式。
- 从报道进入搜索，试填单边或倒置的日期，再修正并查看结果。日期范围包含首尾两天。

组件使用 Varlet 3.20.11 的 MD3 明暗主题和公开变量。日期沿用原型的原生日期输入。账户菜单使用 Varlet 定位弹层，示例补充菜单项方向键、打开焦点和返回焦点。

此目录保留初次选型时的[控件对照](../vuetify-sample/README.md#实测差异)。独立小样使用 TypeScript 5.9.3，以满足间接依赖 api-farmer 和 openapi-typescript 的 peer 声明。接入真实 API、TypeScript 6 和部署 CSP 的版本使用独立入口，构建与验收见 [Varlet 报道试点](../../implementation-status.md#varlet-报道试点)。
