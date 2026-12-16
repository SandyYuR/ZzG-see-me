# 2026-12-16 布局编辑器近期功能对齐

## 对照基线

- 网页编辑器：`site` 分支，开始时 HEAD `6a8ae62c592498839c7cdb2d895f8c75eacee78f`。
- 中州鹅：`Zhongzhou-Goose` 分支，核对时 HEAD `e49adc1271ae5f06ac2d2c75f9572e395967f86a`。Android 仓库只读。
- 布局字段和 Popup 语义按 `zhongzhou-goose-layout` skill 及其 format、keys、actions、special-layouts 参考语法核对。

## 对齐内容

- Popup 文件保留旧版平铺格式和原生 `{selected, profiles, definitions?}` 格式；编辑器可选择配置、方案以及普通／Shift 状态。候选配置和未编辑字段保留完整结构。缺省状态按原生层级回退，显式 `null` 阻断回退，空数组代表明确的空映射；界面提供“继承”与“禁用”操作。
- Popup JSON、文件导入／导出、二维码、撤销／重做和浏览器草稿均经统一模型校验，不会把多配置文档压平成旧映射。对象候选、定义表和未知字段在编辑单项时保留。
- 普通非占位键支持独立的长按 Popup 引用；它与宏动作编辑分开。原有未知 Popup 名称会显示为可保留选项；PlaceholderKey 不提供该字段。
- 工具栏文件夹遵循原生一层成员与固定按钮过滤逻辑，首个有效成员用于文件夹外观；预览可查看成员，但不执行按键或 App 动作。工具栏占位按原生固定 footprint 和位置比例布局。
- 宏步骤语义未改变时保留原始命令结构和扩展字段，包括 `type: app` 的 command 形式；预设与内嵌副本按核对的 Zhongzhou-Goose 资源同步。

## 验证

- `node --test tests/*.test.cjs`：297 项通过，0 失败，0 跳过。日志：`D:/GitHub/fx2-rime/.verify/editor-layout-20261216/node-eighth.log`。
- 真实 Edge／Playwright 的 workspace、alignment、theme、popup 四套脚本均通过；最终结果分别见 `workspace-browser-final.log`、`alignment-browser-final.log`、`theme-browser-final.log`、`popup-browser-final.log`。Popup 配置导入、编辑、下载、草稿刷新、状态继承／禁用、长按引用、文件夹预览在 1440×1000 和 390×844 两种视口通过。
- 文件夹透明状态按标签、面板、键盘背景和对话框背景合成后检查对比度，结果不低于 3:1；文件夹内容、对话框边界与关闭、页面横向溢出和脚本错误均有浏览器断言。内置数据核对无差异：10 主题、21 tokens、5 图标主题，符号 63 组／5079 条、Emoji 10 组／1940 条、颜文字 21 组／1234 条。
- 文档构建通过（VitePress 1.6.4，34.29 秒）；链接检查 398 页、49101 个链接、5903 个资源链接、0 错误；历史页、目录、搜索索引检查均为 0 错误。构建保留既有大于 500 kB 的 chunk 提示。
- 浏览器模拟不验证 Android 输入运行时或真实手机文件写入。
- 本轮未修改 Android 源码，未安装应用，未提交、推送或部署。
