# 2026-12-08 主仓库功能对齐

本轮从网页编辑器 `46c47d7d73b4b260f2d10e5accf48b3b16c1c445`（`site`）出发，对照中州鹅 `b65bdfcdac9a00048cbb889b9a0e23c1d9ffdf32`（`Zhongzhou-Goose`）已提交源码。主仓库工作区有其他会话的修改，本轮未修改或合入它们。文档在独立 docs worktree 更新。

## 变更对照

| 主仓库依据 | 网页受影响行为与本轮处理 | 验证入口 |
| --- | --- | --- |
| `b65bdfcda`：Theme.Custom、ThemeSurface、ThemeBundleArchive | 八项可继承颜色、四项布尔设置、四项绑定、普通/逐键贴图和未知扩展字段穿过导入、编辑、复制、历史、草稿及导出；亮暗双模集合包保留两份定义、组件和原始附件 | `tests/theme-compat.test.cjs`、`tests/theme-draft-assets.test.cjs`、`tests/theme-browser.py` |
| 同提交的 ThemeSurfaceImage / KeyView | 支持源 `.9.png` 和编译 npTc 点九、正常/按压态、保留画作、连接边与逐键地址；DOM 与分享 Canvas 使用同一解码和选择规则；副标签受正常/按下贴图共同内容区域约束 | `tests/theme-surface-preview.test.cjs`、`tests/theme-preview-bindings.test.cjs`、真实按键截图及 Canvas 像素检查 |
| 同提交的 IconTheme / IconThemeManager | 三类图标倍率、禁用分类和未知字段完整往返；补齐当前图标目录；明确旧手机接口不能完整传输新字段 | `tests/icon-archive.test.cjs`、`tests/icon-slots.test.cjs` |
| `ba0b3c2ee`：多字母共键与统一缩放 | 支持 2–4 字母、标准九键分组、动作匹配、显式槽位优先、整组缺图回退；主键区共同尺寸，辅助键独立 | `tests/key-face-preview.test.cjs`、`tests/browser-parity.js` 中真实水彩像素对照 |
| 当前 ButtonsLayout / ToolButton / StatusAreaWindow | 可载入真实按钮 JSON；空数组、固定按钮、ASCII 图标与激活状态按配置显示；44dp 按钮占位不随缩放变化 | `tests/toolbar-preview.test.cjs`、`tests/alignment-browser.py` |
| `df8171038`：纵向辅助栏 | 可见音节 3–9（默认 6.5）、固定末键；修正旧网页输出嵌套 keys 被原生忽略的问题，改写一维数组并兼容旧网页导入；DOM/Canvas 共用布局和裁切 | `tests/layout-alignment.test.cjs`、`tests/regressions.test.cjs`、`tests/alignment-browser.py` |
| 当前层动作解析器 | `to` 的空目标表示恢复默认层，`osl` 仍要求目标；不将布局字段误作 Android 执行行为 | `tests/layout-alignment.test.cjs` |
| `2419649ba`、`81a8813a4`：天鹅面板/搜索/横滑 | 天鹅顶部分组和底部分类；Emoji/颜文字跨组关键词搜索；横滑切组、纵向滚动保留；颜文字按内容 1–3 列；未知目录字段和关键词保留 | `tests/symbol-panel.test.cjs`、`tests/symbol-preview.test.cjs`、`tests/alignment-browser.py` |
| `474d482bf` 及当前 bundled assets | 同步 14 个主题、5 个图标主题；符号 63 组/4941 项、表情 10 组/1939 项、颜文字 21 组/1251 项；表情索引与许可一同生成 | `node tests/gen-presets.cjs --verify`、`tests/presets.test.cjs` |

数字输入回退、暂态宏释放、跨 App Rime 会话等没有引入本轮需要编辑的新 JSON 字段，网页不模拟原生执行链。横竖屏独立分体校准属于当前手机偏好；现编辑桥未完整提供这些独立值，网页保持已有方向预览和共用分体设置，不声称已同步手机专属偏好。

## 配置与资源完整性

- 未出现的字段、显式 null、false、透明颜色和未知字段分开保留；原有 1.0/2.0 到 2.1 主题迁移顺序保持不变。
- `.tgskin` 的配色和组件整体导入；任一配色缺资源时不留下半个主题。复制/删除按完整配色组执行，完整包导出两种配色；JSON 只导出当前配色定义。
- 原始点九、背景原图/未改动裁剪图、图标和字体组件、未知及空附件按原字节保留。修改裁剪时生成的文件路径避让已有资源；旧式 ZIP 的贴图引用按 Android 的包根目录语义输出。
- 普通背景仍限制单图 20 MiB、总背景 64 MiB。主题资源单项 64 MiB，全缓存（含当前草稿和历史）256 MiB；限额与 IndexedDB quota 错误明确提示，不静默逐出正在引用的资源。
- 图片资源按确切路径解析，拒绝路径穿越、歧义和缺失；不按同名文件猜测。

## 手机和预览边界

- 当前手机 `GET /api/v1/theme` 是旧版简略输出，遗漏新增字段。网页对所有自定义主题读取完整 `/package`；任一读取失败保留当前主题库。
- 手机 `PUT /api/v1/theme/package` 尚不接受双模集合包。网页拒绝拆成单色写入，提示导出后到手机主题页导入。
- 图标 GET/PUT 尚未暴露新增倍率和分类，且没有图标 package 接口。旧接口读回会显示信息不完整；不能完整保存的主题拒绝写入，改用手机文件导出/导入。
- 按钮配置载入、ASCII/浮动/单手/语音状态、面板风格与搜索只影响网页预览，不执行 Rime 或 Android 动作。分享预览沿现有布局 Canvas 路径，不是运行中的 IME 屏幕截图。
- 字体组件验证覆盖字节保存，未验证在浏览器应用 Android 字体绑定；Monet、设备字体排版及真机实际导入/输入仍以手机为准。本轮未安装 APK、修改设备数据或运行设备测试。

## 验证记录

验证日志和浏览器原始截图保存在工作区 .verify/editor-alignment-20261208/（下列文件名均位于该目录）；该临时证据目录不作为产品资源发布。下表记录 2026-12-08 在提交前完成的本地检查；远端执行与发布状态以对应提交的工作流为准。

| 检查 | 结果与覆盖 | 原始记录 |
| --- | --- | --- |
| Node 全套回归 | 282 通过、0 失败、0 跳过；实际调用网页代码，覆盖布局、主题迁移、资源草稿、按钮、图标和符号 | node-tests-final.log |
| 预设生成校验 | 逐一核对生成器实际读取的 25 个源文件 Git blob，均与固定提交 b65bdfcda 相同；显式固定 FXR_ROOT/FXR_ASSETS 后，JSON 与内嵌副本差异为空；14 个主题、5 个图标主题 | preset-source-verification.log |
| 既有浏览器主流程 | JSON 草稿与导出守卫、按键编辑、层/分体/行高、撤销重做、图标异步切换、桌面/触屏几何及字体回归全部通过；0 页面异常 | workspace-browser-final.log |
| 新功能浏览器流程 | 1440×1000 与 390×844 下，搜索/横滑/目录往返、真实按钮配置与状态、辅助栏编辑及撤销均通过 | alignment-browser-final.log |
| 真实主题文件流程 | JSZip 导入/导出、实际 IndexedDB 刷新恢复、亮暗两种配色编辑、整包失败事务、源图片/点九/空附件/图标及字体字节保持全部通过；0 页面异常 | theme-browser-final.log |
| 主题视觉 | 真实截图确认普通/按下贴图切换；DOM 副标签在图像内容区内，主副文字不重叠；DOM/分享 Canvas 均绘出贴图 | theme-desktop-skin.png、theme-mobile-skin.png、theme-key-normal.png、theme-key-pressed.png |
| 文档 | VitePress 构建通过；链接检查、旧文档检查、目录检查、搜索检查均通过；保留既有大 chunk 提示 | docs worktree 本轮本地验证 |
| 补丁格式 | 网页及文档 git diff --check 通过 | 本轮最终检查 |

本轮图像走查另外发现并修复了两处仅靠节点存在性断言无法发现的问题：纵向辅助栏固定 Esc 被压成零宽，以及点九副标签上移后主字符保留旧行高。现浏览器测试检查真实边界：Esc 在桌面为 86.31×173.19px、手机为 48.55×98.05px，均可见且不超过辅助栏半高；点九示例主字符与副标签分别留出约 3.17px、2.06px 的间隔。主字符复用已有字体度量重新计算字号和行高，普通无贴图键保留原流程。仅配置按下贴图时也始终使用已解码的内容边距，真实浏览器的松开／按压／释放三种状态文字边界一致，DOM 与 Canvas 均有回归覆盖。

手机保存新增四项定向失败测试：普通 JSON 和单主题 ZIP 分别遇到网络异常、HTTP 503 时，真实按钮处理器显示失败，保留当前主题、编辑文本、修改状态、浏览器草稿与撤销／重做记录，且不继续删除旧名或发送后续请求。它们是本机接口模拟验证，不代表真机安装或实际写入测试。

资源复核发现的嵌套目录引用和裁剪文件同名冲突也已修复，并以实际下载 ZIP 验证。单主题导出贴图路径可从包根解析；生成裁剪 PNG 避让所有现有文件名，原始贴图及未知附件不被覆盖。

浏览器脚本：`workspace-browser.py` 保留既有主流程；`alignment-browser.py` 覆盖桌面/390px 的新符号、按钮和辅助栏交互；`theme-browser.py` 使用真实 JSZip、文件输入、下载及 IndexedDB，比较原始资源字节并检查 DOM/Canvas 贴图。脚本复用现有依赖，不引入新运行依赖。
