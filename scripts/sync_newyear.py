#!/usr/bin/env python3
"""
第71回新年驿传（2027 全日本实业团对抗驿传）实时赛况手动校准脚本。
零第三方依赖，仅使用 Python 标准库。

用法示例：
1. 手动校准赛况（写入 data/newyear-live.json）：
   python3 scripts/sync_newyear.py --manual --leg 2 --checkpoint 高崎市役所 \
       --km 21.5 --time-cst 09:16 --top toyota,honda,gmo --gaps "+0:12,+0:28" \
       --note "丰田与 Honda 在 2 区中段交替领跑" [--dry-run]
2. 快速切换赛事状态：
   python3 scripts/sync_newyear.py --set-mode pre_race|live|finished [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
COURSE_PATH = DATA_DIR / "newyear-course.json"
LIVE_PATH = DATA_DIR / "newyear-live.json"
CST = timezone(timedelta(hours=8))

MODE_LABELS = {
    "pre_race": "赛前待机",
    "live": "手动校准",
    "finished": "新年驿传已完赛",
}


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    tmp.replace(path)


def build_alias_index(course_data: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """按别名长度降序排列，避免短名误匹配长名。"""
    pairs: list[tuple[str, dict[str, Any]]] = []
    for team in course_data.get("featuredTeams", []):
        candidates: set[str] = set(team.get("aliases", []) or [])
        for key in ("id", "name", "jpName", "shortName"):
            val = team.get(key)
            if isinstance(val, str) and val.strip():
                candidates.add(val.strip())
        for alias in candidates:
            pairs.append((alias, team))
    pairs.sort(key=lambda x: len(x[0]), reverse=True)
    return pairs


def resolve_team(raw_name: str, alias_index: list[tuple[str, dict[str, Any]]]) -> dict[str, Any] | None:
    cleaned = raw_name.strip()
    if not cleaned:
        return None
    low = cleaned.casefold()
    # 先精确匹配（区分大小写不敏感，便于输入 honda / GMO）
    for alias, team in alias_index:
        if low == alias.casefold():
            return team
    # 再包含匹配（仅针对长度 >= 2 的别名）
    for alias, team in alias_index:
        if len(alias) >= 2 and alias.casefold() in low:
            return team
    return None


def validate_time_cst(raw_time: str) -> str:
    cleaned = raw_time.strip()
    m = re.match(r"^(\d{2}):(\d{2})$", cleaned)
    if not m:
        raise ValueError(f"--time-cst 请使用 HH:MM 格式（当前：{raw_time}）")
    hh, mm = int(m.group(1)), int(m.group(2))
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        raise ValueError(f"--time-cst 时间超出范围 00:00–23:59（当前：{raw_time}）")
    return cleaned


def build_default_payload(course_data: dict[str, Any], mode: str = "pre_race") -> dict[str, Any]:
    legs = course_data.get("legs") or []
    first_leg = legs[0] if legs else {"leg": 1, "from": "群马县厅", "startTimeCst": "08:15"}
    teams = course_data.get("featuredTeams") or []
    top_teams = []
    for idx, team in enumerate(teams[:3], start=1):
        top_teams.append({
            "rank": idx,
            "teamId": team["id"],
            "name": team["name"],
            "gap": "待起跑" if (idx == 1 and mode == "pre_race") else ("领跑" if idx == 1 else ""),
        })
    date_str = course_data.get("date", "2027-01-01")
    start_cst = course_data.get("startTimeCst", first_leg.get("startTimeCst", "08:15"))
    return {
        "edition": int(course_data.get("edition", 71)),
        "mode": mode,
        "leg": int(first_leg.get("leg", 1)),
        "checkpoint": first_leg.get("from", "群马县厅起点"),
        "km": 0.0,
        "paceMinPerKm": 2.9,
        "timestamp": f"{date_str}T{start_cst}:00+08:00",
        "timeCst": start_cst,
        "source": mode if mode == "pre_race" else "manual_override",
        "sourceLabel": MODE_LABELS.get(mode, "站长手动校准"),
        "topTeams": top_teams,
        "note": f"{date_str} 北京时间 {start_cst}（日本时间 09:15）鸣枪起跑，比赛日同步更新领先集团位置与区间战况。",
    }


def build_manual_payload(args: argparse.Namespace, course_data: dict[str, Any]) -> dict[str, Any]:
    legs = course_data.get("legs") or []
    if not legs:
        raise ValueError("course JSON 缺少 legs 配置")
    valid_legs = sorted(int(l["leg"]) for l in legs)
    leg_obj = next((l for l in legs if int(l["leg"]) == args.leg), None)
    if not leg_obj:
        raise ValueError(f"无效区间号: {args.leg}（应为 {valid_legs[0]}–{valid_legs[-1]}）")

    total_km = float(course_data.get("totalDistanceKm", 100.0))
    km = float(args.km) if args.km is not None else float(leg_obj["startKm"])
    if not (0.0 <= km <= total_km):
        raise ValueError(f"累计公里数超出总里程范围 (0–{total_km}): {km}")

    featured = course_data.get("featuredTeams") or []
    alias_index = build_alias_index(course_data)

    if args.top and args.top.strip():
        raw_tops = [s.strip() for s in args.top.split(",") if s.strip()]
    else:
        raw_tops = [t["id"] for t in featured[:3]]

    raw_gaps = [s.strip() for s in args.gaps.split(",") if s.strip()] if args.gaps else []
    top_teams: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw_name in raw_tops[:3]:
        team = resolve_team(raw_name, alias_index)
        if not team:
            choices = ", ".join(t["id"] for t in featured)
            raise ValueError(f"无法匹配企业队名/日文名/简称或ID: {raw_name}（可选 ID: {choices}）")
        if team["id"] in seen_ids:
            raise ValueError(f"领先企业队存在重复: {team['name']}")
        seen_ids.add(team["id"])
        rank = len(top_teams) + 1
        if rank == 1:
            gap = "待起跑" if args.mode == "pre_race" else "领跑"
        else:
            gap = raw_gaps[rank - 2] if len(raw_gaps) >= rank - 1 else ""
        top_teams.append({
            "rank": rank,
            "teamId": team["id"],
            "name": team["name"],
            "gap": gap,
        })

    if not top_teams:
        raise ValueError("至少需要提供 1 支领先企业队 (--top)")

    time_cst = validate_time_cst(args.time_cst) if args.time_cst else datetime.now(CST).strftime("%H:%M")
    date_str = course_data.get("date", "2027-01-01")
    checkpoint = (args.checkpoint or "").strip() or f"{leg_obj['name']}路段"
    pace = float(args.pace) if args.pace is not None else 2.9
    if not (1.5 <= pace <= 6.0):
        raise ValueError(f"--pace 需在 1.5–6.0 分钟/公里之间（当前：{pace}）")

    default_note = f"{top_teams[0]['name']} 正经过{checkpoint}附近。"
    note = (args.note or "").strip() or default_note

    return {
        "edition": int(course_data.get("edition", 71)),
        "mode": args.mode,
        "leg": int(args.leg),
        "checkpoint": checkpoint,
        "km": round(km, 1),
        "paceMinPerKm": round(pace, 2),
        "timestamp": f"{date_str}T{time_cst}:00+08:00",
        "timeCst": time_cst,
        "source": "manual_override",
        "sourceLabel": MODE_LABELS.get(args.mode, "站长手动校准"),
        "topTeams": top_teams,
        "note": note,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="第71回新年驿传（2027）实时状态手动校准脚本")
    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument("--manual", action="store_true", help="手动校准写入实时赛况")
    mode_group.add_argument("--set-mode", choices=["pre_race", "live", "finished"], help="仅切换赛事模式")

    parser.add_argument("--course", type=Path, default=COURSE_PATH, help="赛道配置 JSON 路径")
    parser.add_argument("--output", type=Path, default=LIVE_PATH, help="输出实时状态 JSON 路径")
    parser.add_argument("--dry-run", action="store_true", help="仅打印 JSON，不写入磁盘")

    # 手动校准参数
    parser.add_argument("--mode", choices=["pre_race", "live", "finished"], default="live", help="赛事模式")
    parser.add_argument("--leg", type=int, default=1, help="区间号 (1-7)")
    parser.add_argument("--checkpoint", type=str, default="", help="当前地标名称")
    parser.add_argument("--km", type=float, default=None, help="累计公里数 (0-100)")
    parser.add_argument("--time-cst", type=str, default="", help="北京时间 HH:MM")
    parser.add_argument("--top", type=str, default="", help="前3企业队名/ID，逗号分隔（留空取前3支）")
    parser.add_argument("--gaps", type=str, default="", help="第2、3名差距，逗号分隔")
    parser.add_argument("--pace", type=float, default=2.9, help="估算配速（分/公里，默认 2.9）")
    parser.add_argument("--note", type=str, default="", help="一句话战况备注")

    args = parser.parse_args(argv)
    try:
        course_data = load_json(args.course)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"读取赛道配置失败 ({args.course}): {exc}", file=sys.stderr)
        return 1

    if args.set_mode:
        if args.output.exists():
            try:
                current = load_json(args.output)
            except (OSError, json.JSONDecodeError) as exc:
                print(f"读取现有状态文件失败 ({args.output}): {exc}", file=sys.stderr)
                return 1
        else:
            current = build_default_payload(course_data, mode=args.set_mode)
        current["mode"] = args.set_mode
        current["timestamp"] = datetime.now(CST).isoformat(timespec="seconds")
        current["sourceLabel"] = MODE_LABELS.get(args.set_mode, current.get("sourceLabel", "站长手动校准"))
        if args.dry_run:
            print(json.dumps(current, ensure_ascii=False, indent=2))
            return 0
        save_json_atomic(args.output, current)
        print(f"已更新新年驿传状态 mode={args.set_mode} -> {args.output}")
        return 0

    try:
        payload = build_manual_payload(args, course_data)
    except ValueError as exc:
        print(f"参数错误: {exc}", file=sys.stderr)
        return 2

    if args.dry_run:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0
    save_json_atomic(args.output, payload)
    print(f"新年驿传手动校准已写入: {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
