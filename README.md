# libtv-video-studio — LibTV 多题材 AI 视频生产工作台

> 当前版本：**`v1.0.0`** · 更新日志见 [CHANGELOG.md](./CHANGELOG.md)

**一句话定位**：基于 **LibTV CLI + FFmpeg** 的多题材通用 AI 视频生产 Agent 技能——你只需用大白话告诉 AI 想拍什么，它就会按专业制片流程帮你完成策划、分镜、配音/配乐、画面生成、网格质检，直到输出带字幕的 1080P 成片 `final.mp4`。

**核心亮点（三层解耦架构）**：
- **统一底座引擎**：模型调度、断点续跑、OpenCV 网格质检与 FFmpeg 混音/字幕合成全部统一。
- **内置 3 大高频题材**：`kids-science`（儿童寓教于乐科普）、`music-video`（音乐 MV）、`short-drama`（9:16 竖屏短剧/漫剧）。
- **支持共创任意新玩法**：通过 `_genre-creator` 与 AI 对话 1–2 轮，即可沉淀自己的专属题材模板。
- **工具与业务资产分离**：仓库 100% 纯代码与文档；连载主角定妆图、音色母带放在你自己的外部目录，通过 `--series` 或 `LIBTV_SERIES_DIR` 零积分跨集复用。

---

## 一、3 分钟安装与环境自检

### 1. 安装技能（二选一）
把本仓库克隆到你的 Agent（Antigravity / Claude Code / Cursor 等）对应的 Skills 目录：

```bash
# 方式 A：全局安装（所有项目通用，以 Antigravity 为例）
git clone https://github.com/lansi-ai/libtv-video-studio.git ~/.gemini/antigravity/skills/libtv-video-studio

# 方式 B：当前工作区安装
git clone https://github.com/lansi-ai/libtv-video-studio.git .agents/skills/libtv-video-studio
```

### 2. 前置依赖
1. **Node.js >= 20**
2. **FFmpeg**（已加入系统 `PATH`，或通过环境变量 `FFMPEG_PATH` 指定可执行文件路径）
3. **Python 3** + `opencv-python` + `numpy`（用于出网格质检图：`pip install opencv-python numpy`）
4. **LibTV CLI (`libtv`)** 已安装并登录账号

### 3. 一键环境自检（复制即跑）
```bash
node -v && ffmpeg -version | head -n 1 && python -c "import cv2, numpy; print('OpenCV OK:', cv2.__version__)" && libtv --version
```
*(Windows PowerShell 可将 `head -n 1` 换为 `Select-Object -First 1`，并用 `;` 连接各条命令。)*

---

## 二、4 大实战场景开箱示例（直接复制开口）

装好技能后，不需要背脚本参数，直接对你的 AI Agent 说话即可：

### 场景 1：直接拍内置的 3 大题材
- **音乐 MV（`music-video`）**：
  > 「用 `libtv-video-studio` 帮我做一条 60 秒的赛博雨夜主题音乐 MV，先用 Mureka V8 生成一首带人声的中文流行歌，16:9 横屏，带歌词字幕。」
- **9:16 竖屏短剧 / 漫剧（`short-drama`）**：
  > 「用 `libtv-video-studio` 拍一集 75 秒的 9:16 竖屏都市反转短剧，主题是“实习生一眼识破假合同”，前 3 秒直接冲突开场，结尾留悬念。」
- **3–6 岁儿童科普（`kids-science`）**：
  > 「用 `libtv-video-studio` 做一集 90 秒的 3–6 岁儿童科普《为什么切洋葱会流眼泪？》，要搞笑故事闯关风格，不要像老师讲课。」

### 场景 2：共创自己的专属新玩法（`_genre-creator`）
> 「我想做一个“怀旧红白机游戏解说”系列，内置题材里没有，请用 `libtv-video-studio` 带我共创并沉淀成一个可复用的新题材 `retro-game`，然后用它开拍第一集《魂斗罗一命通关》。」

Agent 会自动加载 `workflows/_genre-creator.md`，用 1–2 轮简洁访谈确认画幅、音频模式、叙事结构、字幕与片尾规则，调用 `scripts/init-genre.mjs` 生成 `presets/retro-game.json` 与 `workflows/retro-game.md`，你确认后立刻开拍。

### 场景 3：连载 IP / 固定主角跨集零积分复用（`--series`）
如果你有固定主角定妆图和参考音色，把它们放在外部业务目录（例如 `D:/video-workspace/series/my-host/`），直接开口：
> 「用 `libtv-video-studio` 拍一集儿童科普《为什么云朵不会掉下来？》，系列资产加载 `D:/video-workspace/series/my-host`，直接复用里面的主角定妆图和参考音色。」

*(如果长期多系列管理，可设置环境变量 `LIBTV_SERIES_DIR=D:/video-workspace/series`，之后只需说 `--series my-host` 即可。)*

### 场景 4：进阶控成本与半途接入
- **自带现成歌曲跳步做 MV**：
  > 「我已经有做好的歌曲文件 `D:/music/summer.mp3`，用 `libtv-video-studio` 的 `music-video` 题材，只剪 `0:45–1:30` 的副歌高潮段做一条 9:16 竖屏 MV。」
- **临时切换画幅或视频模型**：
  > 「这条短剧临时把视频模型覆写成 `config/models.json` 里我刚注册的离散时长模型，画幅用 `1:1` 方形。」

---

## 三、制作全程体验与“省积分护栏”（2 道人工门禁）

本技能通过 **3 阶段 + 2 道强制人工门禁**，避免“还没定稿就烧光生成积分”：

1. **Phase I · 策划、核查与分镜（0 积分消耗）**
   - AI 按题材完成事实核查（科普类）或乐段/冲突拆解，写出 `storyboard.json`，并自动导出整合方案 **`plan.md`** 与格式化台词审核表 **`script-review.md`**。
   - **🚦 人工门禁 1**：你只需扫一眼表格，用自然语言精准改稿，例如：
     - *「`#03` 台词改成：……，`#05` 画面换成近景特写，`#08` 删掉，其余确认。」*
   - 你未确认前，AI **绝不**发起任何图片、音频或视频生成。

2. **Phase II · 视觉定妆与音色试听（极低积分）**
   - 复用外部 `--series` 母带（0 积分），或只生成极少量主角/场景定妆图（`characters[]` / `locations[]`）；若启用配音，先生成 1 条参考音色供试听，杜绝批量跑完才发现音色不对。
   - **🚦 人工门禁 2**：新角色/新场景定妆图经你点头后，才进入批量视频生成。

3. **Phase III · 自动化生产、网格质检与合成**
   - **音频校准**：`prepare-audio.mjs` 自动测算时长、校验模型档位并切出整包参考音频（用于音频驱动对口型）。
   - **安全调度与续跑**：`libtv-runner.mjs` 支持 `--dry-run` 先预演全部命令，并通过 `libtv-state.json` 记录文件哈希与已完成分镜包，中途断网或失败可**断点续跑**不重复扣费。
   - **网格图质检**：`inspect-clips.py` 把每段视频按画幅自适应拼成带时间戳的质检图，发现某包崩坏只需单包重绘（`--pack pack-02 --force`）。
   - **一键成片**：`assemble-video.mjs` 自动对齐画幅、防短片黑屏、混音限幅、烧录字幕与片尾特效，最终交付 **`final.mp4`** 与 **`final.srt`**。

---

## 四、进阶定制与目录分离最佳实践

### 1. 在 `config/models.json` 中扩展自定义 LibTV 模型
- 打开 [config/models.json](./config/models.json)，参考 `videoModels` 中的 `single-shot-discrete-template` 复制一份新条目：
  - 将 `libtvModel` 改为 `libtv model search` 查到的**准确模型展示名**；
  - 按模型真实能力填写 `modeType`、`durationMode`（`continuous` 或 `discrete`）、`supportedDurations`（如 `[5, 10]`）、`supportsMultiShotPack`、`supportsAudioRef`、`maxRefImages`、`supportedRatios`；
  - 如模型有私有参数，直接填入 `extraParams`（脚本会自动透传为 `--set key=value`）。
- **4 级模型覆写优先级（从低到高）**：
  `config/models.json#defaults` < `presets/<genre>.json#models` < 项目 `storyboard.json#models` < 对话中用户临时指定

### 2. 推荐的目录分离结构
强烈建议将**技能代码**与**个人业务资产/剧集产物**分开存放，更新技能代码时绝不误删素材：

```text
~/.gemini/antigravity/skills/libtv-video-studio/   # 技能工具仓库（纯代码，随时 git pull 更新）

D:/video-workspace/                                # 你的个人业务工作区（独立备份）
├── series/                                        # 设为 LIBTV_SERIES_DIR
│   └── my-host/                                   # 系列 IP 母带（格式见 references/series-bible-schema.md）
│       ├── series-bible.json
│       ├── host-master.png
│       └── voice-host.wav
└── projects/                                      # 每一条视频的工程目录与 final.mp4 成片
```
外部系列包字段规范详见：[references/series-bible-schema.md](./references/series-bible-schema.md)。

---

## 五、仓库目录一览与常见问题（FAQ）

### 当前完整目录树
```text
libtv-video-studio/
├── SKILL.md                             # 总控路由与 3 阶段 2 门禁主流程
├── README.md                            # 本使用手册
├── .gitignore
├── config/
│   └── models.json                      # LibTV 模型能力注册表与 4 级覆写配置
├── references/
│   ├── storyboard-schema.md             # 通用三形态分镜 Schema 规范
│   ├── series-bible-schema.md           # 外部系列 IP 资产包规范
│   ├── qa-checklist.md                  # 通用 + 分题材交付质检清单
│   └── fact-check-rubric.md             # 科普/知识类硬门禁事实核查规范
├── workflows/
│   ├── _genre-creator.md                # 自定义题材 5 维度共创引导流程
│   ├── kids-science.md                  # 儿童科普方法论
│   ├── music-video.md                   # 音乐 MV 方法论
│   └── short-drama.md                   # 9:16 竖屏短剧/漫剧方法论
├── presets/
│   ├── kids-science.json
│   ├── music-video.json
│   └── short-drama.json
└── scripts/
    ├── lib/
    │   └── config-utils.mjs             # 共享配置解析、FFmpeg 与外部 series 加载器
    ├── init-genre.mjs                   # 新题材预设与工作流脚手架
    ├── init-project.mjs                 # 项目目录与初始 storyboard.json 生成器
    ├── export-script-review.mjs         # 导出 plan.md 与格式化 script-review.md
    ├── prepare-audio.mjs                # 三模式音频时长校准与整包音频预混/切片
    ├── libtv-runner.mjs                 # LibTV CLI 统一调度器（去重上传/断点续跑/dry-run）
    ├── inspect-clips.py                 # 16:9 / 9:16 / 1:1 自适应 OpenCV 网格质检图
    └── assemble-video.mjs               # 自适应画幅 FFmpeg 终混、字幕与片尾合成器
```

### 常见问题（FAQ）

**Q1：运行脚本提示找不到 FFmpeg 怎么办？**
- 确认本机已安装 FFmpeg 并加入系统 `PATH`（Windows 可运行 `winget install Gyan.FFmpeg`，macOS 可运行 `brew install ffmpeg`）；
- 如果不想改系统 `PATH`，直接设置环境变量 `FFMPEG_PATH` 指向你的 `ffmpeg` 可执行文件绝对路径即可。

**Q2：某个分镜包画面崩了，怎么只重绘这一个包而不重跑整条片？**
- 直接告诉 Agent「只重绘 `pack-02`」，底层会执行 `node scripts/libtv-runner.mjs run-pack --pack pack-02 --force --storyboard <projectDir>/storyboard.json`；
- 其余已完成的包有 `libtv-state.json` 缓存，完全不会重复扣费，重绘完重新执行 `assemble-video.mjs` 即可更新 `final.mp4`。

**Q3：如何关闭硬字幕或关闭片尾特效？**
- **关闭字幕**：在 `storyboard.json` 中设置 `"subtitles": { "enabled": false, "mode": "none" }`，或在合成命令追加 `--no-subtitles`。
- **关闭片尾特效**：在 `storyboard.json` 中将 `"endingEffect": { "type": "none" }`（默认即无特效；需要时可切换为 `fade-out` 或 `iris-out`）。

**Q4：正式扣积分生成前，怎么预览 AI 打算发给 LibTV 的全部命令？**
- 让 Agent 先跑一次干跑模式：`node scripts/libtv-runner.mjs run-pack --all --dry-run --storyboard <projectDir>/storyboard.json`，它会输出解析后的模型能力与完整待执行命令列表，0 积分消耗。
