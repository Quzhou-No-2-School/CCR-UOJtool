# CCR-UOJtool

把 CCR-Plus 评测器的比赛数据，一键转换为 UOJ / Hydro 在线评测系统的题目数据包。

CCR-UOJtool 是一款桌面应用（Windows / Linux），面向学校信息学竞赛教练与比赛组织者：用 CCR-Plus 在本地评完一场比赛后（通常 4 道题），无需再手工整理测试点、时限和校验器配置——直接打开比赛目录，逐题检查映射，即可导出符合目标 OJ 格式的 zip 数据包，上传后即可开题。

## 功能特性

- **打开即用**：打开 CCR-Plus 比赛目录，或导入打包好的比赛 zip，自动识别其中的题目与测试点
- **智能配对**：支持 `.in/.out`、`.inp/.ans` 等多种扩展名配对，数字感知排序（`A2` 排在 `A10` 之前）
- **配置解析**：读取 CCR 的 `.prb` 题目配置，保留每测试点独立的时限/内存限制与子任务分值
- **自动降级**：未在 CCR 中配置过（缺少 `.prb`）的题目目录，自动按传统题处理并给出提示
- **双格式导出**：UOJ 经典格式（扁平 zip + `problem.conf`）与 Hydro 格式（`problem.yaml` + `testdata/config.yaml`），可单独或同时导出
- **导出前可调整**：逐题修改题号、时限、内存、校验器
- **校验器可选可导入**：内置校验器下拉选择（19 项，标注 Hydro 等价类型），或导入 testlib 格式的 SPJ 源码随包导出
- **导出报告**：逐题列出警告与错误，单题异常不影响其他题导出

## 下载安装

### 预编译版本

从 [Releases](../../releases) 页面下载对应平台的安装包：

- Linux：`.deb`（Debian/Ubuntu 系）、`.rpm`（Fedora 系）或 `.AppImage`（通用免安装）
- Windows：`.msi` 安装包、`.exe`（NSIS 安装向导）或 `*portable.exe`（免安装单文件）

> 免安装版本（Windows portable.exe / Linux AppImage）依赖系统 WebView2 运行时
> （Windows 11 预装，Windows 10 较新版本一般预装；`.msi`/`.exe` 安装包缺 WebView2
> 时会自动下载安装）。

### 从源码构建

环境要求：

| 依赖 | 版本要求 |
|---|---|
| Rust | 1.98+（通过 [rustup](https://rustup.rs) 安装） |
| Node.js | 22+ |

Linux 还需安装系统依赖（Tauri 需要 webkit2gtk-4.1）：

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev libxdo-dev libayatana-appindicator3-dev librsvg2-dev
```

构建步骤：

```bash
npm install
npm run tauri build
```

构建产物位于 `src-tauri/target/release/bundle/` 下（`.deb`、`.rpm`、`.AppImage` 等）。

仓库根有 `rust-toolchain.toml`（pin 到 1.98.0），rustup 会自动使用该版本；本地跑
`cargo fmt --check` / `cargo clippy` 与 CI 用的是同一套规则。

### 版本发布（维护者）

1. 同步三处版本号：`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`（三者必须一致）
2. 提交并推到 `main`，等 CI 全绿（发布工作流会检查同 commit 的 CI 结果）
3. 打 tag 并推送：

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

4. Release 工作流依次：校验版本一致性 → 确认同 commit 的 CI 已绿 → 双平台打包
   → 汇总附件并生成 `SHA256SUMS.txt` → 创建 **Draft Release**
5. 在 [Releases](../../releases) 页面检查草稿与附件，确认无误后点击 Publish

Windows 产物为 `.exe`（NSIS）、`.msi` 与 `*portable.exe`；Linux 产物为 `.deb`、`.rpm`
与 `.AppImage`。

### CI 与安全扫描

| workflow | 触发 | 作用 |
|---|---|---|
| `ci.yml` | PR / push main / 手动 | 质量关（tsc、fmt、clippy）→ 双平台测试与引擎 e2e → release 编译 → 依赖审计 → 汇总 gate |
| `package.yml` | ci / release 调用 | 打包双平台安装包，上传为 workflow artifact |
| `release.yml` | `v*` tag | 版本校验 + CI 绿灯门禁 + 打包 + Draft Release |
| `audit.yml` | PR / 每周一 | cargo-deny（advisory/许可证/来源）、npm audit（仅生产依赖）、PR 依赖审查 |
| `codeql.yml` | PR / push main / 每周一 | Rust / TypeScript / Actions 三语言代码扫描 |
| `dependabot-automerge.yml` | Dependabot PR | 开启 GitHub 原生 auto-merge，由 gate 检查把关后才合并 |

分支保护只需勾选 `Gate · all checks` 一个必需检查；以后增删测试平台不必改保护规则。
Dependabot 配置见 `.github/dependabot.yml`（npm / cargo / github-actions / rust-toolchain
四类，每周检查一次）。

## 使用流程

1. **打开比赛**：点击"打开比赛目录"选择 CCR-Plus 的比赛目录，或点击"导入比赛 zip"选择打包好的比赛 zip。
2. **检查每题映射**：左侧题目列表逐题查看题目类型、测试点数量、时限/内存范围、子任务分值与校验器；右侧可修改题号、统一时限/内存、校验器。有异常的题（如各测试点时限不一致、子任务分值合计 ≠ 100）会显示警告——合计不等于 100 的题在导出时会被拒绝，需先在 CCR 中修正；提交答案题/交互题会置灰并标注"V1 不支持转换"。
3. **选择导出格式**：UOJ / Hydro / 两者。
4. **导出 zip**：选择输出目录，导出完成后在报告对话框中逐题确认 zip 路径与警告信息。
5. **上传 OJ**：登录 UOJ / Hydro 管理后台，逐题上传对应的 zip 数据包。

### CCR-Plus 比赛目录结构示意

CCR-UOJtool 读取的是 CCR-Plus 评测后的比赛目录，结构如下（`src/`、`result/` 会被忽略）：

```
<比赛目录>/
├── .ccr                    # 题目顺序（可选，XML 格式）
├── data/
│   ├── A/                  # 每道题一个目录
│   │   ├── .prb            # 题目配置（XML，未配置过的比赛可能没有）
│   │   ├── A1.in / A1.out  # 测试点数据
│   │   └── ...
│   ├── B/
│   ├── C/
│   └── D/
├── src/                    # 选手代码（本工具忽略）
└── result/                 # 评测结果（本工具忽略）
```

## 支持的输入格式

CCR-Plus 比赛目录（或其 zip 打包）：

- **题目顺序**：来自比赛目录下的 `.ccr` 文件（XML）；缺失时按目录名字母序排列。
- **题目识别**：`data/` 下每道题一个目录，目录内的 `.prb` 文件（XML）记录题目配置；没有 `.prb` 的目录不会被判为题目。
- **测试点配对**：输入文件扩展名 `.in`/`.inp`（含无点形式），输出文件扩展名 `.out`/`.ans`/`.sol`/`.res`/`.std` 等，前后缀一致即配对成一对测试点。
- **每测试点独立限制**：`.prb` 中每个测试点可单独设置时限（秒）与内存（MB），本工具统一取最大值，并在各点不一致时给出警告。
- **自动降级**：未配置 `.prb` 的目录按传统题降级解析（默认 fulltext 校验、时限/内存取默认值 1s/128MB），并在报告中提示"该目录未在 CCR 中配置"。

## 支持的输出格式

### UOJ 经典格式

扁平 zip（**不要子目录**），根层级包含 `problem.conf` 与全部测试点文件。生成的 `problem.conf` 各字段：

| 字段 | 含义 |
|---|---|
| `use_builtin_judger` | 固定 `on`，使用 UOJ 内置评测器 |
| `use_builtin_checker` | 比较器：默认按 CCR `fulltext`（过滤行末空格及文末回车）映射为 `lcmp`（逐行比较）；可在界面从内置校验器下拉框改选。导入 SPJ 时**整行省略**——UOJ 会改用包内的 `chk.cpp`（准备阶段自动编译） |
| `n_tests` | 测试点数量 |
| `n_ex_tests` / `n_sample_tests` | 固定 `0`（本工具不生成额外/样例测试点，见已知限制） |
| `input_pre` / `input_suf` | 输入文件名前缀/后缀，如 `A` + `in` → `A1.in` |
| `output_pre` / `output_suf` | 输出文件名前缀/后缀 |
| `time_limit` | 时限（秒，整数）；各测试点不一致时取最大值并上取整 |
| `memory_limit` | 内存限制（MB） |
| `output_limit` | 输出限制（MB），固定 `64` |
| `n_subtasks` | 子任务数量（按 `.prb` 原样保留） |
| `subtask_end_<t>` | 第 t 个子任务最后一个测试点的全局编号（从 1 起） |
| `subtask_score_<t>` | 第 t 个子任务的满分 |
| `subtask_type_<t>` | 固定 `min`：子任务内各点得分率取最小 × 子任务满分，与 CCR 判分一致 |

### Hydro 格式

zip 内保留一层题名文件夹：

```
<题名>/
├── problem.yaml            # 题目元信息（title 等）
├── problem_zh.md           # Markdown 题面（占位模板，需人工补充）
└── testdata/
    ├── config.yaml         # 测试数据配置
    ├── 1.in / 1.out        # 重命名后的测试点
    └── ...
```

`testdata/config.yaml` 关键字段：

| 字段 | 含义 |
|---|---|
| `type` | `default`（传统题） |
| `time` | 时限，毫秒整数（各点不一致时取最大值） |
| `memory` | 内存限制（MB） |
| `filename` | 文件 IO 前缀（来自 CCR 的 `<task input>`，去掉 `.in`；标准 IO 则无此项） |
| `checker_type` | 默认 `default`。选择内置校验器时：`lcmp` → `default`、`bcmp` → `strict`（Hydro 只有这两个等价内置类型，其余内置校验器会回退 `default` 并警告）；导入 SPJ 时为 `testlib`，并输出 `checker: <文件名>` 指向 `testdata/` 下的 SPJ 源码 |
| `subtasks` | 按 CCR 子任务分组输出，每项 `id`/`score`/`type: min`/`cases`；`type: min` 与 CCR 判分语义一致 |
| `cases` | 仅在题目没有分组信息时使用（平铺列出每个测试点） |

## 格式映射总表

| CCR-Plus | → UOJ | → Hydro |
|---|---|---|
| `data/<题>/` + `.prb` | 扁平 zip（无子目录） | zip 内 `<题名>/` 文件夹 |
| `<point>` 列表（数字感知排序） | `<pre>1.in/.out` … `<pre>N.in/.out` | `testdata/1.in/.out` … |
| 每点 time(s)/mem(MB) 取最大 | `time_limit` = ceil(max_time)，`memory_limit` = ceil(max_mem) | `time: <max*1000>`(ms 整数)，`memory: <max_mem>` |
| `<task input="A.in">` | `input_pre` = 题名（UI 可改），`input_suf in` | `filename: A`（去掉 `.in`） |
| `checker=fulltext` | `use_builtin_checker lcmp` | `checker_type: default` |
| UI 选择内置校验器 | `use_builtin_checker <id>`（19 项可选） | `lcmp`→`default`、`bcmp`→`strict`；其余回退 `default` + 警告 |
| UI 导入 SPJ（testlib） | 打包为 `chk.cpp`，conf 省略 `use_builtin_checker` | 打包到 `testdata/`，`checker_type: testlib` + `checker: <文件名>` |
| CCR 内置自定义校验器 | 警告：CCR 接口（`in ans out .result`）不兼容，需改写为 testlib 或用「导入 SPJ」 | 回退 `default` + 警告（Hydro 无 `ccr` checker_type，且 CCR 校验器不是 testlib 接口） |
| subtask 分值 | `n_subtasks` / `subtask_end_<t>` / `subtask_score_<t>` / `subtask_type_<t> min`（按 `.prb` 原样保留） | `subtasks:` 每项 `id`/`score`/`type: min`/`cases` |
| subtask 分值合计 ≠ 100 | 报告错误并跳过该题 | 同左 |
| ANS/INT 题 | 跳过 + 警告 | 跳过 + 警告 |
| `.prb` 不存在 | 降级为传统题 + 警告 | 同左 |

## 已知限制与未来工作

- subtask 分组按 `.prb` 原样导出（UOJ `subtask_type min` / Hydro `subtasks[].type: min`）；子任务分值合计必须为 100，否则拒绝导出该题
- 不生成/推断 std.cpp、val.cpp（UOJ hack 功能需人工补充）
- 题面不转换（D10）；Hydro 仅占位模板
- CCR 自定义校验器无法自动转换（接口为 `in ans out .result`，与 UOJ/Hydro 的 testlib 接口不同）；请改写为 testlib 格式后在导出界面「导入 SPJ」
- 提交答案题/交互题转换（UOJ submit_answer / interactive 配置）
