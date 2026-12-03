//! 内置校验器目录与导出期校验器选择（内置校验器 / 导入 SPJ 源码）。
//!
//! 目录条目以 UOJ `use_builtin_checker` 名为键（与 UOJ `builtin/checker/` 的
//! Makefile 清单一致），同时给出 Hydro 的等价 `checker_type`（若存在）。
//! 前端下拉框通过 `list_builtin_checkers` IPC 命令读取本目录，避免两端各写一份。

use crate::engine::model::is_checker_source;
use std::path::{Path, PathBuf};

/// 校验器目录项。
#[derive(Debug, Clone, Copy)]
pub struct BuiltinChecker {
    /// UOJ `use_builtin_checker` 名（同时作为前端下拉框的取值）。
    pub id: &'static str,
    /// 中文说明（前端下拉框展示）。
    pub label: &'static str,
    /// Hydro 的等价 `checker_type`；`None` 表示 Hydro 无对应内置校验器。
    pub hydro: Option<&'static str>,
}

/// 支持的内置校验器清单。
///
/// 与 UOJ-System `judger/uoj_judger/Makefile` 的 `EXE_CHECKER` 一致（19 项）。
/// `nyesno.cpp` 虽在源码目录中但 Makefile 未编译，故不列入。
pub const BUILTIN_CHECKERS: &[BuiltinChecker] = &[
    BuiltinChecker {
        id: "lcmp",
        label: "逐行比较（忽略行末空格与文末回车，推荐）",
        hydro: Some("default"),
    },
    BuiltinChecker {
        id: "bcmp",
        label: "逐字节严格比较",
        hydro: Some("strict"),
    },
    BuiltinChecker {
        id: "fcmp",
        label: "逐行全文比较（不忽略行末空格，忽略文末回车）",
        hydro: None,
    },
    BuiltinChecker {
        id: "wcmp",
        label: "单行字符串序列（token 比较）",
        hydro: None,
    },
    BuiltinChecker {
        id: "ncmp",
        label: "单行整数序列",
        hydro: None,
    },
    BuiltinChecker {
        id: "icmp",
        label: "32 位整数",
        hydro: None,
    },
    BuiltinChecker {
        id: "hcmp",
        label: "大整数",
        hydro: None,
    },
    BuiltinChecker {
        id: "rcmp",
        label: "单个浮点数（绝对误差 1.5e-6）",
        hydro: None,
    },
    BuiltinChecker {
        id: "acmp",
        label: "单个浮点数（绝对误差 1.5e-6）",
        hydro: None,
    },
    BuiltinChecker {
        id: "dcmp",
        label: "浮点序列（绝对或相对误差 1.5e-6）",
        hydro: None,
    },
    BuiltinChecker {
        id: "rcmp4",
        label: "浮点序列（绝对/相对误差 1e-4）",
        hydro: None,
    },
    BuiltinChecker {
        id: "rcmp6",
        label: "浮点序列（绝对/相对误差 1e-6）",
        hydro: None,
    },
    BuiltinChecker {
        id: "rcmp9",
        label: "浮点序列（绝对/相对误差 1e-9）",
        hydro: None,
    },
    BuiltinChecker {
        id: "rncmp",
        label: "浮点序列（绝对误差 1.5e-6）",
        hydro: None,
    },
    BuiltinChecker {
        id: "uncmp",
        label: "无序整数序列",
        hydro: None,
    },
    BuiltinChecker {
        id: "yesno",
        label: "YES/NO 序列（忽略大小写）",
        hydro: None,
    },
    BuiltinChecker {
        id: "caseicmp",
        label: "单个 64 位整数（支持多测试用例）",
        hydro: None,
    },
    BuiltinChecker {
        id: "casencmp",
        label: "整数序列（支持多测试用例）",
        hydro: None,
    },
    BuiltinChecker {
        id: "casewcmp",
        label: "token 序列（支持多测试用例）",
        hydro: None,
    },
];

/// 校验器目录项的前端 DTO（serde 序列化，供下拉框渲染）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct BuiltinCheckerDto {
    pub id: &'static str,
    pub label: &'static str,
    /// Hydro 等价 checker_type；None 表示 Hydro 无对应内置校验器。
    pub hydro: Option<&'static str>,
}

/// 全部内置校验器（前端下拉框数据源）。
pub fn checker_catalog() -> Vec<BuiltinCheckerDto> {
    BUILTIN_CHECKERS
        .iter()
        .map(|c| BuiltinCheckerDto {
            id: c.id,
            label: c.label,
            hydro: c.hydro,
        })
        .collect()
}

/// 导出期校验器选择。
#[derive(Debug, Clone, Default)]
pub enum CheckerChoice {
    /// 沿用 CCR 配置（自动推断）。
    #[default]
    Auto,
    /// 用户选择的内置校验器。
    Builtin(&'static BuiltinChecker),
    /// 用户导入的 SPJ 源码（testlib 格式），导出时作为 `chk.cpp` 打入包内。
    Spj { path: PathBuf, file_name: String },
}

/// 按 id 查找内置校验器。
pub fn find_builtin(id: &str) -> Option<&'static BuiltinChecker> {
    BUILTIN_CHECKERS.iter().find(|c| c.id == id)
}

/// 解析前端传入的校验器设置：SPJ 优先于内置校验器，空值表示自动。
///
/// 返回 `Err` 表示设置非法（文件不存在、扩展名不支持、未知内置校验器），
/// 该题将不导出；返回的警告会并入导出报告。
pub fn resolve_checker(
    checker: Option<&str>,
    spj_file: Option<&str>,
) -> Result<(CheckerChoice, Vec<String>), String> {
    let mut warnings = Vec::new();

    if let Some(raw) = spj_file.map(str::trim).filter(|s| !s.is_empty()) {
        let path = PathBuf::from(raw);
        if !path.is_file() {
            return Err(format!("SPJ 文件不存在或不是普通文件：{raw}"));
        }
        if !is_checker_source(raw) {
            return Err(format!(
                "SPJ 文件 {raw} 不是 C/C++ 源文件（支持 .cpp/.cc/.cxx/.c）"
            ));
        }
        if checker.map(str::trim).is_some_and(|s| !s.is_empty()) {
            warnings.push("已选择 SPJ 文件，内置校验器设置被忽略".to_string());
        }
        // 打包文件名统一为 .cpp：UOJ 的编译器只按 chk.cpp/chk.c 等固定后缀查找，
        // Hydro 的 cc 语言 key 也只对应 `foo.cc`/`foo.cpp`（.cxx 会编译失败），
        // 统一成 .cpp 两端都能识别。
        let stem = path
            .file_stem()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "chk".to_string());
        let file_name = format!("{stem}.cpp");
        if !looks_like_testlib(&path) {
            warnings.push(format!(
                "SPJ 文件 {file_name} 未包含 testlib.h，UOJ/Hydro 可能无法编译，请确认其为 testlib 格式校验器"
            ));
        }
        return Ok((CheckerChoice::Spj { path, file_name }, warnings));
    }

    if let Some(id) = checker.map(str::trim).filter(|s| !s.is_empty()) {
        let spec = find_builtin(id).ok_or_else(|| format!("未知内置校验器 {id:?}"))?;
        return Ok((CheckerChoice::Builtin(spec), warnings));
    }

    Ok((CheckerChoice::Auto, warnings))
}

/// 粗略判断源码是否包含 testlib.h（只用于导出警告，不阻断导出）。
fn looks_like_testlib(path: &Path) -> bool {
    std::fs::read_to_string(path)
        .map(|s| s.contains("testlib.h"))
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn catalog_ids_unique_and_contains_core_checkers() {
        let mut ids: Vec<&str> = BUILTIN_CHECKERS.iter().map(|c| c.id).collect();
        ids.sort_unstable();
        let before = ids.len();
        ids.dedup();
        assert_eq!(before, ids.len(), "内置校验器 id 不能重复");
        for id in ["lcmp", "bcmp", "wcmp", "ncmp", "rcmp4", "uncmp", "casewcmp"] {
            assert!(find_builtin(id).is_some(), "缺少 {id}");
        }
    }

    #[test]
    fn hydro_mapping_for_default_and_strict() {
        assert_eq!(find_builtin("lcmp").unwrap().hydro, Some("default"));
        assert_eq!(find_builtin("bcmp").unwrap().hydro, Some("strict"));
        assert_eq!(find_builtin("wcmp").unwrap().hydro, None);
    }

    #[test]
    fn resolve_empty_is_auto() {
        let (choice, warnings) = resolve_checker(None, None).unwrap();
        assert!(matches!(choice, CheckerChoice::Auto));
        assert!(warnings.is_empty());
        let (choice, _) = resolve_checker(Some("  "), Some("")).unwrap();
        assert!(matches!(choice, CheckerChoice::Auto));
    }

    #[test]
    fn resolve_builtin() {
        let (choice, warnings) = resolve_checker(Some("wcmp"), None).unwrap();
        match choice {
            CheckerChoice::Builtin(spec) => assert_eq!(spec.id, "wcmp"),
            _ => panic!("应为内置校验器"),
        }
        assert!(warnings.is_empty());
    }

    #[test]
    fn resolve_unknown_builtin_is_error() {
        let err = resolve_checker(Some("nope"), None).unwrap_err();
        assert!(err.contains("nope"), "{err}");
    }

    #[test]
    fn resolve_spj_reads_file_and_warns_without_testlib() {
        let tmp = TempDir::new().unwrap();
        let src = tmp.path().join("my_checker.cpp");
        std::fs::write(&src, "int main() { return 0; }\n").unwrap();
        let (choice, warnings) =
            resolve_checker(Some("wcmp"), Some(src.to_str().unwrap())).unwrap();
        match choice {
            CheckerChoice::Spj { path, file_name } => {
                assert_eq!(path, src);
                assert_eq!(file_name, "my_checker.cpp");
            }
            _ => panic!("应为 SPJ"),
        }
        assert!(warnings.iter().any(|w| w.contains("忽略")));
        assert!(warnings.iter().any(|w| w.contains("testlib.h")));
    }

    #[test]
    fn resolve_spj_with_testlib_has_no_content_warning() {
        let tmp = TempDir::new().unwrap();
        let src = tmp.path().join("chk.cpp");
        std::fs::write(&src, "#include \"testlib.h\"\nint main(){}\n").unwrap();
        let (_, warnings) = resolve_checker(None, Some(src.to_str().unwrap())).unwrap();
        assert!(
            !warnings.iter().any(|w| w.contains("testlib.h")),
            "{warnings:?}"
        );
    }

    #[test]
    fn resolve_spj_normalizes_extension_to_cpp() {
        let tmp = TempDir::new().unwrap();
        let src = tmp.path().join("judge.cxx");
        std::fs::write(&src, "#include \"testlib.h\"\n").unwrap();
        let (choice, warnings) = resolve_checker(None, Some(src.to_str().unwrap())).unwrap();
        match choice {
            CheckerChoice::Spj { file_name, .. } => assert_eq!(file_name, "judge.cpp"),
            _ => panic!("应为 SPJ"),
        }
        assert!(
            !warnings.iter().any(|w| w.contains("testlib.h")),
            "{warnings:?}"
        );
    }

    #[test]
    fn resolve_spj_missing_file_is_error() {
        let err = resolve_checker(None, Some("/definitely/not/here.cpp")).unwrap_err();
        assert!(err.contains("不存在"), "{err}");
    }

    #[test]
    fn resolve_spj_wrong_extension_is_error() {
        let tmp = TempDir::new().unwrap();
        let src = tmp.path().join("checker.txt");
        std::fs::write(&src, "x").unwrap();
        let err = resolve_checker(None, Some(src.to_str().unwrap())).unwrap_err();
        assert!(err.contains("C/C++"), "{err}");
    }
}
