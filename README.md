# ZzG-see-me · 中州鹅键盘可视化编辑器

[打开在线编辑器](https://sandyyur.github.io/ZzG-see-me/) · [使用手册](https://sandyyur.github.io/Zhongzhou-Goose/features/online-editor) · [中州鹅输入法](https://github.com/SandyYuR/Zhongzhou-Goose)

在浏览器中编辑键盘布局、弹出预设、主题、图标和符号面板。可直接导入／导出文件；要将修改保存到手机，请先在中州鹅里开启「在线编辑器」，再从手机显示的局域网地址配对。新正式版 Android 包名为 `io.github.sandyyur.zhongzhougoose`，不会覆盖旧应用或自动迁移数据；请在旧应用中备份，再到新应用恢复。

编辑器维护分支为 `site`。在仓库根目录运行 `python -m http.server --bind 127.0.0.1` 即可在 `http://127.0.0.1:8000/` 本地预览，无需前端构建。

运行 `node --test tests/*.test.cjs` 时，默认读取同级 `Zhongzhou-Goose` 仓库的内置资源。自定义 checkout 可将 `FXR_ROOT` 指向输入法仓库根目录；也可沿用 `FXR_ASSETS` 指定 `app/src/main/assets/bundled`。CI 对照输入法的 `Zhongzhou-Goose` 分支。

输入法更新内置预设后，在编辑器根目录运行 `node tests/gen-presets.cjs`，同步 `data/` 中的 JSON 和 `js/` 中的内嵌副本，再运行 `node tests/gen-presets.cjs --verify` 检查两份数据是否都与输入法一致。若内嵌脚本有变动，同时更新 `index.html` 中对应脚本的 `?v=` 缓存版本。
