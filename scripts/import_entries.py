#!/usr/bin/env python3
"""
第103回箱根驿传（2027）区间出战名单批量导入脚本（纯 Python 标准库）。

用法示例：
1. 生成空白 CSV 模板（方便 12 月 29 日公布名单后直接填）：
   python3 scripts/import_entries.py --template scripts/entries_template.csv

2. 从填好的 CSV 导入并写入 data/entries.json（支持学校中文/日文/简称/ID 自动匹配）：
   python3 scripts/import_entries.py --csv scripts/entries_2027.csv [--status published|changed] [--dry-run]

3. 从 JSON 合并导入（适合 1/2、1/3 早晨仅补充当日变更）：
   python3 scripts/import_entries.py --json changes.json --merge [--status changed] [--dry-run]
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import sync_live  # noqa: E402

ROOT = SCRIPT_DIR.parent
DATA_DIR = ROOT / "data"
ENTRIES_PATH = DATA_DIR / "entries.json"
ATHLETES_PATH = DATA_DIR / "athletes.json"
CST = timezone(timedelta(hours=8))

CSV_HEADERS = ["team", "leg", "runner", "grade", "pb", "is_change", "note"]


def build_athlete_name_index(athletes_path: Path = ATHLETES_PATH) -> dict[str, dict[str, str]]:
    """构建各校选手名索引（中文名 / 日文原名 / 空格分隔日文名 -> 规范中文名）。"""
    index: dict[str, dict[str, str]] = {}
    if not athletes_path.exists():
        return index
    try:
        data = sync_live.load_json(athletes_path)
    except (OSError, json.JSONDecodeError):
        return index
    for tid, athletes in (data.get("teams") or {}).items():
        if not isinstance(athletes, list):
            continue
        team_map: dict[str, str] = {}
        for ath in athletes:
            if not isinstance(ath, dict):
                continue
            canonical = str(ath.get("name") or "").strip()
            if not canonical:
                continue
            for key in ("name", "jpName", "jpNameSpaced"):
                raw_val = ath.get(key)
                if raw_val:
                    norm_key = sync_live.norm_text(str(raw_val))
                    if norm_key:
                        team_map[norm_key] = canonical
        index[tid] = team_map
    return index


def canonicalize_runner_name(
    team_id: str,
    raw_runner: str,
    athlete_index: dict[str, dict[str, str]],
) -> str:
    cleaned = raw_runner.strip()
    if not cleaned:
        return cleaned
    return athlete_index.get(team_id, {}).get(sync_live.norm_text(cleaned), cleaned)


def parse_bool(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    s = str(val or "").strip().lower()
    return s in {"1", "true", "yes", "y", "変更", "变更", "是"}


def empty_entries(teams_data: dict[str, Any]) -> dict[str, Any]:
    return {
        "edition": 103,
        "status": "pending_dec29",
        "statusLabel": "待 2026 年 12 月 29 日公布初步区间名单后导入",
        "updatedAt": datetime.now(CST).isoformat(timespec="seconds"),
        "changeNote": "比赛当天早晨（1/2、1/3 北京时间约 05:50）公布「当日变更」，导入脚本将自动用朱红「变更」徽章标出。",
        "teams": {
            t["id"]: {str(i): None for i in range(1, 11)}
            for t in teams_data.get("teams", [])
        },
        "reserves": {
            t["id"]: []
            for t in teams_data.get("teams", [])
        },
    }


def write_template(out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(CSV_HEADERS)
        writer.writerow(["# 示例（删除井号行后填入真实名单）", "1", "选手姓名", "4年", "27:55.00", "0", "可选备注"])
        writer.writerow(["# 青山学院大学", "5", "选手姓名", "3年", "", "1", "当日变更示例"])


def import_from_csv(
    csv_path: Path,
    base_data: dict[str, Any],
    teams_data: dict[str, Any],
) -> tuple[dict[str, Any], int]:
    alias_index = sync_live.build_alias_index(teams_data)
    athlete_index = build_athlete_name_index()
    count = 0
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames or not {"team", "leg", "runner"}.issubset(set(reader.fieldnames)):
            raise ValueError("CSV 必须包含 team, leg, runner 列头")

        for row_num, row in enumerate(reader, start=2):
            raw_team = (row.get("team") or "").strip()
            if not raw_team or raw_team.startswith("#"):
                continue
            team = sync_live.resolve_team(raw_team, alias_index)
            if not team:
                raise ValueError(f"第 {row_num} 行无法识别学校名: {raw_team}")

            raw_leg = (row.get("leg") or "").strip()
            runner = canonicalize_runner_name(team["id"], (row.get("runner") or "").strip(), athlete_index)
            if not runner:
                raise ValueError(f"第 {row_num} 行选手姓名为空")

            is_reserve = raw_leg.lower() in {"reserve", "r", "0", "替补", "补欠"}
            if is_reserve:
                base_data.setdefault("reserves", {})
                res_list = base_data["reserves"].setdefault(team["id"], [])
                res_entry = {
                    "runner": runner,
                    "grade": (row.get("grade") or "").strip(),
                    "pb": (row.get("pb") or "").strip(),
                    "note": (row.get("note") or "").strip(),
                }
                existing_idx = next((i for i, x in enumerate(res_list) if x.get("runner") == runner), None)
                if existing_idx is not None:
                    res_list[existing_idx] = res_entry
                else:
                    res_list.append(res_entry)
                count += 1
                continue

            if not raw_leg.isdigit() or not (1 <= int(raw_leg) <= 10):
                raise ValueError(f"第 {row_num} 行区间号非法（应为 1–10 或 reserve）: {raw_leg}")
            leg_key = str(int(raw_leg))

            entry = {
                "runner": runner,
                "grade": (row.get("grade") or "").strip(),
                "pb": (row.get("pb") or "").strip(),
                "isChange": parse_bool(row.get("is_change")),
                "note": (row.get("note") or "").strip(),
            }
            base_data["teams"].setdefault(team["id"], {str(i): None for i in range(1, 11)})
            base_data["teams"][team["id"]][leg_key] = entry
            count += 1
    return base_data, count


def import_from_json(
    json_path: Path,
    base_data: dict[str, Any],
    teams_data: dict[str, Any],
) -> tuple[dict[str, Any], int]:
    alias_index = sync_live.build_alias_index(teams_data)
    athlete_index = build_athlete_name_index()
    incoming = sync_live.load_json(json_path)
    has_teams_wrapper = isinstance(incoming, dict) and isinstance(incoming.get("teams"), dict)
    src_teams = incoming["teams"] if has_teams_wrapper else incoming
    count = 0
    for raw_team, legs_map in src_teams.items():
        if not has_teams_wrapper and str(raw_team) == "reserves":
            continue
        if not isinstance(legs_map, dict):
            continue
        team = sync_live.resolve_team(str(raw_team), alias_index)
        if not team:
            raise ValueError(f"JSON 中无法识别学校名: {raw_team}")
        base_data["teams"].setdefault(team["id"], {str(i): None for i in range(1, 11)})
        for leg_key, val in legs_map.items():
            if not str(leg_key).isdigit() or not (1 <= int(leg_key) <= 10):
                raise ValueError(f"JSON 中 {raw_team} 的区间号非法: {leg_key}")
            if val is None:
                continue
            if isinstance(val, str):
                entry = {
                    "runner": canonicalize_runner_name(team["id"], val.strip(), athlete_index),
                    "grade": "",
                    "pb": "",
                    "isChange": False,
                    "note": "",
                }
            elif isinstance(val, dict) and val.get("runner"):
                entry = {
                    "runner": canonicalize_runner_name(team["id"], str(val["runner"]).strip(), athlete_index),
                    "grade": str(val.get("grade") or "").strip(),
                    "pb": str(val.get("pb") or "").strip(),
                    "isChange": parse_bool(val.get("isChange") or val.get("is_change")),
                    "note": str(val.get("note") or "").strip(),
                }
            else:
                raise ValueError(f"JSON 中 {raw_team} {leg_key}区条目格式错误: {val}")
            leg_str = str(int(leg_key))
            old_entry = base_data["teams"][team["id"]].get(leg_str)
            if isinstance(old_entry, dict) and old_entry.get("runner") and entry["runner"] != old_entry["runner"]:
                res_list = base_data.get("reserves", {}).get(team["id"], [])
                res_idx = next((i for i, x in enumerate(res_list) if x.get("runner") == entry["runner"]), None)
                if res_idx is not None:
                    res_match = res_list[res_idx]
                    if not entry["grade"] and res_match.get("grade"):
                        entry["grade"] = str(res_match["grade"]).strip()
                    if not entry["pb"] and res_match.get("pb"):
                        entry["pb"] = str(res_match["pb"]).strip()
                    res_list[res_idx] = {
                        "runner": old_entry["runner"],
                        "grade": str(old_entry.get("grade") or "").strip(),
                        "pb": str(old_entry.get("pb") or "").strip(),
                        "note": "原正选（当日变更替下）",
                    }
            base_data["teams"][team["id"]][leg_str] = entry
            count += 1

    incoming_reserves = incoming.get("reserves") if isinstance(incoming, dict) else None
    if isinstance(incoming_reserves, dict):
        base_data.setdefault("reserves", {})
        for raw_team, items in incoming_reserves.items():
            if not isinstance(items, list):
                continue
            team = sync_live.resolve_team(str(raw_team), alias_index)
            if not team:
                raise ValueError(f"JSON reserves 中无法识别学校名: {raw_team}")
            res_list = base_data["reserves"].setdefault(team["id"], [])
            for val in items:
                if isinstance(val, str) and val.strip():
                    res_entry = {"runner": val.strip(), "grade": "", "pb": "", "note": ""}
                elif isinstance(val, dict) and val.get("runner"):
                    res_entry = {
                        "runner": str(val["runner"]).strip(),
                        "grade": str(val.get("grade") or "").strip(),
                        "pb": str(val.get("pb") or "").strip(),
                        "note": str(val.get("note") or "").strip(),
                    }
                else:
                    raise ValueError(f"JSON reserves 中 {raw_team} 条目格式错误: {val}")
                existing_idx = next((i for i, x in enumerate(res_list) if x.get("runner") == res_entry["runner"]), None)
                if existing_idx is not None:
                    res_list[existing_idx] = res_entry
                else:
                    res_list.append(res_entry)
                count += 1
    return base_data, count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="第103回箱根驿传区间出战名单导入工具")
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--template", type=Path, help="输出空白 CSV 模板路径")
    src.add_argument("--csv", type=Path, help="从 CSV 文件导入")
    src.add_argument("--json", type=Path, help="从 JSON 文件导入")

    parser.add_argument("--merge", action="store_true", help="在现有 entries.json 基础上合并更新")
    parser.add_argument("--status", choices=["pending_dec29", "published", "changed"], default="published")
    parser.add_argument("--output", type=Path, default=ENTRIES_PATH, help="输出 JSON 路径")
    parser.add_argument("--dry-run", action="store_true", help="仅打印结果，不写入磁盘")
    args = parser.parse_args(argv)

    if args.template:
        write_template(args.template)
        print(f"已生成 CSV 模板: {args.template}")
        return 0

    teams_data = sync_live.load_json(sync_live.TEAMS_PATH)
    if args.merge and args.output.exists():
        base_data = sync_live.load_json(args.output)
    else:
        base_data = empty_entries(teams_data)

    try:
        if args.csv:
            updated, count = import_from_csv(args.csv, base_data, teams_data)
        else:
            updated, count = import_from_json(args.json, base_data, teams_data)
    except ValueError as exc:
        print(f"导入校验失败: {exc}", file=sys.stderr)
        return 2

    updated["status"] = args.status
    updated["statusLabel"] = (
        "已含当日变更（1月2–3日早晨更新）"
        if args.status == "changed"
        else ("已公布第103回初步区间名单" if args.status == "published" else "待 2026 年 12 月 29 日公布")
    )
    updated["updatedAt"] = datetime.now(CST).isoformat(timespec="seconds")

    if args.dry_run:
        print(f"[DRY-RUN] 校验通过，共处理 {count} 条区间条目")
        print(json.dumps(updated, ensure_ascii=False, indent=2)[:1200])
        return 0

    sync_live.save_json_atomic(args.output, updated)
    print(f"已导入 {count} 条区间条目 -> {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
