# ZzG-see-me · 中州鹅键盘可视化编辑器

[打开在线编辑器](https://sandyyur.github.io/ZzG-see-me/) · [使用手册](https://sandyyur.github.io/Zhongzhou-Goose/features/online-editor) · [中州鹅输入法](https://github.com/SandyYuR/Zhongzhou-Goose)

在浏览器中编辑键盘布局、弹出预设、主题、图标和符号面板。可直接导入／导出文件；要将修改保存到手机，请先在中州鹅里开启「在线编辑器」，再从手机显示的局域网地址配对。新正式版 Android 包名为 `io.github.sandyyur.zhongzhougoose`，不会覆盖旧应用或自动迁移数据；请在旧应用中备份，再到新应用恢复。

编辑器维护分支为 `site`。在仓库根目录运行 `python -m http.server --bind 127.0.0.1` 即可在 `http://127.0.0.1:8000/` 本地预览，无需前端构建。

五个功能标签位于键盘预览下缘。桌面右栏只放按键属性；「布局文件」在「布局编辑」页内、按键排列上方，其他文件操作也在各自页面。「状态」和「外观」在预览标题行按需展开。网页配色和使用手册在顶栏 `⋯` 中，撤销和重做留在外面。手机上点键后，属性列表与键盘预览分开滚动；短屏可在预览里滑到其他行，不会为了塞下表单而压扁键帽。

点选预览中的按键，可在属性栏直接改标签、图标槽位、宽度和配色。宏键可直接编辑单步点击、上下滑和长按，普通按键只显示支持的操作。多步宏、组合键和按方案显示的文字不会拆开重写；需要改动时再用「完整编辑」。修改先在预览中显示，点「应用」才写入当前布局，切换按键前可选择保留、应用或放弃草稿。

水彩布局的 `editor` 是文本编辑网格。左右方向键各跨三行，点击键面任意位置都选中同一枚键，导出图片也使用同一个网格。属性栏中的起始列从 0 计数，跨列和跨行至少为 1，重叠或越界不能应用。调整标签不改变 `sym` 键码。`text_editor` 是触控板模式的底栏，不是这个网格。

图标预览支持 2–4 个字母共键和标准九键字母分组，主键区使用共同字号；缺少任一字母图标时整组回退到文字。最终水彩图标主题为 103 个槽位，不再包含字母 SVG：字母键面由主题包的 `key_main_font` 字体绘制，副标签使用 `key_alt_font`；不会因此把字体应用到候选或预编辑文字。自动字母图标与逐键贴图跟随实际可见大小写，小写专用槽缺失时回退兼容槽；显式指定的图标槽不改写。单张横向 SVG 仍需打开「外观 → 宽图标使用可用键宽」（默认关闭）。Sandy 的主数字行和数字盘按标签与点击动作匹配数字槽。图标主题的工具栏／按键／空格倍率与禁用分类随文件保留；宽图与水波纹选项仅影响本浏览器预览。

排列区左侧的行序号手柄可上下拖拽排序；键盘用户聚焦手柄后用上下方向键移动整行，与拖拽结果一致（未应用的属性草稿会先询问）。在按键属性或行的更多菜单中，可同时互换上下滑动作与对应副标签。单键交换先留在属性草稿，点「应用」后才写入当前布局；整行交换可一次撤销。旧布局只写了 `swipe`、无法从布局判断原方向时，菜单会先让你选，不会猜测手机偏好。在完整宏键编辑器中，每个方向的标签、动作摘要和编辑入口排在一起，便于核对。

主题支持新增的独立文字／图标颜色、绑定设置、普通与逐键贴图、点九拉伸、按下状态、保留画作和连体键预览。内置最终主题与完整包导入的图标、字体都接入实际预览；图标逐槽优先使用主题内资源，缺项或禁用分类回退独立选择的图标主题，深色覆盖须有对应基础图标。DOM 键面与导出画布使用配置的字体角色，字体加载失败独立回退；切换主题恢复相应默认字体。可导入单主题 ZIP 或亮暗双模 `.tgskin`，分别编辑两种配色后用「导出完整包」保存；原始图片、图标、字体和未知附件随包保留。「导出 JSON」只导出当前配色定义，不包含资源。浏览器草稿保存原始资源，主题单资源上限 64 MiB、全缓存上限 256 MiB；普通背景仍为单图 20 MiB、合计 64 MiB，存储失败会明确提示。

「状态」可载入 `ButtonsLayout.json` 检查真实工具栏按钮、ASCII／浮动／单手／语音状态；它只改变预览。符号面板新增天鹅风格、左右滑动切组与表情／颜文字搜索，搜索读取当前目录及关键词；不会把已删除的条目重新加回结果。

左、右纵向辅助栏可调整可见音节数（3–9，默认 6.5）。`pin_last_key` 现在是 T9 模式开关，不再固定普通栏的末键。开启后可单独编辑 `__meta__.aux_bar.t9` 中的符号、功能键和配色；符号每行一项，支持多字符和重复项。切回普通栏会保留 T9 配置，普通栏按键也不会被覆盖。

子布局缺少候选筛选或辅助栏字段时才继承基础布局；显式 `aux_bar: null`、`position: "none"` 或自有停用对象阻断辅助栏继承，删空最后一个辅助键不会让父栏重新出现。候选筛选显式 `null` 或未知值按拼音模式预览，保留导入原值；未改直接保存不会把继承配置写成副本。普通／分体共用所属子布局的这些设置。

「新建」可复制完整布局（含子布局、普通／分体排列和未知元数据），也可显式加入原生 `数字`、`editor` 编辑网格或 `text_editor` 编辑底栏模板；用途模板固定名称，同名对象拒绝覆盖，不改手机偏好。复制子布局会冻结有效候选筛选、高度与辅助栏，避免随目标父布局变化。复制自动携带本地层依赖，重命名同步层引用及子布局的显示文字映射；缺失、循环、同名依赖与目标冲突会安全拒绝，不做隐式关联或部分写入。`text_editor` 不支持子布局。

「图标主题」中的「预览图标大小」可在 70%–160% 之间按 5% 调整，点「重置大小」回到 100%。这是本浏览器的预览偏好，不改变导出的图标主题或手机设置。

Popup 配置支持旧版平铺映射和多配置／多方案文件，可分别编辑普通与 Shift 候选；缺省状态按原生规则回退，`null` 与空数组保留显式禁用和空映射。候选对象、definitions、未知字段及宏命令结构会随文件、撤销和浏览器草稿保留。普通按键可选择长按 Popup 引用；工具栏文件夹可展开预览成员，但不会执行成员动作。

手机接口仍有版本边界：新版主题从完整资源包读取，避免简略接口遗漏字段；当前手机接口不能直接接收双模集合包，需导出后从手机主题页导入。图标接口暂不支持新倍率和禁用分类，网页会阻止有损保存，并提示改用文件。浏览器预览不执行 Rime 或 Android 宏动作。

## 本地自动检查

运行 `node --test tests/*.test.cjs` 时，默认读取同级 `Zhongzhou-Goose` 仓库的内置资源。自定义 checkout 可将 `FXR_ROOT` 指向输入法仓库根目录；也可沿用 `FXR_ASSETS` 指定 `app/src/main/assets/bundled`。CI 对照输入法的 `Zhongzhou-Goose` 分支。本轮本地检出可直接运行：

```sh
cd /tmp/zz-site-baseline29
FXR_ROOT=/tmp/zz-main-baseline29 node tests/gen-presets.cjs --verify
FXR_ROOT=/tmp/zz-main-baseline29 node --test tests/*.test.cjs
# 最终主题资源、字体、布局对象及本轮兼容性回归：
FXR_ROOT=/tmp/zz-main-baseline29 node --test tests/final-theme-resources.test.cjs tests/layout-objects.test.cjs tests/key-face-preview.test.cjs tests/regressions.test.cjs
node --check js/app.js
node --check js/layout-workspace.js
node --check js/theme-surface-preview.js
node --check js/theme-preview-bindings.js
git diff --check
```

输入法更新内置预设后，在编辑器根目录运行 `FXR_ROOT=/path/to/Zhongzhou-Goose node tests/gen-presets.cjs`，同步 `data/` 中的 JSON、`data/theme-assets/` 中的最终主题资源和 `js/` 中的内嵌副本，再用相同 `FXR_ROOT` 运行 `node tests/gen-presets.cjs --verify` 核对所有生成物。`--themes-only` 只重生成主题／图标主题，仍核验全部产物。若内嵌脚本有变动，同时更新 `index.html` 中对应脚本的 `?v=` 缓存版本。

浏览器回归使用现有 Playwright 环境，运行 `python tests/workspace-browser.py`、`python tests/alignment-browser.py`、`python tests/theme-browser.py`、`python tests/popup-browser.py`、`python tests/grid-browser.py` 和 `python tests/inspector-browser.py`。后两项读取中州鹅内置水彩布局；非同级检出时设置 `FXR_ROOT` 指向主仓库。设置 `CHROMIUM_PATH` 可复用本机 Chromium／Edge，`F5A_SHOTS` 指定截图目录；主题测试可用 `JSZIP_PATH` 指向已缓存的同版 JSZip，否则读取网站现有固定版本并校验摘要。当前布局对齐基准及验证边界见[本轮记录](refactor-notes/2026-12-16-layout-alignment.md)。
