# 贡献指南 (Contributing)

非常欢迎参与 **GitHub Chinesechange** 的开源共建！无论是补充漏翻词条、适配新版本，还是分享高颜值磨砂配色主题，我们都非常期待你的 Pull Request。

---

## 1. 补充或优化汉化词条

所有汉化词典位于 `locales/zh-CN/` 目录，按功能模块划分：

| 文件 | 适用范围 |
| :--- | :--- |
| `main-menu.json` | 主进程顶部菜单（文件/编辑/视图/仓库/分支/帮助）与系统对话框 |
| `ui-core.json` | 主界面工具栏、更改/历史记录、提交区、分支、工作树、差异对比 |
| `settings.json` | 选项设置全部 9 个标签页与仓库设置 |
| `copilot.json` | Copilot 智能提交、冲突解决与自定义模型提供商 |
| `dialogs.json` | 各类弹窗、确认框、冲突提示与报错信息 |
| `tutorial-and-misc.json` | 欢迎页、新手教程引导、空白页建议与零散提示 |

### 翻译规范
- **彻底全中文**：常规术语全部翻为地道中文（提交、推送、拉取、获取、暂存、合并、变基、压缩合并、工作树、拉取请求、克隆等），仅保留专有品牌与通用缩写（GitHub、Git、Copilot、VS Code、SHA、URL、SSH、LFS 等）。
- **菜单助记符**：`main-menu.json` 中请保留 Windows `Alt` 助记键格式，例如 `文件(&F)`、`新建仓库(&R)…`。
- **请勿添加过短且无上下文的通用程序关键字**（如 `null`、`undefined`、`function`、`string`、`error` 等）。

### 适配 GitHub Desktop 新版本（如 4.0.2+）
在本地安装新版 GitHub Desktop 后，运行内置扫描脚本即可自动列出未收录的高频候选 UI 文案：
```powershell
node scripts/extract-strings.mjs
```

---

## 2. 新增视觉主题预设

打开 `src/runtime/ghcc-themes.js`，在 `THEMES` 对象中按照现有结构新增主题即可（个性化面板会自动渲染卡片与预览色块）：
- 请确保主正文色 `text` 与表面底色 `surface` 的对比度满足 **WCAG AA ≥ 4.5:1**（建议 ≥ 7:1）；
- 正确标注 `mode: 'dark'` 或 `'light'`，系统会自动同步 Win11 DWM 玻璃明暗底板与代码 Diff 语法着色。

---

## 3. 提交 PR 前的本地校验

提交前请运行以下命令确保全部校验通过：
```powershell
node scripts/verify-dictionaries.mjs
node scripts/check-syntax.mjs
node bin/cli.mjs --dry-run --install
```

若要打包本地发行版 ZIP 测试：
```powershell
node scripts/build-release.mjs
```
