# Minecraft 皮肤编辑器（本地离线版）

> 本项目由 **DeepSeek 创作**（AI 生成），MIT 协议开源。

一个**完全在本地运行**的 Minecraft 皮肤编辑器：2D / 3D 同步绘制、64×64 与 128×128、区块标注、
图层一键开关、对称绘制、渐变色取色面板……没有任何广告、统计脚本或联网请求，
皮肤数据只保存在你自己的浏览器里。

参考了 [mcskins.org/zh/skin-editor](https://mcskins.org/zh/skin-editor) 的功能点，但代码与素材全部独立实现。

![界面预览](preview.png)

<details>
<summary>浅色主题预览</summary>

![浅色主题](preview-light.png)

</details>

## 下载（Windows 单文件版）

[![Release](https://img.shields.io/github/v/release/bblzge5/minecraft-skin-editor?color=5b8cff)](https://github.com/bblzge5/minecraft-skin-editor/releases/latest)

到 [Releases](https://github.com/bblzge5/minecraft-skin-editor/releases/latest) 下载 `SkinEditor-1.1.1.exe`（约 966 KB），
双击即用：免安装、不需要 Node.js、不联网。首次运行如遇 SmartScreen 提示，点「更多信息 → 仍要运行」。

## 怎么运行

```bash
npm install
npm run dev        # 本地开发服务（默认 4590 端口）
npm run build      # 打包成 dist/index.html（单文件，可双击打开）
```

想直接双击使用，见下面「打包成 exe」。

## 打包成 exe（单文件，可分发给别人）

```bash
node build.mjs                              # 生成 dist/index.html
powershell -ExecutionPolicy Bypass -File build-exe.ps1
# 产物：exe/SkinEditor.exe（约 950 KB，可随意改名）
```

原理：`exe/Launcher.cs` 用 C#（.NET Framework 自带的 csc 编译）把 `index.html` 作为资源嵌进去，
启动时开一个只监听 127.0.0.1 的小 HTTP 服务并打开默认浏览器；没有额外依赖，也不需要 Node。

也可以直接双击 `dist/index.html`：同样能画，只是某些浏览器在 `file://` 下会禁用 localStorage，
刷新后不会自动恢复上次的皮肤。

## 功能

- **2D / 3D 同步绘制**：左边 3D 模型、右边 64×64 纹理，在哪边画另一边立刻更新。
  顶部可以切换「3D」「分屏」「2D」三种视图。
- **深色 / 浅色主题**：右上角月亮/太阳按钮一键切换，默认跟随系统，选择会记住。
- **三语界面**：中文 / English / 日本語，右上角切换，默认跟随浏览器语言，选择会记住；启动窗口也支持三语。
- **2D 缩放平移**：滚轮以鼠标为中心缩放（最大 16 倍），右键 / 中键 / 空格 + 拖动平移，双击或 ⤢ 还原。
- **图层一键开关**：「皮肤图层」卡片右上角的内层 / 外层按钮，一次性显示或隐藏全部对应图层。
- **区块标注**：2D 视图里每个部位都画了边框和名字（内层粉色、外层蓝色，如「头前」「身左」「外右臂上」），
  可以点「标注」关掉。
- **两种像素尺寸**：顶部「尺寸」可切 **64×64** 或 **128×128（HD）**，导入 128 皮肤会自动切换；
  切换时现有画面会按像素等比缩放保留，导出也跟着当前尺寸。
- **工具**：画笔、橡皮、油漆桶填充、吸管取色、旋转视角；
  笔刷 1–16 px，可调不透明度（适合画半透明外层）。
- **颜色**：自带 HSV 取色面板（色相条 + 饱和度/明度方块），可编辑十六进制输入框（支持 `F80` 简写，回车生效）；
  选好颜色后自动列出**这个颜色的渐变色**（11 档，点击即用）；最近使用自动记录，点 `吸管取色` 可以直接在模型上取色。
- **对称绘制**：按面自动镜像（同一个面左右对称），快捷键 `X`。
- **图层控制**：头、躯干、左右臂、左右腿的内层 / 外层可单独显示隐藏。
- **撤销 / 重做**：40 步历史，`Ctrl+Z` / `Ctrl+Shift+Z`。
- **导入 / 导出**：导入 PNG 皮肤（64×64、128×128 HD、老的 64×32 格式会自动转换），
  导出标准 64×64 PNG。
- **模型**：Classic（4px 手臂）/ Slim（3px 手臂）。
- **自动保存**：改动后自动存在浏览器 localStorage 里，下次打开接着画。

### 快捷键

| 按键 | 作用 |
| --- | --- |
| `B` / `E` / `G` / `I` / `H` | 画笔 / 橡皮 / 填充 / 吸管 / 旋转 |
| `Alt` + 点击 | 临时取色 |
| `[` `]` | 减小 / 增大笔刷 |
| `X` | 切换对称 |
| `Ctrl+Z` / `Ctrl+Shift+Z` | 撤销 / 重做 |
| 右键拖动、空格 + 拖动、滚轮 | 旋转 / 缩放 3D 视角 |

## 目录结构

```
skin-editor/
├─ index.html            ← 开发用页面
├─ src/
│  ├─ main.js            ← 交互、相机、2D 编辑器、取色面板、UI
│  ├─ skin.js            ← 皮肤 UV 布局、纹理读写、笔刷/填充、默认皮肤
│  ├─ model.js           ← 3D 模型几何（每个面按皮肤纹理设 UV）
│  └─ style.css
├─ build.mjs             ← 用 rollup 打包成单文件
├─ build-exe.ps1         ← 打包成单个 exe
├─ exe/
│  ├─ Launcher.cs        ← 启动器：内嵌页面 + 本地服务 + 状态小窗
│  └─ icon.ico
├─ serve.mjs             ← 本地静态服务（127.0.0.1）
└─ dist/index.html       ← 构建产物（git 忽略）
```

## 更新日志

### v1.1.1
- 新增**中文 / English / 日本語**三语界面，右上角切换，默认跟随浏览器语言
- 启动窗口同样支持三语（跟随系统语言，也可在窗口内点 中文 / English / 日本語 切换）
- 修复启动窗口版本行中文乱码的问题
- 界面文案全部走 `src/i18n.js`，方便继续加语言

### v1.1.0
- 新增**浅色主题**，右上角一键切换深色 / 浅色，默认跟随系统，选择会保存
- 2D 视图的棋盘格、网格线、笔刷描边同步适配两种主题
- exe 补上版本信息（1.1.0，公司 DeepSeek）与启动窗口版本号

### v1.0.0
- 首个版本：2D/3D 同步绘制、64/128 尺寸、区块标注、缩放平移、内外层一键开关、
  对称绘制、HSV 取色 + 渐变色、导入导出 PNG、单文件 exe

## 说明

- 这是按公开功能独立实现的版本，没有使用 mcskins.org 的代码或素材；
  默认皮肤是程序化生成的，不包含 Mojang 的官方皮肤。
- 渲染使用 Three.js（MIT 协议），已内联进 `dist/index.html`。
- 页面没有任何外部网络请求，断网可用。
- 本项目由 **DeepSeek** 创作，采用 [MIT 协议](LICENSE) 开源。
