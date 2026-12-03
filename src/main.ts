//! 前端入口：状态管理、IPC 调用与界面渲染（vanilla TS，无框架）。
//! 全部节点用 DOM API 构建，不使用 innerHTML，避免不可信内容注入。

import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  buildEditsPayload,
  defaultEdit,
  fmtNum,
  fmtRange,
  isConvertible,
  kindLabel,
  scoreTotal,
  subtaskSummary,
  targetLabel,
  validateEdits,
} from "./lib";
import type {
  BuiltinCheckerDto,
  ContestDto,
  ExportReport,
  ExportTarget,
  ProblemDto,
  ProblemEditState,
} from "./types";

// ---- 全局状态 ----

let contest: ContestDto | null = null;
let outDir: string | null = null;
let selectedName: string | null = null;
/** 每题编辑状态，键为题目目录名。 */
const edits = new Map<string, ProblemEditState>();
/** 内置校验器目录（启动时从后端加载，供下拉框渲染）。 */
let builtinCheckers: BuiltinCheckerDto[] = [];

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`页面缺少元素：${sel}`);
  return el;
};

/** 创建元素的便捷方法（textContent 赋值，天然免注入）。 */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---- 工具 ----

let toastTimer: number | undefined;

function toast(message: string, kind: "error" | "info" = "error"): void {
  const el = $("#toast");
  el.textContent = message;
  el.className = kind;
  el.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 6000);
}

/** 操作期间禁用按钮，防重复点击。 */
async function withBusy(btn: HTMLButtonElement, fn: () => Promise<void>): Promise<void> {
  btn.disabled = true;
  try {
    await fn();
  } finally {
    btn.disabled = false;
  }
}

// ---- 每题编辑状态 ----

function initEdits(): void {
  edits.clear();
  if (contest) {
    for (const p of contest.problems) edits.set(p.name, defaultEdit(p));
  }
}

// ---- 状态栏与按钮可用性 ----

function updateStatus(): void {
  $("#contest-info").textContent = contest
    ? `比赛：${contest.name} — ${contest.path}`
    : "未打开比赛：请先打开比赛目录或导入比赛 zip";
  $("#out-dir-info").textContent = `输出目录：${outDir ?? "未选择"}`;
  const ready = contest !== null && outDir !== null;
  $<HTMLButtonElement>("#btn-export-uoj").disabled = !ready;
  $<HTMLButtonElement>("#btn-export-hydro").disabled = !ready;
  $<HTMLButtonElement>("#btn-export-both").disabled = !ready;
}

// ---- 题目列表 ----

function badge(className: string, text: string): HTMLSpanElement {
  return el("span", `badge ${className}`, text);
}

function renderProblemList(): void {
  const list = $("#problem-list");
  list.replaceChildren();
  if (!contest) {
    list.appendChild(el("p", "placeholder", "未打开比赛：请先打开比赛目录或导入比赛 zip。"));
    return;
  }
  for (const p of contest.problems) {
    const conv = isConvertible(p);
    const card = el("button", "problem-card");
    card.type = "button";
    if (p.name === selectedName) card.classList.add("selected");
    if (!conv) card.classList.add("unsupported");

    const title = el("div", "card-title");
    title.appendChild(el("span", "problem-name", p.name));
    title.appendChild(badge(`badge-kind-${p.kind}`, kindLabel(p.kind)));
    card.appendChild(title);

    const meta = el("div", "card-meta");
    meta.appendChild(el("span", undefined, `${p.cases.length} 个测试点`));
    meta.appendChild(el("span", undefined, `时限 ${fmtRange(p.cases.map((c) => c.time_limit))}s`));
    meta.appendChild(el("span", undefined, `内存 ${fmtRange(p.cases.map((c) => c.memory_limit))}MB`));
    card.appendChild(meta);

    const subtasks = subtaskSummary(p.subtasks);
    if (subtasks !== null) meta.appendChild(el("span", undefined, subtasks));

    const extra = el("div", "card-extra");
    const choice = edits.get(p.name);
    const effective = choice?.spjFile
      ? `SPJ ${choice.spjFile.split(/[\\/]/).pop()}`
      : choice?.checker
        ? choice.checker
        : p.custom_checker
          ? `自定义 ${p.custom_checker}`
          : (p.checker ?? "无");
    extra.appendChild(el("span", "card-checker", `checker: ${effective}`));
    if (p.cases.length > 0 && scoreTotal(p.subtasks) !== 100) {
      extra.appendChild(badge("badge-err", `分值合计 ${scoreTotal(p.subtasks)} ≠ 100`));
    }
    if (!conv) extra.appendChild(badge("badge-unsupported", "V1 不支持转换"));
    if (p.warnings.length > 0) extra.appendChild(badge("badge-warn", `⚠ ${p.warnings.length}`));
    card.appendChild(extra);

    card.addEventListener("click", () => {
      selectedName = p.name;
      renderProblemList();
      renderDetail();
    });
    list.appendChild(card);
  }
}

// ---- 题目详情 ----

/** 只读测试点映射表。targetIdForNames 为 null 时不显示新文件名列。 */
function appendCaseTable(sec: HTMLElement, p: ProblemDto, targetIdForNames: string | null): void {
  sec.appendChild(el("h3", "section-title", `测试点映射（${p.cases.length} 个）`));
  if (!p.cases.length) {
    sec.appendChild(el("p", "placeholder", "该题没有测试点。"));
    return;
  }
  const tbody = el("tbody");
  const thead = el("thead");
  const hr = el("tr");
  for (const h of ["子任务分值", "#", "输入文件", "输出文件"]) {
    hr.appendChild(el("th", undefined, h));
  }
  if (targetIdForNames !== null) {
    hr.appendChild(el("th", undefined, "UOJ 文件名 (in/out)"));
    hr.appendChild(el("th", undefined, "Hydro 文件名 (in/out)"));
  }
  for (const h of ["时限 (s)", "内存 (MB)"]) hr.appendChild(el("th", undefined, h));
  thead.appendChild(hr);

  // 每个测试点 → 所属子任务（下标区间 [case_start, case_end)）。
  const subtaskOf = (index: number) =>
    p.subtasks.find((s) => index >= s.case_start && index < s.case_end);

  p.cases.forEach((c, i) => {
    const tr = el("tr");
    const sub = subtaskOf(i);
    if (sub && i === sub.case_start) {
      // 子任务分值只在该组首行显示，纵向合并到组尾（与 CCR 测试点表格一致）。
      const span = Math.min(sub.case_end, p.cases.length) - i;
      const td = el("td", "num subtask-score", String(sub.score));
      td.rowSpan = span;
      tr.appendChild(td);
    } else if (!sub) {
      // 兜底：该点不属于任何子任务时仍占一格，避免列错位。
      tr.appendChild(el("td", "num", String(c.score)));
    }
    tr.appendChild(el("td", "num", String(i + 1)));
    tr.appendChild(el("td", undefined, c.in_file));
    tr.appendChild(el("td", undefined, c.out_file));
    if (targetIdForNames !== null) {
      // 新文件名规则与后端一致：UOJ `<target_id><i>.in/.out`（uoj.rs）、
      // Hydro `<target_id>/testdata/<i>.in/.out`（hydro.rs），i 从 1。
      const uojTd = el("td", undefined, `${targetIdForNames}${i + 1}.in / .out`);
      uojTd.dataset.mapUoj = String(i);
      tr.appendChild(uojTd);
      const hydroTd = el("td", undefined, `${targetIdForNames}/testdata/${i + 1}.in / .out`);
      hydroTd.dataset.mapHydro = String(i);
      tr.appendChild(hydroTd);
    }
    tr.appendChild(el("td", "num", fmtNum(c.time_limit)));
    tr.appendChild(el("td", "num", fmtNum(c.memory_limit)));
    tbody.appendChild(tr);
  });

  const table = el("table", "case-table");
  table.appendChild(thead);
  table.appendChild(tbody);
  sec.appendChild(table);
}

function addFormRow(
  form: HTMLElement,
  labelText: string,
  inputId: string,
  type: "text" | "number",
  value: string,
  onInput: (v: string) => void,
): HTMLInputElement {
  const label = el("label", undefined, labelText);
  label.htmlFor = inputId;
  const input = document.createElement("input");
  input.type = type;
  input.id = inputId;
  input.value = value;
  if (type === "number") input.step = "any";
  input.addEventListener("input", () => onInput(input.value));
  form.appendChild(label);
  form.appendChild(input);
  return input;
}

/** 把已有控件（如 select / 选择按钮组）作为表单行插入。 */
function addFormControl(form: HTMLElement, labelText: string, control: HTMLElement): void {
  const label = el("label", undefined, labelText);
  form.appendChild(label);
  form.appendChild(control);
}

/** 校验器选择区：内置校验器下拉框 + SPJ 导入按钮。 */
function buildCheckerControls(form: HTMLElement, e: ProblemEditState): void {
  // 内置校验器下拉框：空值 = 自动沿用 CCR 配置。
  const select = document.createElement("select");
  select.id = "edit-checker";
  const autoOpt = document.createElement("option");
  autoOpt.value = "";
  autoOpt.textContent = "自动（沿用 CCR 配置）";
  select.appendChild(autoOpt);
  for (const c of builtinCheckers) {
    const opt = document.createElement("option");
    opt.value = c.id;
    // 标注 Hydro 等价类型，便于用户预判双格式导出结果。
    opt.textContent = c.hydro === null ? `${c.id} — ${c.label}（Hydro 无等价）` : `${c.id} — ${c.label}`;
    select.appendChild(opt);
  }
  select.value = e.checker;
  select.addEventListener("change", () => {
    e.checker = select.value;
    renderProblemList();
    // 内置校验器与 SPJ 互斥：选了内置就清掉 SPJ，避免用户误解优先级。
    if (e.checker !== "" && e.spjFile !== "") {
      e.spjFile = "";
      spjInput.value = "";
      spjNote.textContent = "未导入 SPJ";
      spjNote.className = "card-checker";
    }
  });
  addFormControl(form, "内置校验器", select);

  // SPJ 导入：选择本地 C/C++ 源码作为自定义校验器。
  const spjRow = el("div", "spj-row");
  const spjInput = document.createElement("input");
  spjInput.type = "text";
  spjInput.id = "edit-spj";
  spjInput.value = e.spjFile;
  spjInput.placeholder = "未选择";
  spjInput.readOnly = true;
  const pickBtn = el("button", "spj-pick", "导入 SPJ…");
  pickBtn.type = "button";
  const clearBtn = el("button", "spj-clear", "清除");
  clearBtn.type = "button";
  spjRow.appendChild(spjInput);
  spjRow.appendChild(pickBtn);
  spjRow.appendChild(clearBtn);
  addFormControl(form, "SPJ 校验器", spjRow);

  const spjNote = el("p", "card-checker", "未导入 SPJ");
  spjNote.style.gridColumn = "1 / -1";

  const syncSpjNote = (): void => {
    if (e.spjFile === "") {
      spjNote.textContent = "未导入 SPJ：使用上方内置校验器或 CCR 配置。";
      spjNote.className = "card-checker";
      return;
    }
    spjNote.textContent =
      `已导入 ${e.spjFile}：将打包为 chk.cpp（UOJ）/ testdata 下的 testlib 校验器（Hydro），须为 testlib 格式；内置校验器设置将被忽略。`;
    spjNote.className = "unsupported-note";
  };

  pickBtn.addEventListener("click", () => {
    void withBusy(pickBtn, async () => {
      const path = await open({
        multiple: false,
        title: "选择 SPJ 校验器源码（testlib 格式）",
        filters: [{ name: "C/C++ 源码", extensions: ["cpp", "cc", "cxx", "c"] }],
      });
      if (!path) return;
      e.spjFile = path;
      spjInput.value = path;
      if (e.checker !== "") {
        e.checker = "";
        select.value = "";
        toast("已导入 SPJ，内置校验器设置已清除", "info");
      }
      syncSpjNote();
      renderProblemList();
    });
  });
  clearBtn.addEventListener("click", () => {
    e.spjFile = "";
    spjInput.value = "";
    syncSpjNote();
    renderProblemList();
  });

  syncSpjNote();
  form.appendChild(spjNote);
}

function renderDetail(): void {
  const sec = $("#problem-detail");
  if (!contest) {
    sec.replaceChildren(el("p", "placeholder", "打开比赛后，在这里查看和编辑题目。"));
    return;
  }
  const p = contest.problems.find((x) => x.name === selectedName);
  if (!p) {
    sec.replaceChildren(el("p", "placeholder", "← 从左侧选择一道题。"));
    return;
  }
  const e = edits.get(p.name) ?? defaultEdit(p);
  edits.set(p.name, e);
  const conv = isConvertible(p);

  sec.replaceChildren();

  const title = el("div", "detail-title");
  title.appendChild(el("h2", undefined, p.name));
  title.appendChild(badge(`badge-kind-${p.kind}`, kindLabel(p.kind)));
  if (!conv) title.appendChild(badge("badge-unsupported", "V1 不支持转换"));
  sec.appendChild(title);

  if (p.warnings.length > 0) {
    const ul = el("ul", "warn-list");
    for (const w of p.warnings) ul.appendChild(el("li", undefined, w));
    sec.appendChild(ul);
  }

  if (!conv) {
    sec.appendChild(
      el("p", "unsupported-note", `${kindLabel(p.kind)}在 V1 不支持转换，导出时将自动跳过（仅出现在报告中）。`),
    );
    appendCaseTable(sec, p, null);
    return;
  }

  // 编辑表单（ANS/INT 不显示）
  const form = el("div", "edit-form");
  const targetInput = addFormRow(form, "导出题号", "edit-target-id", "text", e.targetId, (v) => {
    e.targetId = v;
    const id = v.trim() || p.name;
    for (const td of form.parentElement?.querySelectorAll<HTMLElement>("[data-map-uoj]") ?? []) {
      td.textContent = `${id}${Number(td.dataset.mapUoj) + 1}.in / .out`;
    }
    for (const td of form.parentElement?.querySelectorAll<HTMLElement>("[data-map-hydro]") ?? []) {
      td.textContent = `${id}/testdata/${Number(td.dataset.mapHydro) + 1}.in / .out`;
    }
  });
  targetInput.placeholder = p.name;
  addFormRow(form, "时限 (秒)", "edit-time", "number", e.time, (v) => {
    e.time = v;
  });
  addFormRow(form, "内存 (MB)", "edit-mem", "number", e.mem, (v) => {
    e.mem = v;
  });
  buildCheckerControls(form, e);

  const enabledRow = el("div", "checkbox-row");
  enabledRow.style.gridColumn = "1 / -1";
  const enabledInput = document.createElement("input");
  enabledInput.type = "checkbox";
  enabledInput.id = "edit-enabled";
  enabledInput.checked = e.enabled;
  enabledInput.addEventListener("change", () => {
    e.enabled = enabledInput.checked;
  });
  const enabledLabel = el("label", undefined, "导出该题");
  enabledLabel.htmlFor = "edit-enabled";
  enabledRow.appendChild(enabledInput);
  enabledRow.appendChild(enabledLabel);
  form.appendChild(enabledRow);
  sec.appendChild(form);

  const summary = subtaskSummary(p.subtasks);
  if (summary !== null) {
    const total = scoreTotal(p.subtasks);
    const ok = p.cases.length === 0 || total === 100;
    sec.appendChild(
      el(
        "p",
        ok ? "card-checker" : "unsupported-note",
        ok
          ? `${summary}，按 CCR 配置原样导出（UOJ subtask_type min / Hydro subtasks type min）。`
          : `${summary}，合计 ${total} ≠ 100：导出时该题会被拒绝，请先在 CCR 中调整子任务分值。`,
      ),
    );
  }

  sec.appendChild(
    el(
      "p",
      "card-checker",
      "默认值取引擎推断：题号=目录名，时限/内存=各点最大值上取整。校验器留空时由后端按目标映射（UOJ: fulltext→lcmp；Hydro: default）。留空时限/内存则由后端自行推断。",
    ),
  );

  appendCaseTable(sec, p, e.targetId.trim() || p.name);
}

// ---- 打开 / 导入比赛 ----

async function openContestDir(): Promise<void> {
  const path: string | null = await open({
    directory: true,
    multiple: false,
    title: "选择 CCR-Plus 比赛目录",
  });
  if (!path) return;
  try {
    contest = await invoke<ContestDto>("scan_contest", { path });
    selectedName = contest.problems[0]?.name ?? null;
    initEdits();
    renderProblemList();
    renderDetail();
    updateStatus();
  } catch (err) {
    toast(`扫描比赛失败：${String(err)}`);
  }
}

async function importContestZip(): Promise<void> {
  const zipPath: string | null = await open({
    multiple: false,
    title: "选择 CCR-Plus 比赛 zip 包",
    filters: [{ name: "CCR 比赛", extensions: ["zip"] }],
  });
  if (!zipPath) return;
  try {
    contest = await invoke<ContestDto>("import_contest_zip", { zipPath });
    selectedName = contest.problems[0]?.name ?? null;
    initEdits();
    renderProblemList();
    renderDetail();
    updateStatus();
    toast(`已导入比赛：${contest.name}`, "info");
  } catch (err) {
    toast(`导入比赛 zip 失败：${String(err)}`);
  }
}

async function chooseOutDir(): Promise<void> {
  const dir: string | null = await open({
    directory: true,
    multiple: false,
    title: "选择输出目录",
  });
  if (!dir) return;
  outDir = dir;
  updateStatus();
}

// ---- 导出 ----

function setExportButtonsDisabled(disabled: boolean): void {
  for (const id of ["#btn-export-uoj", "#btn-export-hydro", "#btn-export-both"] as const) {
    $<HTMLButtonElement>(id).disabled = disabled;
  }
}

async function exportContest(target: ExportTarget): Promise<void> {
  if (!contest || !outDir) return;
  const invalid = validateEdits(contest, edits);
  if (invalid !== null) {
    toast(invalid);
    return;
  }
  const payload = buildEditsPayload(contest, edits);
  setExportButtonsDisabled(true);
  try {
    const report = await invoke<ExportReport>("export_problems", {
      contestPath: contest.path,
      edits: payload,
      target,
      outDir,
    });
    renderReport(report, target);
  } catch (err) {
    toast(`导出失败：${String(err)}`);
  } finally {
    setExportButtonsDisabled(false);
  }
}

// ---- 导出报告 ----

function renderReport(report: ExportReport, target: ExportTarget): void {
  const dialog = $<HTMLDialogElement>("#report-dialog");
  const summary = $("#report-summary");
  const body = $("#report-body");

  const ok = report.items.filter((r) => r.zip_path !== null && r.errors.length === 0).length;
  const skipped = report.items.filter((r) => r.skipped).length;
  const failed = report.items.filter((r) => r.errors.length > 0).length;
  summary.textContent =
    `目标：${targetLabel(target)}　输出目录：${outDir ?? "—"}　` +
    `成功 ${ok} / 跳过 ${skipped} / 出错 ${failed}`;

  body.replaceChildren();
  for (const item of report.items) {
    const box = el("div", "report-item");
    const head = el("div", "report-item-head");
    head.appendChild(el("strong", undefined, item.problem));
    head.appendChild(
      badge(
        item.target === "skipped" ? "badge-target-skipped" : `badge-target-${item.target}`,
        item.target === "skipped" ? "跳过" : item.target.toUpperCase(),
      ),
    );
    if (item.skipped) head.appendChild(badge("badge-unsupported", "未导出"));
    head.appendChild(el("span", "card-checker", `${item.n_tests} 个测试点`));
    box.appendChild(head);

    if (item.zip_path !== null) box.appendChild(el("p", "report-zip", item.zip_path));
    if (item.warnings.length > 0) {
      const ul = el("ul", "warn-list");
      for (const w of item.warnings) ul.appendChild(el("li", undefined, w));
      box.appendChild(ul);
    }
    if (item.errors.length > 0) {
      const ul = el("ul", "err-list");
      for (const er of item.errors) ul.appendChild(el("li", undefined, er));
      box.appendChild(ul);
    }
    body.appendChild(box);
  }
  dialog.showModal();
}

// ---- 入口 ----

async function loadBuiltinCheckers(): Promise<void> {
  try {
    builtinCheckers = await invoke<BuiltinCheckerDto[]>("list_builtin_checkers");
    // 清单到达后重绘详情，保证下拉框已填充。
    if (contest) renderDetail();
  } catch (err) {
    toast(`加载内置校验器清单失败：${String(err)}`);
  }
}

function init(): void {
  void loadBuiltinCheckers();
  $<HTMLButtonElement>("#btn-open-dir").addEventListener("click", () =>
    void withBusy($<HTMLButtonElement>("#btn-open-dir"), openContestDir),
  );
  $<HTMLButtonElement>("#btn-import-zip").addEventListener("click", () =>
    void withBusy($<HTMLButtonElement>("#btn-import-zip"), importContestZip),
  );
  $<HTMLButtonElement>("#btn-choose-out").addEventListener("click", () =>
    void withBusy($<HTMLButtonElement>("#btn-choose-out"), chooseOutDir),
  );
  for (const [id, target] of [
    ["#btn-export-uoj", "uoj"],
    ["#btn-export-hydro", "hydro"],
    ["#btn-export-both", "both"],
  ] as const) {
    $<HTMLButtonElement>(id).addEventListener("click", () => void exportContest(target));
  }
  $("#btn-report-close").addEventListener("click", () =>
    $<HTMLDialogElement>("#report-dialog").close(),
  );
  renderProblemList();
  renderDetail();
  updateStatus();
}

init();
