# 自定义主题（dsh-custom-theme）

**DeepSeek Harness（DSH）全能外观与交互自定义套件**：支持 [tweakcn](https://tweakcn.com) CSS/JSON、**VS Code 主题 JSON/JSONC**、**Base16 YAML/JSON** 导入与 **42 套内置预设搜索**，提供**可视化调色盘**、**壁纸自动提色（WCAG 2.1 零失败）**、**IndexedDB 本地图片/视频壁纸（最高 150MB）**、**随主题染色的 WebGL 动态场景**、**菲涅尔微色散液态玻璃**、**思考程度星云滑条**、**右下角实时调色悬浮条**，以及 **10 套内置 + 自定义图片/视频开机动画**。

[English](README.md) · [在线免安装预览（Playground）](docs/playground/index.html)

**v2.7.0 新增 [删除工作区及对话](#删除工作区及对话)**。清理后对话不会散落到「未分组」。[侧栏多选](#侧栏多选与批量删除)也可以直接彻底删除对话。

![浅色模式拖动思考滑条、深色模式选中最高档，以及两种模式下的玻璃预览](assets/liquid-glass.png)

图中使用实际控件和示例模型数据。可选档位由当前模型决定。

**v2.7.0 适配 DeepSeek Harness 0.4.0-rc.2。** 仍在使用 0.3.0-rc.4 的用户可留在 [v2.4.1](https://github.com/cndoin/dsh-custom-theme/releases/tag/v2.4.1)。

| 模块 | 说明 |
| --- | --- |
| **主题** | 支持 tweakcn/shadcn CSS & JSON、**VS Code 主题 JSON/JSONC**、**Base16 YAML/JSON**、**42 套内置预设搜索**、**可视化调色盘**与**壁纸自动提色**；浅色、深色各一套，28 组 WCAG 2.1 体检 |
| **背景** | CSS + WebGL 动态场景（支持随主题主色染色）/ 图片 / **本地大视频与高清图（IndexedDB 最高 150MB）**；支持缩放、焦点位置、主界面透明度、深色独立壁纸、侧栏毛玻璃 |
| **液态玻璃** | 浅/深双模式光学标定 + 菲涅尔掠射边与冰青/粉紫微色散 + 鼠标跟随水波纹；**默认关闭**，提供流畅/均衡/精细三档 |
| **自定义开机动画** | **10 套内置纯 GPU 动效模版**（极光徽章 / Linear 星芒光束 / 液态玻璃幕布 / Raycast 聚光灯 / macOS 流光 Hello / 极客终端启动 / 脉冲星环 / 赛博网格 / 东方水墨 / 极简绽放）+ 自定义静态/动态图片与 MP4/WebM 视频，4 种丝滑退场过渡与一键预览 |
| **交互动效 & 浮窗** | 新回复文字淡入、输入框交互反馈、可选**右下角实时调色悬浮条**，低配机自动降载与多外观插件冲突自检 |
| **思考程度** | 抓住滑块任意位置拖动，玻璃随速度拉伸，高光随方向移动。浮标显示档位名称和序号。松手选定，按 Esc 取消。最高档确认后，悬停或聚焦时才播放星云动画 |
| **对话管理** | 支持侧栏多选、Shift 连选、回收站恢复、彻底删除和整组清理。删除项目目录需要单独确认完整路径 |
| **状态 / 开销** | 外观设置保存在浏览器 `localStorage`。流畅档使用静态玻璃，系统开启减少动态效果后停用跟随光效 |

在 **设置 → 自定义主题 → 启用思考程度滑条** 可以即时开关。默认开启，关闭后仍可使用原生推理等级菜单。
蓝紫轨道和星云动效移植自 [Bai-2008/dsh-better-panel](https://github.com/Bai-2008/dsh-better-panel)（MIT）。

---

## 安装

**桌面版**在应用的插件管理器中添加 GitHub 仓库 `https://github.com/cndoin/dsh-custom-theme`。
已安装的用户在插件页检查更新，应用更改后打开 **设置 → 自定义主题 → 背景与玻璃**。
如使用本地链接安装，请在链接指向的仓库中更新，再重新加载客户端。已有主题和壁纸设置会保留。

下文命令用于 CLI 管理的 `web` 配置。开发环境使用 Node.js 24.22.3 或更新的 24.x，或 26.13.1 及以上。

> **版本兼容性（2027-01-02 核对，安装版 0.4.0-rc.2）**：仅声明已实测的
> **DSH 0.4.0-rc.2**（`engines.dsh` 为 `^0.4.0-rc.2`）。
> 已逐一核对 `app.asar` 与运行中的桌面组合：`__ModuleLoader__.load({id, factory})` 的闭包工厂、
> `ctx.theme.overrideTokens`（仍要求 `{ light, dark }` 成对）、`ctx.locale.register` / `bind`、
> `settings.section` / `settings.section.icon` / `conversation.input.model.options` /
> `shell.overlay` / `sidebar.workspaces.header.action` / `sidebar.workspaces.session.row.action` /
> `sidebar.workspaces.session.menu.item` 插槽、
> `slots.inject` 依赖的 generator 形式、`connection.fetch.register` 的
> `{ path, methods, requestBody, fetch }` 精确路由契约，宿主服务 `connection` /
> `workspaceRegistry` / `sessionPersistence` / `sessions`，以及 `body[data-ds-dark-theme]` /
> `html[data-windows-titlebar]` / `html[data-platform="darwin"]` / `[data-composer-card]` /
> `[data-window-drag]` / `[data-window-drag-exclude]` 等稳定选择器 —— **均未改名**。
> 0.4.0-rc.2 的变化及本版的适配结论：
> 1. **`engines.dsh` 升到 `^0.4.0-rc.2`。** 0.4.0-rc.2 会以 `incompatible-version` 拒绝旧的
>    `^0.3.0-rc.4` 范围；更新后 bundle 与客户端入口重新正常加载。
> 2. **工作区改为拥有环境（存储域 v3）。** 宿主 `Workspace.path` / `status()` 已移除，但 Web
>    投影 `WorkspaceView` 仍提供 `workspaceId`、`title`、`path`（现为默认环境的主目录），客户端
>    `workspaces.list` 快照形状不变；回收站仍使用 `workspaceRegistry.archivedSessionIds` /
>    `archiveSession` / `unarchiveSession`、`WorkspaceActiveSessionError.activity` 与
>    `workspaces.delete(id)`；会话目录与项目目录仍由 `encodeSegment(id)` / `projectKey(cwd)` 派生，
>    搬移/恢复路径逻辑不变。
> 3. **`Theme.listTokens` 现在只报告 14 个公开内置令牌。** 完整样式表仍声明与之前相同的 453 个
>    `--dsw-*` 名称，`overrideTokens` 仍接受任意 `{ light, dark }` 对；所有高流量颜色令牌仍有映射。
>    `--dsw-desktop-window-tint` 是桌面渲染壳的窗口材质变量，不在 Web 令牌表内，刻意不覆盖。
> 4. **模型菜单根部在按钮前插入了一个非交互材质 `<div>`（`MenuSurface`）。** 隐藏重复 Effort 行的
>    逻辑按 `BUTTON[role="menuitem"]` 过滤直接子元素，仍只会标记原生 Effort 行并在卸载时完整恢复；
>    `ModelDirectoryState` 与 `conversation.input.model.options` 的 `locked` / `reportFailure`
>    属主属性均未改变。
> 5. **正文宽度变量与 Conversation 滚动标记迁移**到消息列与滚动区；本插件两者都未使用，样式也不依赖。
> 6. **会话存储**　插件继续使用 `list`、`stat`、`open`、`close` 管理回收站。彻底删除前检查
>    `sessionPersistence.capabilities().delete`，由宿主 `workspaceRegistry.deleteSession(id)` 清理会话文件和登记。
>
> Windows 与 macOS 的窗口适配（Windows 标题栏拖拽修复、macOS 壁纸层的 `no-drag` 豁免）
> 依赖的 `dataset.windowsTitlebar` / `dataset.platform` 两个标记在 0.4.0-rc.2 仍由 preload 写入，逻辑未变。

三条命令：

```bash
git clone https://github.com/cndoin/dsh-custom-theme.git "$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web add link:"$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web install
```

然后重启宿主（`dsh web`）—— bundle 在宿主进程启动时挂载。

### 离线 / 不用 git 的安装方式

每个 [Release](https://github.com/cndoin/dsh-custom-theme/releases) 都带一个
`dsh-custom-theme-<版本>.tgz` 和 `SHA256SUMS.txt`。将两者下载到同一目录，先校验再安装。
压缩包已包含生成好的 `client.js`。

```bash
sha256sum -c SHA256SUMS.txt
mkdir -p "$HOME/.dsh/plugins/dsh-custom-theme"
tar -xzf dsh-custom-theme-2.7.0.tgz -C "$HOME/.dsh/plugins/dsh-custom-theme" --strip-components=1
dsh plugin --profile web add link:"$HOME/.dsh/plugins/dsh-custom-theme"
dsh plugin --profile web install
```

Windows 也可以在 PowerShell 中运行 `Get-FileHash .\dsh-custom-theme-2.7.0.tgz -Algorithm SHA256`，与校验文件中的值比对。

> **没有发布到 npm。** npm 上 `dsh-custom-theme` 这个名字属于另一位作者
> （`Sparrived`，v0.10.0），和本项目无关。本插件只通过 GitHub 分发；
> 从 npm 装 `dsh-custom-theme` 装到的是另一个包。

```bash
grep -A6 '"dsh"' "$HOME/.dsh/profiles/web/package.json"
# dsh-custom-theme 必须出现在 dsh.profile.bundles 里
```

> **报「找不到插件」或 `declares no dsh.bundle`？** pnpm 不一定会为 `link:` 依赖建根链接。自己补一个：
> Windows 用 junction
> （`New-Item -ItemType Junction -Path "$HOME\.dsh\profiles\web\node_modules\dsh-custom-theme" -Target <克隆目录>`），
> 其他系统用软链；并在 profile 的 `package.json` 的 `dependencies` 里写上
> `"dsh-custom-theme": "link:<绝对路径>"`，再跑一次 `dsh plugin --profile web install`。

卸载：`dsh plugin --profile web remove dsh-custom-theme`。

---

## 使用

1. 打开 **设置 → 自定义主题**。
2. 到 [tweakcn.com](https://tweakcn.com) 挑一套主题，点 **Copy theme CSS** 复制。
3. 粘贴进输入框，点 **应用主题**；想把主题配色整个清掉点 **恢复默认**。

### 删除工作区及对话

右键点击侧栏的工作区，选择 **删除工作区及对话…**，也可以从 **设置 → 对话与项目 → 工作区项目** 打开。Harness 自带的 **删除工作区** 只移除登记，留下的对话会出现在「未分组」。

清单包含该工作区的未归档对话，包括折叠的对话。核对标题和数量后，按需要选择下列操作。**两项默认都不勾选，可以单独使用。**

| 选择 | 对话记录 | 项目目录 |
| --- | --- | --- |
| 保持默认 | 移入对话回收站，可恢复 | 保留 |
| 仅勾选「彻底删除对话及原始会话文件」 | 跳过回收站，清除会话目录、关联子智能体记录和旁支对话 | 保留 |
| 仅勾选「同时永久删除整个项目目录」 | 移入对话回收站，可恢复 | 输入完整路径后永久删除 |
| 两项都勾选 | 彻底删除 | 输入完整路径后永久删除 |

![同一示例项目的两个清理预览，左侧为默认状态，右侧勾选两项后等待输入完整路径](assets/workspace-cleanup.png)

**永久删除目录会跳过系统回收站**，包括代码、隐藏文件、`.git` 和未提交的修改。恢复对话不会恢复项目文件或工作区登记。盘符根目录、受保护或不可用的目录、共享或嵌套项目、多目录工作区会禁用此选项。

插件会保留原有归档。对话处理成功后才移除工作区。如果有任务运行、其他对话依赖记录或清单发生变化，请查看结果再重试。已完成的操作会保留。

- **只删除对话**　单条和多选的确认框都可以勾选「彻底删除对话及原始会话文件」，保留工作区和项目文件。
- **清理旧记录**　打开 **设置 → 对话与项目 → 对话回收站**，选择单条 **彻底删除** 或 **清空回收站…**，核对清单后勾选确认。永久删除的对话不可恢复。
- **本地链接更新**　如果版本号已更新，但打开清单仍报错，在插件管理器中停用再重新启用「自定义主题」，让宿主加载新代码。

### 侧栏多选与批量删除

1. 展开需要整理的工作区，点击侧栏标题旁的 **多选对话** 图标。也可以从某条对话的 **⋯ → 多选对话** 开始，这条对话会自动勾选。
2. 点击对话行切换勾选。按住 **Shift** 点击另一行可连续选择，键盘可用 **空格** 或 **Enter** 切换。**全选** 覆盖各个已展开列表中已显示的对话，包括需要滚动才能看到的行。要选更多，请先展开对应的工作区和更多对话。
3. 点击 **删除**，核对条数和标题，再点 **移入回收站**。跨工作区时会显示可用的工作区名称，重名对话会附上对话编号末六位。按 **Esc** 可取消确认，回到列表后再按一次可退出多选。
4. 查看已移入、等待搬移和未完成的数量。失败记录会显示原因，关闭后仍在列表中的失败项保持选中，方便重试。要恢复某条对话，打开 **设置 → 对话与项目 → 对话回收站**。

![浅色侧栏选择三条对话，深色确认框列出相同的三条标题](assets/batch-chats.png)

*示例使用插件实际控件和虚构的对话标题。*

- **选择范围**　空白对话、已归档的对话和折叠隐藏的行不参加全选。收起工作区会取消其中隐藏行的勾选。多选只处理对话，保留工作区和项目文件。
- **处理中**　正在运行或仍被派生对话依赖的记录会保留。仍挂载的空闲对话会先隐藏，释放后打开回收站即可继续搬移。回收站每 4 秒重试一次，最多 30 次，之后可重新打开。
- **单条删除和归档**　原有的 **⋯ → 删除对话…** 仍可使用。Harness 自带的 **归档会话** 会保留原位置的记录，插件不会把归档历史自动移入回收站。

### 总开关

页面最上面是一个开关。**关掉它只是暂时不生效**：插件不再往界面写任何令牌，界面回到 DSH 原生外观，
但你粘贴的 CSS **原样保留**，再打开就立刻恢复。

之所以加这个：以前想对比原生外观只能点「恢复默认」，而那会把调好的 CSS 一起删掉，误点一次就得重贴。
「恢复默认」仍然保留（它就是删除配色），日常请用这个开关。

### 主题画廊

内置 42 套预设，每张卡片画两个色块：左半边是这套主题的浅色配色（页面 / 主色 / 强调色 / 文字），
右半边是它的深色配色。**点击卡片立即应用**，同时把 CSS 填进输入框，方便继续调整。
包括：Claude / 紫水晶薄雾 / T3 Chat / Catppuccin / 笔记本 / 自然 / 海风 / 午夜绽放 / 落日 /
赛博朋克 / 星空 / 新粗野主义 / 极简黑白 / 糖果乐园等 42 套。

### 可读性检查

应用主题后会按 **WCAG 2.1** 给当前模式打分：正文、次要文字、卡片文字、输入框、主按钮、链接、
错误提示，以及三级「淡文字」（tertiary / caption / dimmed / disabled）、Markdown 占位与引用线、
菜单图标、文档预览，再加上**时间线画任务层级和状态文字用的五个状态标记**、
代码块里的 JSON 语法配色、以及 toast 里的操作链接（它落在**反色**底板上，所以按那块板算、不回到底色），
共**二十八组**「文字 / 底色」配对，各按对应门槛判定
（正文 4.5:1，最小号文字与非文字标记 3:1）。

之前这一节只测八组，其余**从来没有被打过分**——所以有主题的说明文字只有 **1.5:1**、
基本看不见，面板上却照样给通过。现在这些盲区都覆盖了，映射也跟着改到能过：
淡文字不再按固定比例「往底色上冲淡水」，`link`、`brand-text`、`label-error` 和主按钮文字
改为对它们真正落在的每一块底色都满足 AA。

内置 42 个 tweakcn 预设现在两套配色下**全部零失败**。

数值算的是插件**真正输出**的令牌，不是原始粘贴值，所以看到的就是屏幕上的结果。这不是空谈：
内置的 Claude 主题在浅色模式下，白字压在橙色主按钮上只有 **3.9:1**，达不到 AA ——
检查会直接标出来，而不是打个绿勾。主题没提供的配对显示 `—`，绝不显示成「通过」。

### 分享码

点 **复制分享码** 会把 CSS **和当时的映射选项**一起编码成一段 `dsct1:…`。
对方粘进同一个输入框就能得到一模一样的主题 —— 光给 CSS 做不到，因为同一套配色在不同开关下映射结果不同。
编码用 UTF-8 且对 URL 安全，所以中文主题名不会丢。

### 背景与液态玻璃

在 **背景与玻璃 → 玻璃预览** 上滑动鼠标或点按，可先试用高光与水波。右侧显示实色占比和实际模糊半径。
即使输入框玻璃处于关闭状态，也能在设置里比较三种档位。输入框聚焦时，文字下方会多一层淡淡的主题底色。
动态壁纸也支持调整主界面和侧栏的实色占比，需要先应用一套主题。

**背景与液态玻璃**是两个相互独立的开关，改完即时生效，不用点「应用主题」：只开玻璃不开背景也能用，
反之亦然。背景有三种类型：

| 类型 | 说明 |
| --- | --- |
| **动态（内置场景）** | CSS 或 WebGL 生成的动态画面 |
| **图片** | HTTP(S) 链接或本地图片。缺少 IndexedDB 时，本地图片会缩放并转成 JPEG |
| **视频** | HTTP(S) 链接或保存在 IndexedDB 中的本地 MP4、WebM、Ogg 视频 |

#### 内置动态场景

七套场景，分两个引擎，都不用下载任何东西：

| 引擎 | 场景 | 说明 |
| --- | --- | --- |
| **CSS** | 极光 · 网格渐变 · 星野 · 网格 | 纯 CSS 关键帧，不会失败，不需要显卡 |
| **GPU** | 星云 · 等离子 · 波纹 | WebGL 片元着色器，一个三角形一次绘制调用 |

CSS 引擎有两条硬约束：

- **只动 `transform` 和 `opacity`**。这两个是合成层属性，所以流式回复刷屏时动画照样在 GPU 上跑。
  如果改成动 `background-position` 或 `filter`，每一帧都要在主线程重绘整个窗口——那正是这个插件
  一直在努力避开的卡顿。
- **系统开「减少动态效果」时直接冻结**。会呼吸的渐变正是这个设置要停的东西，所以给静态帧，
  不是「慢一点的动画」。

GPU 引擎是手写的 GLSL（约 150 行装配代码，零依赖），而且**每套 GPU 场景底下都垫了一层 CSS 场景**：
显卡加速被关掉的机器看到的是渐变，不是黑屏。渲染循环：

- 封顶 **30fps** —— 这么慢的渐变，120fps 一点用都没有；
- 页面隐藏、系统要求减少动态效果、或用户关掉壁纸时**完全停止**；
- 卸载时释放 WebGL 上下文（含 `WEBGL_lose_context`），因为 Chromium 每个渲染进程只允许约 16 个
  活跃上下文，一个挂着的 canvas 就占掉一个。

> **为什么不用 `vanta.js` / `@paper-design/shaders` / `shader-web-background`？** 三个都评估过。
> Vanta 要拖进 three.js 且自己跑无条件的 rAF 循环；Paper 自己的 README 说破坏性变更会在 `0.0.x`
> 补丁版本发布、要求锁版本，这对一个靠 `git pull` 装进配置目录的插件是坏选择；
> `shader-web-background` 架构上最接近，但它是 Closure 编译产物，没有 npm 包。
> 把任何一个改造成这里的生命周期，都比自己写装配层更大。

流动速度和场景浓度各有滑块和档位下拉。

#### 为什么没有「窗口透视」模式

最想要的效果是：把 Wallpaper Engine（或任何动态桌面）铺在应用**后面**，让窗口半透明。**当前 DSH
桌面版做不到**，而且原因在主进程，不在插件里：

- Electron 只能通过 `transparent: true` 这个**创建窗口时**的标志实现窗口透明。DSH 打包的
  `lib/main.js` 里 `transparent:` 出现 **0 次**。
- Windows 上主窗口是用**不透明**的 `backgroundColor`（`chromeFallbackFill()` →
  `#1b1b1c` / `#f9fafb`）加 `titleBarStyle: 'hidden'` 创建的。
- `backgroundMaterial: 'acrylic'` **只出现在欢迎页窗口**上；`vibrancy` /
  `backgroundColor: '#00000000'` 只出现在 macOS 上。
- preload 没有暴露任何渲染进程可调用的 `setBackgroundColor`，也没有窗口控制相关的 IPC 通道，
  所以插件在运行期改不了。

硬要做就得改 `app.asar` 并重新签名，每次 DSH 升级都要重做一遍，等于把插件变成宿主的私人分叉。
内置动态场景是诚实的替代方案：动画发生在**窗口内部**——那才是插件被允许画的地方。

每个参数都同时提供**下拉选档**和**滑块拖动**（两者保留、实时联动）：选档给一个精确值，
拖动滑块则自动切到「自定义」。玻璃提供 **流畅、均衡、精细** 三档预设。
「流畅」使用单层浅模糊。「均衡」和「精细」会让玻璃高光跟随鼠标，并从点击处扩散出水波。
可调节玻璃透明度、模糊、饱和度、圆角、边缘高光、阴影和水纹强度。玻璃外轮廓保持固定。

**字体接管默认关闭**：tweakcn 的 `--font-sans` 通常只有拉丁字体（如 `Geist, sans-serif`），
没有中文字体。以前默认开启时，插件会把它内联写到 `<body>`，顶掉 DSH 内置含「苹方 / 微软雅黑」的字体栈
并绕过你在设置里选的字体，中文回退到系统字体、再叠加伪粗体，看起来就「变厚、发糊、没法用」。
现在默认不动 DSH 的字体栈，旧配置里的开启状态也会在加载时自动改回关闭；确实需要主题字体的，
可在「映射选项」里手动打开（并建议自行为字体栈补上中文字体）。

在「自定义主题」中打开**流式回复与交互动效**后，新到的文字会在约 145 毫秒内淡入。文字到达节奏由 DSH 控制，
Markdown、链接、选中和复制继续使用原生行为。系统开启「减少动态效果」时会关闭这些动画。
输入框聚焦后仍保留玻璃底色和模糊，焦点边框由宿主管理。

看不到效果时，卡片底部的「运行状态」JSON 会把**主题层**和**背景层**分开报告
（`theme.active` / `theme.tokenCount` / `theme.suspended` 与 `wallpaper.*`），
所以不会再出现「主题明明生效了、却因为背景没开而显示成关闭」这种误判。

---

## 兼容性矩阵（摘要）

| 来源 | 导出形式 | 处理方式 |
| --- | --- | --- |
| tweakcn v4 默认 | oklch 的 `:root` / `.dark` | 按源码顺序合并声明块 |
| tweakcn v3 / 旧版 | 裸 HSL 三元组、`hsl()`、hex、`rgb()`（含逗号式）、`@layer base` 包裹（含双 `@layer`） | 包装三元组；递归下降 + 分号断句，缩进无关 |
| shadcn registry item JSON | `cssVars.theme/light/dark` | JSON 别名映射（`letter-spacing` / `shadow-offset-x` 等） |
| `registry.json` 索引 | `items[]` 数组 | 读取条目 |
| v0.dev 导出 | `@theme inline` 位于 `:root` 之前，含额外 `@import` | 保留非自引用字体字面量，其余整块丢弃 |
| 社区导出 / 导入框 | 多格式混排、注释内夹声明、BOM、CRLF、markdown 栅栏、无末尾分号 | 先剥注释与栅栏，再提取声明 |
| 单套配色主题 | `.dark` 常是 `:root` 的副本 | 比较 32 个颜色变量，差异 < 10% 判为单套，自动派生另一套（可关） |

### 用证据说话 / Proof, not a claim

兼容性由可复跑的脚本验证，不是声明：`generator-parity.mjs` 按 tweakcn 源码逐字重建
`generateThemeCode()` 的 v3 / v4 分支与 `colorFormatter()` 的 4 种颜色格式（**10 种真实导出**）；
`format-matrix.mjs` 覆盖 18 种写法；`adversarial-probe.mjs` 覆盖 42 个对抗用例
（`:root:not(.dark)`、`:is(.dark)`、CSS 嵌套 `&`、`!important`、负 hue 裸三元组等）；
`audit-findings.mjs` 对应上游源码审计发现；`preset-sweep.mjs` 跑 42 套官方内置主题。

---

## 技术要点（摘要）

1. **安全解析**：只读取 CSS 变量声明；选择器、`@apply`、`@import`、`url()`、`@theme inline` 自引用块一律忽略 ——
   **粘贴的文本从不作为样式表插入页面**。用户 URL 先校验再进 CSS：拒绝 `javascript:`、`file:`、
   SVG data URL、含引号 / 反斜杠 / 括号的字符串。栅格 data URL ≤ 1.5 MB，本地视频通过 IndexedDB 引用。
2. **`overrideTokens` 单层**：解析结果通过 `ctx.theme.overrideTokens()` 叠加一层覆盖层，浅色与深色分别下发。
3. **只改 2 个壳层令牌**：背景只让 `--dsw-alias-bg-base`、`--dsw-specific-sidebar-fill` 变半透明，
   代码块 / 轨迹表 / 消息卡片使用的 `--dsw-alias-bg-layer-1/-2` 一律不动；无自定义主题时一个令牌都不覆盖。
   部分面板直接取色的静态色阶（38 档）按页面色与墨色在两端插值重建，不是只改 alias 层。
4. **稳定 `data-*` 选择器**：玻璃挂在 `[data-composer-card]`（DSH `InputBar` 的稳定属性），不依赖哈希类名。
5. **玻璃不动元素几何**：输入框没有 `transform` / `scale`；只有一层高光与扫光跟随指针，
   弹性位移夹紧到 6px 以内。`pointermove` 仅在指针进入时挂载、离开即卸；rAF latest-wins、`passive: true`，
   并有 `(hover:hover) and (pointer:fine)`、`prefers-reduced-motion`、`pointer:coarse` 三重门控。
6. **降级齐全**：无 `backdrop-filter` 回退实色、降低透明度偏好时完全不透明、页面隐藏时暂停视频、
   性能模式把模糊压到 8px。

共接管 **192–204 个令牌**（随主题来源略有差异，含静态色阶 38）。几个刻意保留的决定
（边框默认降透明度、近灰 `--destructive` 忽略、`--chart-3/-4` 需过色相窗口、hover 方向按模式分）
在英文 README 逐条说明。

---

## 开发

```bash
node scripts/build.mjs              # 从 src/ 生成 client.js
npm test                            # 204 项测试 + 6 个兼容性脚本
node scripts/dump-mapping.mjs X.css # 打印某套主题的完整映射表（调试用）
```

`npm test` 依次跑 `tests/core.test.mjs`、`tests/backdrop.test.mjs`（含 VM 端到端 DOM 注入验证）、
`format-matrix.mjs`、`adversarial-probe.mjs`、`generator-parity.mjs`、`import-placeholder.mjs`、
`audit-findings.mjs`、`preset-sweep.mjs`；同时校验 `client.js` 与 `src/` 字节级一致、
内联 core 与 ESM 模块行为一致。`client.js` 是生成物，**别手改** —— 测试里有一项只读地在内存里重建
并与它逐字节比对，改歪了会直接红。`preset-sweep.mjs` 使用仓库内冻结的 tweakcn 预设快照，
离线即可运行，不需要外部 checkout。浏览器半侧以
`window.__ModuleLoader__.load({ id, factory })` 注册，React 由工厂参数注入（不打包），主题状态存在浏览器里；
宿主入口 `index.js` 注册对话回收站路由，`conversation-trash.js` 管理会话，`workspace-removal.js` 核对项目清单与目录。

---

## 许可

MIT。内置预设来自 tweakcn（Apache-2.0），CSS 变量值本身不构成创造性表达，此处仅作格式示例。

研究证据与方法见仓库内 `docs/`。
