# Changelog

本文件记录 Papertrails（foldpaper）自 GitHub 仓库下载源码以来在本地所做的全部改动。
版本节奏延续上游（v10.5 → v10.6），2026-12-19 至 2026-12-20。

## v10.6（2026-12-20）

本版本为「引导流程与交互修复」版本，集中修复序章引导、登录页动效、RUN 状态保持与任务栏刷新等一系列问题。

### 一、序章引导任务重做（`game/quest.js`、`core/state.js`、`main.js`、`game/puzzles.js`）

- 为 quest 引入 `stage` 状态机（`keys` → `granny` → `quest`），持久化到 `progress.quests_v2.stage`，并对老存档做推断兼容。
- 开局任务栏显示「找到五个水晶钥匙破除迷雾 x/5」，由 `puzzle:key` 事件驱动实时刷新。
- 水晶集齐（`puzzle:effect bounds`）后触发三段式演出：先提示「材料收集婆婆似乎有话要对我说」，再镜头飞向婆婆并令书页瓦片围绕其立起（`state.worldFocus`，由 `main.js` 的 `world.update` 使用），随后镜头切回主角、焦点复位，任务栏改为「寻找材料收集婆婆」。此阶段不弹对话框，需玩家自行走到婆婆身边。
- 提示语与镜头时序调优：新增 `CUE_DELAY=2000`（等上一条 toast 消失后再弹提示）、`VIEW_MS=800`（提示完整显示后再转移镜头），避免两条提示重叠、提示未看清就切镜头。
- 玩家走到婆婆身边（`beginStarQuest`）自动接取星星任务（引导三，forced，仅「好的，我去找」按钮）；之后任务保持手动接取。
- 修复任务栏道具数量不更新：拾取星星时 `render()`，并监听 `game:collect` / `game:lantern` / `game:explore` 事件实时刷新。
- 拒绝任务或完成交付后立即清空任务栏内容（渲染 `!accepted` 分支改为清空标题/进度）。
- 水晶拾取后从地图移除（`game/puzzles.js` 中从 parent 移除）。

### 二、登录页动效修复（`ui/landing-fx.js`）

- 动物贴底：改用 canvas 自身 `clientWidth/clientHeight` 定位，动物脚部落在底边，不再被面板文字遮挡；触屏设备动物尺寸缩小。
- 顶部飞鸟：改为程序化绘制游戏同款俯视纸鸽（白/灰 `#f6f1e6` / `#e9e2d4`，取自 `life/life.js` 的 DOVE 顶点），无外部图片依赖，结伴飞行。
- 飞鸟高度：新增 `skyCeiling()` 测量面板顶部，将鸟群限制在面板上方，避免被前景 UI 遮挡。
- 全端扇翅：修正缩放轴（压缩翼展 x 而非身体 y），`reduce` 模式下也保留扇翅，手机端正常显示。
- 狐狸步态：按物种帧表交替（狐狸 `stand`/`walk`，猫狗 `walk_a`/`walk_b`），修复「滑行」问题。

### 三、RUN 状态持久化（`player/controls.js`、`ui/touch-ui.js`）

- 修复输入锁期间误清 run：钓鱼、飞回起点、镜头演出等 `state.inputLock` 状态下不再解除 RUN（`getInput` 分支不再清 `running`）。
- 触摸 RUN 为持久意图：新增 `runFromLatch` 标记，失焦/镜头切换后保留 latch 来源的 run；移除触摸 UI 在 `blur`/`visibilitychange` 时对 RUN latch 的自动复位（避免合成 keyup 清掉 run 并造成按钮与速度不同步）。
- PC 端真实 Shift 松开仍正常停止，避免演出期间 keyup 丢失导致卡在 run。
- 登录页点击 NEW/CONTINUE 后立即隐藏另一个按钮（`main.js` 的 `launch()`），避免加载期间误点。

### 四、构建与运行环境

- 修正入口：源码 `index.html` 的模块入口由 `/src/main.js` 改为 `/main.js`，修复 Vite build 失败。
- 运行环境：Node v22.23.4 / npm 10.9.9，`npm run dev:host` 启动 Vite dev server（端口 5173），`npm run build` 正常产出。

## v10.5 及之前

延续上游版本，玩法为「谜题任务链」：序章收集 5 枚水晶解锁空气墙后，由收集屋婆婆依次发布 12 段谜题任务（夜拾星星、收集类、钓鱼、带来动物、点亮灯、触碰骆驼等），含村民对话框（接受/拒绝/10s 冷却）、任务栏进度、镜头演出等。历史要点见 README「近期版本要点」。
