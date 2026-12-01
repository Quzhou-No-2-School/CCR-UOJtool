//! 集成测试：比赛组装（计划 Task 6，使用 Task 3 夹具）。

mod common;

use ccr_uojtool_lib::engine::ccr::{ScanOptions, scan_contest};
use ccr_uojtool_lib::engine::model::ProblemKind;
use common::build_fixture_contest;
use std::path::Path;
use tempfile::TempDir;

fn opts() -> ScanOptions {
    ScanOptions {
        default_time: 1.0,
        default_mem: 128.0,
    }
}

#[test]
fn discovers_fixture_contest_in_ccr_order() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let names: Vec<&str> = contest.problems.iter().map(|p| p.name.as_str()).collect();
    assert_eq!(names, vec!["A", "B", "C", "D"]);
}

#[test]
fn problem_a_uniform_fulltext() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let a = &contest.problems[0];
    assert_eq!(a.kind, ProblemKind::Traditional);
    assert_eq!(a.cases.len(), 10);
    // 单一 subtask(100 分) 含 10 点 → 一个子任务覆盖全部测试点。
    assert_eq!(a.subtasks.len(), 1);
    assert_eq!(a.subtasks[0].score, 100);
    assert_eq!(a.subtasks[0].case_start, 0);
    assert_eq!(a.subtasks[0].case_end, 10);
    assert_eq!(a.max_time(), 1.0);
    assert_eq!(a.max_mem(), 128.0);
    assert_eq!(a.checker.as_deref(), Some("fulltext"));
    assert!(a.prb_found);
    assert!(a.warnings.is_empty());
    // 测试点路径相对 data/A/，且按数字感知排序
    assert_eq!(a.cases[0].in_file, Path::new("A1.in"));
    assert_eq!(a.cases[9].in_file, Path::new("A10.in"));
    assert_eq!(a.cases[0].score, 100);
}

#[test]
fn problem_b_mixed_extensions_max_time() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let b = &contest.problems[1];
    assert_eq!(b.cases.len(), 5);
    assert_eq!(b.max_time(), 2.0);
    assert_eq!(b.max_mem(), 512.0);
    assert_eq!(b.cases[0].in_file, Path::new("B1.inp"));
    assert_eq!(b.cases[0].out_file, Path::new("B1.ans"));
}

#[test]
fn problem_c_custom_checker_and_uneven_warning() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let c = &contest.problems[2];
    assert_eq!(c.custom_checker.as_deref(), Some("checker.cpp"));
    // 30/70 两个单点子任务按原样保留，不再拍平。
    let scores: Vec<u32> = c.subtasks.iter().map(|s| s.score).collect();
    assert_eq!(scores, vec![30, 70]);
    assert_eq!(c.score_total(), 100);
    assert_eq!(c.score_error(), None);
    assert!(c.warnings.is_empty(), "warnings: {:?}", c.warnings);
    assert_eq!(c.cases.len(), 2);
}

#[test]
fn problem_d_answers_only() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let d = &contest.problems[3];
    assert_eq!(d.kind, ProblemKind::AnswersOnly);
}

#[test]
fn degrades_when_prb_missing() {
    let tmp = TempDir::new().unwrap();
    build_fixture_contest(tmp.path());
    std::fs::remove_file(tmp.path().join("data/C/.prb")).unwrap();

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let c = &contest.problems[2];
    assert_eq!(c.kind, ProblemKind::Traditional);
    assert!(!c.prb_found);
    assert!(c.warnings.iter().any(|w| w.contains("未在 CCR 中配置")));
    // 点数按 discover 推断，限制用默认值
    assert_eq!(c.cases.len(), 2);
    assert_eq!(c.cases[0].time_limit, 1.0);
    assert_eq!(c.cases[0].memory_limit, 128.0);
    assert_eq!(c.cases[0].in_file, Path::new("C1.in"));
    // 降级题与 CCR ResetTestCases 一致：每点一个 50 分子任务。
    assert_eq!(c.subtasks.len(), 2);
    assert_eq!(c.score_total(), 100);
}

#[test]
fn missing_data_dir_is_error() {
    let tmp = TempDir::new().unwrap();
    assert!(scan_contest(tmp.path(), &opts()).is_err());
}

/// 恶意 .prb：测试点 in/out 含路径穿越 / 绝对路径 / 反斜杠 → 必须跳过并警告，
/// 不得把目录外文件（如 ../../secret.txt）带进导出数据包（终审 I1）。
#[test]
fn rejects_path_traversal_test_points() {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("data/M");
    std::fs::create_dir_all(&data).unwrap();
    std::fs::write(data.join("good.in"), "in\n").unwrap();
    std::fs::write(data.join("good.out"), "out\n").unwrap();
    // 模拟目录外的敏感文件：非法点指向它时绝不能进入 cases
    std::fs::write(tmp.path().join("secret.txt"), "s3cret").unwrap();
    std::fs::write(
        data.join(".prb"),
        r#"<?xml version="1.0" encoding="UTF-8"?>
<problem type="TRA_0_4" maker="ccr-plus" version="1.1.0">
    <source dir="M" file="M" code="100"/>
    <task input="M.in" output="M.out" checker="fulltext" time="10">
        <subtask score="100">
            <point in="good.in" out="good.out" time="1" mem="128"/>
            <point in="../secret.txt" out="good.out" time="1" mem="128"/>
            <point in="/etc/passwd" out="good.out" time="1" mem="128"/>
            <point in="sub\x.in" out="good.out" time="1" mem="128"/>
        </subtask>
    </task>
</problem>
"#,
    )
    .unwrap();

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let m = &contest.problems[0];
    assert_eq!(m.cases.len(), 1, "仅保留合法测试点");
    assert_eq!(m.cases[0].in_file, Path::new("good.in"));
    let illegal: Vec<_> = m
        .warnings
        .iter()
        .filter(|w| w.contains("文件名非法"))
        .collect();
    assert_eq!(
        illegal.len(),
        3,
        "三个非法点各有警告，实际: {:?}",
        m.warnings
    );
}

/// CCR 编译出的 ELF 二进制校验器（名为 checker，无源码扩展名）→
/// 必须发"非源码"警告（终审 I2），不得被当作源码映射。
#[test]
fn binary_custom_checker_warns_not_source() {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("data/K");
    std::fs::create_dir_all(&data).unwrap();
    std::fs::write(data.join("K1.in"), "in\n").unwrap();
    std::fs::write(data.join("K1.out"), "out\n").unwrap();
    // ELF 魔数开头，模拟 CCR 编译产物
    std::fs::write(data.join("checker"), b"\x7fELF\x02\x01\x01binary").unwrap();
    std::fs::write(
        data.join(".prb"),
        r#"<?xml version="1.0" encoding="UTF-8"?>
<problem type="TRA_0_4" maker="ccr-plus" version="1.1.0">
    <source dir="K" file="K" code="100"/>
    <task input="K.in" output="K.out" checker="checker" time="10">
        <subtask score="100">
            <point in="K1.in" out="K1.out" time="1" mem="128"/>
        </subtask>
    </task>
</problem>
"#,
    )
    .unwrap();

    let contest = scan_contest(tmp.path(), &opts()).unwrap();
    let k = &contest.problems[0];
    assert!(
        k.warnings.iter().any(|w| w.contains("非源码")),
        "应发非源码警告，实际: {:?}",
        k.warnings
    );
    // 文件本身仍被记录（UOJ 侧需提示人工适配）
    assert_eq!(k.custom_checker.as_deref(), Some("checker"));
}
