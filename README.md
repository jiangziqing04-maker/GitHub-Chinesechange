# GitHub Chinesechange

> 专为 **Windows 版 GitHub Desktop 4.0.1+** 打造的 **零依赖全中文静态汉化包 + 高对比磨砂视觉与自由配色细调引擎**。

[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/Node.js-18%2B-34d399.svg)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Dependencies-0-818cf8.svg)](#)
[![Target](https://img.shields.io/badge/GitHub%20Desktop-4.0.1%2B-f59e0b.svg)](#)

---

## 核心特性

### 1. 彻底全中文静态汉化 + 安全动态兜底
- **零依赖作用域感知静态补丁引擎 + V8 语法校验**：追踪 React `createElement` 子节点、显式 UI 属性键与 Electron 菜单标签，严格跳过代码逻辑比较（`===`）、`switch/case`、内部枚举与系统路径，写入前通过 V8 `vm.Script` 完整语法验证。
- **全面覆盖 GitHub Desktop 4.0.1 全模块（1,175 条全中文词条 + 9 条动态模板）**：涵盖主菜单、更改/历史/差异对比、提交/推送/拉取/合并/变基/暂存、分支/工作树/拉取请求、新手教程、全部 9 个选项设置页、Copilot 智能助手与自定义模型提供商。
- **运行时动态中文兜底**：自动转换相对时间（如 `3 minutes ago` → `3 分钟前`）与动态文件计数，严格跳过代码 Diff、文件名、分支名与提交记录。

### 2. 高对比度磨砂视觉系统 & 自由配色细调
- **5 套高对比度精品视觉预设**（全量覆盖核心界面变量，并同步 Windows 11 原生深/浅色 DWM 玻璃底板，彻底杜绝白底透字）：
  - `深邃磨砂 · 暗夜 (Frosted Midnight)`
  - `清透霜雪 · 晴昼 (Frosted Daylight)`
  - `北欧冰霜 · Nord`
  - `静谧夜蓝 · Tokyo`
  - `极简纯黑 · OLED`
- **专属「自由配色细调」+ 实时 WCAG 对比度检测**：可针对个人喜好独立精调主窗口底色、侧栏/卡片底色、主正文色、次要文字色、主题强调色和代码差异区底色，实时评分并自动匹配按钮反差色。
- **Windows 11 原生窗口材质**：支持 `Acrylic 亚克力`、`Mica 云母`、`Mica Alt (Tabbed)` 与纯色模式，Win10 自动降级为细腻毛玻璃层。
- **多字体与自定义背景图**：独立定制 UI 中文字体与编程等宽字体（支持连字开关），支持本地壁纸导入、模糊度/遮罩强度/范围调节及 Diff 可读性保护。
- **专属内嵌个性化入口**：标题栏右上角新增 **`个性化`** 胶囊按钮，亦可通过菜单 `帮助 → 外观与个性化(P)…` 或快捷键 **`Ctrl + Shift + ,`** 随时打开，所有改动实时生效。

### 3. 彩色交互式终端 & 无损备份机制
- **0 外部依赖**：无需 `npm install`，下载即用。
- **安全可逆**：首次安装自动创建带 SHA-256 校验的 `.ghcc-backup` 原版备份，每次重装/切换模式均基于原版文件幂等生成，支持随时一键无损还原官方原版。
- **灵活模式**：支持 **完整版（汉化 + 磨砂美化）**、**仅全中文静态汉化**、**仅磨砂视觉引擎** 自由切换。

---

## 快速开始

### 前置要求
- Windows 10 / Windows 11（推荐 Windows 11 以体验原生 Mica / Acrylic 磨砂材质）
- 已安装 [GitHub Desktop](https://desktop.github.com/)（4.0.1 及兼容版本）
- 已安装 [Node.js 18+](https://nodejs.org/)

### 方式一：下载 Release 压缩包（推荐普通用户）
1. 前往本仓库右侧 **Releases** 页面，下载最新的 `GitHub-Chinesechange-v1.0.0-win.zip` 并解压。
2. 直接双击文件夹内的 **`启动-GitHub-Chinesechange.bat`**。
3. 使用键盘 `↑ / ↓` 选择 **「一键安装完整版」** 并按 `Enter`，完成后重启 GitHub Desktop 即可！

### 方式二：克隆源码 / 命令行运行
```powershell
git clone https://github.com/jiangziqing04-maker/GitHub-Chinesechange.git
cd GitHub-Chinesechange

# 启动彩色交互式终端
node bin/cli.mjs
```

### 常用命令行参数
| 命令 | 说明 |
| :--- | :--- |
| `node bin/cli.mjs` | 启动彩色交互式终端（支持方向键与数字键） |
| `node bin/cli.mjs --install` | 直接安装完整版（全中文汉化 + 磨砂美化） |
| `node bin/cli.mjs --i18n-only` | 仅安装全中文静态汉化 |
| `node bin/cli.mjs --theme-only` | 仅安装磨砂美化与个性化面板 |
| `node bin/cli.mjs --restore` | 一键无损还原官方原版 |
| `node bin/cli.mjs --dry-run --install` | 安全演练模式（校验替换与语法，不修改磁盘文件） |
| `node bin/cli.mjs --status` | 查看本机检测状态与备份情况 |
| `node bin/cli.mjs --path <dir>` | 手动指定 GitHub Desktop 安装目录 |

---

## 项目结构

```text
GitHub-Chinesechange/
├── bin/cli.mjs                      # 彩色交互式终端主入口
├── 启动-GitHub-Chinesechange.bat    # Windows 一键双击启动器
├── locales/zh-CN/                   # 模块化全中文词典（6 个 JSON 模块）
├── src/
│   ├── ansi.mjs                     # 24-bit 真彩色终端 UI 与交互菜单组件
│   ├── locator.mjs                  # 自动探测安装版本与 Windows 系统材质支持
│   ├── backup.mjs                   # SHA-256 自动备份与一键无损还原
│   ├── patcher/                     # 静态 AST 汉化器、主进程与 HTML 注入器
│   └── runtime/                     # 注入到 GitHub Desktop 的磨砂引擎与 6-Tab 个性化面板
├── scripts/
│   ├── verify-dictionaries.mjs      # 词典完整性与正则校验
│   ├── check-syntax.mjs             # 全仓库脚本语法校验
│   ├── extract-strings.mjs          # 新版本未翻译 UI 文案提取器
│   └── build-release.mjs            # 一键生成 GitHub Release 压缩包与 SHA256SUMS
└── .github/                         # GitHub Actions CI 与 Issue 模板
```

---

## 常见问题

- **GitHub Desktop 自动更新后汉化/美化没了？**
  官方更新会创建新版本号目录（如 `app-4.0.2`）。只需重新双击 `启动-GitHub-Chinesechange.bat` 再次安装即可自动适配最新版本目录；你的配色、壁纸与字体配置保存在 `%APPDATA%\GitHubChinesechange\config.json`，**不会丢失**。
- **想恢复官方原版怎么办？**
  双击 `启动-GitHub-Chinesechange.bat` 选择「一键无损还原官方原版」，或运行 `node bin/cli.mjs --restore`。

---

## 参与贡献与开源协议

欢迎提交 Issue 或 Pull Request 完善词条与视觉主题，详情请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md)。  
本项目基于 [MIT License](./LICENSE) 开源，与 GitHub, Inc. 无官方关联。
