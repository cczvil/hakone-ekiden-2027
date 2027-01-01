#!/usr/bin/env python3
"""
第103回箱根驿传（2027）实时赛况同步脚本（零第三方依赖，仅用 Python 标准库）。

支持三种用法：
1. 自动抓取（以 Sportsnavi / 日テレ等公开速报页为候选源，解析失败时安全保持原文件）：
   python3 scripts/sync_live.py --auto [--url https://...] [--keep-last] [--dry-run]
2. 手动兜底校准（比赛当天随时一行命令修正）：
   python3 scripts/sync_live.py --manual --day outbound --leg 2 --checkpoint 权太坂 \
       --km 35.5 --time-cst 08:42 --top waseda,kokugakuin,aoyama --gaps "+0:15,+0:38" \
       --note "早稻田领跑翻过权太坂" [--dry-run]
3. 快速切换赛事状态：
   python3 scripts/sync_live.py --set-mode pre_race|live|finished
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
TEAMS_PATH = DATA_DIR / "teams.json"
COURSE_PATH = DATA_DIR / "course.json"
LIVE_PATH = DATA_DIR / "live-status.json"
RANKINGS_PATH = DATA_DIR / "rankings.json"

CST = timezone(timedelta(hours=8))
# 旧 sports.yahoo.co.jp/contents/hakone/ 返回 404，ntv.co.jp/hakone/ 为 SPA 空壳；
# 默认置空以防盲抓脏数据，待明早确认 2027 真实结构化速报源后通过 --url 显式传入。
DEFAULT_SOURCE_URLS: list[str] = []

RANKING_NODE_LABELS = [
    "1区·鹤见",
    "2区·户冢",
    "3区·平冢",
    "4区·小田原",
    "5区·芦之湖",
    "6区·小田原",
    "7区·平冢",
    "8区·户冢",
    "9区·鹤见",
    "10区·大手町",
]


def norm_text(value: str) -> str:
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", value or "")).casefold()

# 日本地标关键词 → (day, leg, km, 中文地标名)
CHECKPOINT_KEYWORDS: list[tuple[str, str, int, float, str]] = [
    ("大手町", "outbound", 1, 0.0, "大手町起点"),
    ("新八ツ山橋", "outbound", 1, 8.0, "品川·新八山桥"),
    ("蒲田", "outbound", 1, 15.0, "蒲田"),
    ("六郷橋", "outbound", 1, 18.0, "六乡桥"),
    ("鶴見中継所", "outbound", 1, 21.3, "鹤见中继所"),
    ("横浜駅", "outbound", 2, 29.5, "横滨站前"),
    ("権太坂", "outbound", 2, 35.5, "权太坂"),
    ("戸塚の壁", "outbound", 2, 41.5, "户冢之壁"),
    ("戸塚中継所", "outbound", 2, 44.4, "户冢中继所"),
    ("遊行寺", "outbound", 3, 50.8, "游行寺坂下·藤泽"),
    ("湘南大橋", "outbound", 3, 57.4, "湘南大桥·茅崎"),
    ("茅ヶ崎", "outbound", 3, 57.4, "湘南大桥·茅崎"),
    ("平塚中継所", "outbound", 3, 65.8, "平冢中继所"),
    ("二宮", "outbound", 4, 74.8, "二宫"),
    ("国府津", "outbound", 4, 81.8, "国府津·酒匂川"),
    ("小田原中継所", "outbound", 4, 86.7, "小田原中继所"),
    ("箱根湯本", "outbound", 5, 90.2, "箱根汤本"),
    ("大平台", "outbound", 5, 94.0, "大平台发卡弯"),
    ("小涌園", "outbound", 5, 98.4, "小涌园前"),
    ("最高地点", "outbound", 5, 103.0, "国道1号最高点"),
    ("芦ノ湖", "outbound", 5, 107.5, "芦之湖往路终点"),
]

# 复路关键词镜像覆盖（用于识别到 6-10区 或 復路 时）
INBOUND_CHECKPOINT_MAP: dict[str, tuple[int, float, str]] = {
    "芦ノ湖": (6, 0.0, "芦之湖复路起点"),
    "最高地点": (6, 4.5, "国道1号最高点"),
    "小涌園": (6, 9.1, "小涌园前"),
    "大平台": (6, 13.5, "大平台发卡弯"),
    "箱根湯本": (6, 17.8, "箱根汤本"),
    "小田原中継所": (6, 20.8, "小田原中继所"),
    "国府津": (7, 26.8, "国府津"),
    "二宮": (7, 33.8, "二宫"),
    "平塚中継所": (7, 42.1, "平冢中继所"),
    "茅ヶ崎": (8, 50.5, "茅崎"),
    "遊行寺": (8, 57.5, "游行寺坂"),
    "戸塚中継所": (8, 63.5, "户冢中继所"),
    "権太坂": (9, 71.0, "权太坂（复路）"),
    "横浜駅": (9, 78.5, "横滨站前"),
    "鶴見中継所": (9, 86.6, "鹤见中继所"),
    "六郷橋": (10, 90.0, "六乡桥"),
    "蒲田": (10, 96.5, "蒲田"),
    "日本橋": (10, 108.5, "日本桥"),
    "大手町": (10, 109.6, "大手町终点"),
}


def load_json(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    tmp.replace(path)


def build_alias_index(teams_data: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """按别名长度降序排列（NFKC 标准化），防止「中央」抢匹配「中央学院」。"""
    pairs: list[tuple[str, dict[str, Any]]] = []
    for team in teams_data.get("teams", []):
        candidates = set(team.get("aliases", []))
        candidates.add(team["id"])
        candidates.add(team["name"])
        candidates.add(team["jpName"])
        candidates.add(team["shortName"])
        for alias in candidates:
            n = norm_text(alias)
            if n:
                pairs.append((n, team))
    pairs.sort(key=lambda x: len(x[0]), reverse=True)
    return pairs


def resolve_team(raw_name: str, alias_index: list[tuple[str, dict[str, Any]]]) -> dict[str, Any] | None:
    cleaned = norm_text(raw_name)
    if not cleaned:
        return None
    for alias, team in alias_index:
        if cleaned == alias:
            return team
    for alias, team in alias_index:
        if alias in cleaned:
            return team
    return None


def jst_to_cst(jst_hhmm: str) -> str:
    """将日本时间 HH:MM 转为北京时间 HH:MM（减 1 小时）。"""
    m = re.match(r"^(\d{1,2}):(\d{2})$", jst_hhmm.strip())
    if not m:
        raise ValueError(f"无法识别时间格式: {jst_hhmm}")
    hh = int(m.group(1))
    mm = int(m.group(2))
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        raise ValueError(f"时间超出范围: {jst_hhmm}")
    cst_hour = (hh - 1) % 24
    return f"{cst_hour:02d}:{mm:02d}"


def strip_html(raw_html: str) -> str:
    no_script = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", raw_html, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", no_script)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def extract_standings(
    text: str,
    alias_index: list[tuple[str, dict[str, Any]]],
    allow_fallback: bool = False,
) -> list[dict[str, Any]]:
    """提取最多 21 所不重复高校的实时排名，并尝试捕获附近时间差。"""
    found: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    # 显式 1位..21位 模式提取
    explicit_pattern = re.compile(r"(\d{1,2})\s*[位\.．]\s*([^\s、,，。/／|]{2,12})")
    for m in explicit_pattern.finditer(text):
        rank = int(m.group(1))
        if not (1 <= rank <= 21):
            continue
        team = resolve_team(m.group(2), alias_index)
        if team and team["id"] not in seen_ids:
            seen_ids.add(team["id"])
            tail = text[m.end() : m.end() + 24]
            gap_m = re.search(r"(\+?\d{1,2}:\d{2}|\d+秒差|\d+分\d+秒差)", tail)
            gap = gap_m.group(1) if gap_m else ("领跑" if rank == 1 else "")
            found.append({"rank": rank, "teamId": team["id"], "name": team["name"], "gap": gap})
    if len(found) >= 1:
        found.sort(key=lambda x: x["rank"])
        return found[:21]

    if not allow_fallback:
        return []

    # 退化兜底：仅在显式允许时扫描文本中最早出现的最多 21 所不同学校
    hits: list[tuple[int, dict[str, Any]]] = []
    for alias, team in alias_index:
        if len(alias) < 2:
            continue
        pos = text.find(alias)
        if pos != -1 and team["id"] not in {t["id"] for _, t in hits}:
            hits.append((pos, team))
    hits.sort(key=lambda x: x[0])
    for i, (_, team) in enumerate(hits[:21], start=1):
        found.append({
            "rank": i,
            "teamId": team["id"],
            "name": team["name"],
            "gap": "领跑" if i == 1 else "",
        })
    return found


def extract_top_teams(text: str, alias_index: list[tuple[str, dict[str, Any]]]) -> list[dict[str, Any]]:
    """保持旧接口兼容：返回前 3 名。"""
    return extract_standings(text, alias_index, allow_fallback=True)[:3]


def parse_live_html(
    raw_html: str,
    teams_data: dict[str, Any],
    course_data: dict[str, Any],
    source_url: str = "auto",
) -> dict[str, Any] | None:
    """
    严格解析日文速报 HTML 片段。
    如果页面是赛前占位、预选赛、旧届回顾或不含明确实时赛况（区间 + 显式顺位 + 实时时间），返回 None，避免误覆盖有效数据。
    """
    text = strip_html(raw_html)
    if not text:
        return None

    # 过滤预选赛页与第 102 回旧闻页
    if "予選会" in text and "往路" not in text and "復路" not in text:
        return None
    if "第102回" in text and "第103回" not in text:
        return None

    alias_index = build_alias_index(teams_data)

    # 判断区间与往复路
    leg_match = re.search(r"([1-9]|10)\s*区", text)
    is_inbound = "復路" in text or (leg_match is not None and int(leg_match.group(1)) >= 6)
    day = "inbound" if is_inbound else "outbound"

    leg_num = int(leg_match.group(1)) if leg_match else None

    # 判断地标定点
    checkpoint_name = ""
    km: float | None = None
    if is_inbound:
        for kw, (lnum, lkm, cn_name) in INBOUND_CHECKPOINT_MAP.items():
            if kw in text:
                if leg_num is None:
                    leg_num = lnum
                km = lkm
                checkpoint_name = cn_name
                break
    else:
        for kw, _, lnum, lkm, cn_name in CHECKPOINT_KEYWORDS:
            if kw in text:
                if leg_num is None:
                    leg_num = lnum
                km = lkm
                checkpoint_name = cn_name
                break

    if leg_num is None:
        return None

    # 判断区间内公里数（如 "14.2km"）并换算累计公里数
    leg_obj = next((l for l in course_data["legs"] if l["leg"] == leg_num), None)
    if not leg_obj:
        return None
    day = leg_obj["day"]
    km_match = re.search(r"(\d{1,2}(?:\.\d+)?)\s*(?:km|キロ|㎞)", text, flags=re.I)
    if km is None and km_match:
        local_km = float(km_match.group(1))
        if 0.0 <= local_km <= leg_obj["distanceKm"] + 0.5:
            km = round(leg_obj["startKm"] + min(local_km, leg_obj["distanceKm"]), 1)
            checkpoint_name = checkpoint_name or f"{leg_obj['name']} {local_km:.1f}km 附近"

    if km is None:
        km = leg_obj["startKm"]
        checkpoint_name = checkpoint_name or f"{leg_obj['name']} 路段"

    # 严格提取显式顺位：至少 2 支队伍且包含原始第 1 位
    raw_standings = extract_standings(text, alias_index, allow_fallback=False)
    if len(raw_standings) < 2 or not any(item["rank"] == 1 for item in raw_standings):
        return None
    standings: list[dict[str, Any]] = []
    for i, item in enumerate(raw_standings[:21], start=1):
        standings.append({
            "rank": i,
            "teamId": item["teamId"],
            "name": item["name"],
            "gap": item["gap"] or ("领跑" if i == 1 else ""),
        })
    top_teams = standings[:3]

    # 必须匹配到明确的实时时间戳（或完赛时间戳），不再默默退回起点时间
    is_finish_page = "フィニッシュ" in text and leg_num in (5, 10)
    time_match = re.search(r"(?:午前|午後)?\s*(\d{1,2}:\d{2})\s*(?:時点|現在|通過|速報)", text)
    if not time_match and is_finish_page:
        time_match = re.search(r"\b(0[7-9]|1[0-4]):([0-5]\d)\b", text)
    if not time_match:
        return None

    raw_t = time_match.group(1) if time_match.lastindex == 1 else f"{time_match.group(1)}:{time_match.group(2)}"
    try:
        time_cst = jst_to_cst(raw_t)
    except ValueError:
        return None

    date_str = course_data["dates"][day]["date"]
    mode = "finished" if is_finish_page else "live"
    pace = 3.4 if leg_num == 5 else (2.75 if leg_num == 6 else 2.95)
    lead_name = top_teams[0]["name"]

    return {
        "edition": 103,
        "mode": mode,
        "day": day,
        "leg": leg_num,
        "checkpoint": checkpoint_name,
        "km": round(float(km), 1),
        "paceMinPerKm": pace,
        "timestamp": f"{date_str}T{time_cst}:00+08:00",
        "timeCst": time_cst,
        "source": "auto_scrape",
        "sourceLabel": "自动抓取（日本速报页）",
        "sourceUrl": source_url,
        "topTeams": top_teams,
        "standings": standings,
        "note": f"自动同步：{lead_name} 正领跑 {leg_obj['name']}（{checkpoint_name}），北京时间 {time_cst}。",
    }


def fetch_url(url: str, timeout: int = 12, proxy: str = "") -> str:
    handlers: list[Any] = []
    proxy_url = (
        proxy.strip()
        or os.environ.get("HTTPS_PROXY")
        or os.environ.get("https_proxy")
        or os.environ.get("HTTP_PROXY")
        or os.environ.get("http_proxy")
        or ""
    )
    if proxy_url:
        handlers.append(urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url}))
    opener = urllib.request.build_opener(*handlers)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; HakoneGuideBot/1.0; +https://hakone.zwtravel.lol)",
            "Accept-Language": "ja,zh-CN;q=0.8",
        },
    )
    with opener.open(req, timeout=timeout) as resp:
        raw = resp.read()
        charset = resp.headers.get_content_charset() or "utf-8"
        return raw.decode(charset, errors="replace")


def should_skip_backward_update(current_disk: dict[str, Any] | None, incoming: dict[str, Any]) -> tuple[bool, str]:
    """前向里程与状态保护：防止自动抓取将手动校准里程或已完赛/复路状态回滚。"""
    if not isinstance(current_disk, dict) or not current_disk:
        return False, ""
    cur_day = current_disk.get("day")
    cur_mode = current_disk.get("mode")
    in_day = incoming.get("day")
    in_mode = incoming.get("mode")

    if cur_day == "inbound" and cur_mode in ("live", "finished") and in_day == "outbound":
        return True, "当前已进入复路，忽略往路旧数据"
    if cur_day == in_day and cur_mode == "finished" and in_mode != "finished":
        return True, "当前已完赛，拒绝回退为 live"
    if cur_day == in_day and cur_mode == "live" and in_mode == "live":
        try:
            cur_km = float(current_disk.get("km", 0) or 0)
            in_km = float(incoming.get("km", 0) or 0)
            if in_km < cur_km:
                return True, f"当前本地已校准至 {cur_km} km（高于自动抓取 {in_km} km），跳过回滚"
        except (TypeError, ValueError):
            pass
    return False, ""


def build_manual_payload(args: argparse.Namespace, teams_data: dict[str, Any], course_data: dict[str, Any]) -> dict[str, Any]:
    alias_index = build_alias_index(teams_data)
    leg_obj = next((l for l in course_data["legs"] if l["leg"] == args.leg), None)
    if not leg_obj:
        raise ValueError(f"无效区间号: {args.leg}（应为 1–10）")
    day = args.day or leg_obj["day"]
    max_km = course_data["dates"][day]["totalDistanceKm"]
    km = float(args.km) if args.km is not None else float(leg_obj["startKm"])
    if not (0.0 <= km <= max_km):
        raise ValueError(f"累计公里数超出 {day} 范围 (0–{max_km}): {km}")

    raw_tops = [s.strip() for s in args.top.split(",") if s.strip()]
    raw_gaps = [s.strip() for s in args.gaps.split(",") if s.strip()] if args.gaps else []
    standings: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw_name in raw_tops[:21]:
        team = resolve_team(raw_name, alias_index)
        if not team:
            raise ValueError(f"无法匹配学校名或ID: {raw_name}")
        if team["id"] in seen_ids:
            continue
        seen_ids.add(team["id"])
        idx = len(standings) + 1
        if idx == 1:
            gap = "领跑"
        else:
            gap = raw_gaps[idx - 2] if len(raw_gaps) >= idx - 1 else ""
        standings.append({"rank": idx, "teamId": team["id"], "name": team["name"], "gap": gap})

    if not standings:
        raise ValueError("至少需要提供 1 支领先学校 (--top)")
    top_teams = standings[:3]

    time_cst = args.time_cst or datetime.now(CST).strftime("%H:%M")
    if not re.match(r"^\d{2}:\d{2}$", time_cst):
        raise ValueError(f"--time-cst 请使用 HH:MM 格式（当前：{time_cst}）")
    date_str = course_data["dates"][day]["date"]
    checkpoint = args.checkpoint or f"{leg_obj['name']}路段"
    pace = 3.4 if args.leg == 5 else (2.75 if args.leg == 6 else 2.95)
    note = args.note or f"站长校准：{top_teams[0]['name']} 正经过{checkpoint}附近。"

    return {
        "edition": 103,
        "mode": args.mode,
        "day": day,
        "leg": args.leg,
        "checkpoint": checkpoint,
        "km": round(km, 1),
        "paceMinPerKm": pace,
        "timestamp": f"{date_str}T{time_cst}:00+08:00",
        "timeCst": time_cst,
        "source": "manual_override",
        "sourceLabel": "站长手动校准",
        "topTeams": top_teams,
        "standings": standings,
        "note": note,
    }


def update_rankings_103(
    rankings_data: dict[str, Any],
    teams_data: dict[str, Any],
    relay: int,
    order_str: str,
    headline: str = "",
    comment: str = "",
) -> dict[str, Any]:
    if not (1 <= relay <= 10):
        raise ValueError(f"无效中继所序号: {relay}（应为 1–10，1–5 对应往路，6–10 对应复路）")
    alias_index = build_alias_index(teams_data)
    raw_items = [s.strip() for s in order_str.split(",") if s.strip()]
    if not raw_items:
        raise ValueError("--order 不能为空（至少提供 1 支队伍，逗号分隔）")

    resolved_teams: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw in raw_items:
        team = resolve_team(raw, alias_index)
        if not team:
            raise ValueError(f"无法匹配学校名或ID: {raw}")
        if team["id"] in seen_ids:
            raise ValueError(f"排名名单存在重复学校: {team['name']}")
        seen_ids.add(team["id"])
        resolved_teams.append(team)

    ed103 = rankings_data.setdefault("edition103", {})
    nodes = ed103.setdefault("nodes", [])
    target_node_count = 10 if relay >= 6 else 5
    if len(nodes) < target_node_count:
        for i in range(len(nodes), target_node_count):
            nodes.append({"leg": i + 1, "label": RANKING_NODE_LABELS[i], "headline": "待开赛", "comment": ""})
    if len(nodes) >= 10:
        ed103["label"] = "第103回（2027）往复路实时排名推移"

    idx = relay - 1
    nodes[idx]["headline"] = headline.strip() or f"{resolved_teams[0]['shortName']} 暂居第 1"
    if comment.strip():
        nodes[idx]["comment"] = comment.strip()
    elif not nodes[idx].get("comment"):
        top_names = "、".join(t["shortName"] for t in resolved_teams[:3])
        nodes[idx]["comment"] = f"本中继所前段顺序：{top_names}。"

    ed103["status"] = "live"
    ed103["subtitle"] = f"已更新至 {nodes[idx]['label']} · 更新时间 {datetime.now(CST).strftime('%H:%M')} CST"

    series_list: list[dict[str, Any]] = ed103.setdefault("series", [])
    series_map = {s["teamId"]: s for s in series_list}
    rank_by_id = {team["id"]: rank for rank, team in enumerate(resolved_teams, start=1)}

    for team in resolved_teams:
        tid = team["id"]
        if tid not in series_map:
            color = (team.get("tasuki") or {}).get("primary") or "#475569"
            entry = {
                "teamId": tid,
                "name": team["name"],
                "shortName": team["shortName"],
                "color": color,
                "ranks": [],
            }
            series_list.append(entry)
            series_map[tid] = entry

    for s in series_list:
        ranks: list[int] = list(s.get("ranks") or [])
        tid = s["teamId"]
        target_rank = rank_by_id.get(tid)
        if target_rank is None:
            continue
        while len(ranks) < idx:
            ranks.append(ranks[-1] if ranks else target_rank)
        if len(ranks) == idx:
            ranks.append(target_rank)
        else:
            ranks[idx] = target_rank
        s["ranks"] = ranks

    # 按当前最新中继所名次排序，图例更清爽
    series_list.sort(key=lambda s: s["ranks"][-1] if s.get("ranks") else 99)
    return rankings_data


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="第103回箱根驿传实时状态同步脚本")
    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument("--auto", action="store_true", help="自动抓取日本公开速报页")
    mode_group.add_argument("--manual", action="store_true", help="手动兜底校准写入")
    mode_group.add_argument("--set-mode", choices=["pre_race", "live", "finished"], help="仅切换当前状态字段")
    mode_group.add_argument("--update-rankings", action="store_true", help="更新第103回往路中继所实时走势")

    parser.add_argument("--url", action="append", help="指定抓取 URL（可多次传入覆盖默认源）")
    parser.add_argument("--proxy", type=str, default="", help="HTTP/HTTPS 代理地址（如 http://127.0.0.1:30809）")
    parser.add_argument("--force", action="store_true", help="忽略自动抓取的前向里程保护")
    parser.add_argument("--keep-last", action="store_true", help="抓取失败或暂无有效赛况时保持旧文件并返回 0")
    parser.add_argument("--dry-run", action="store_true", help="只打印生成的 JSON，不写入磁盘")
    parser.add_argument("--output", type=Path, default=LIVE_PATH, help="输出 JSON 路径")
    parser.add_argument("--rankings-output", type=Path, default=RANKINGS_PATH, help="走势 JSON 路径")

    # 第103回走势更新参数
    parser.add_argument("--relay", type=int, default=1, help="中继所序号 (1-10，1-5往路 / 6-10复路)")
    parser.add_argument("--order", type=str, default="", help="前8校名或ID，逗号分隔")
    parser.add_argument("--headline", type=str, default="", help="本中继所一句标题")
    parser.add_argument("--comment", type=str, default="", help="本中继所简要战评")

    # 手动校准参数
    parser.add_argument("--mode", choices=["pre_race", "live", "finished"], default="live")
    parser.add_argument("--day", choices=["outbound", "inbound"], default=None)
    parser.add_argument("--leg", type=int, default=1)
    parser.add_argument("--checkpoint", type=str, default="")
    parser.add_argument("--km", type=float, default=None)
    parser.add_argument("--time-cst", type=str, default="")
    parser.add_argument("--top", type=str, default="waseda,kokugakuin,aoyama")
    parser.add_argument("--gaps", type=str, default="+0:18,+0:42")
    parser.add_argument("--note", type=str, default="")

    args = parser.parse_args(argv)
    teams_data = load_json(TEAMS_PATH)
    course_data = load_json(COURSE_PATH)

    if args.update_rankings:
        try:
            rankings_data = load_json(args.rankings_output)
            updated = update_rankings_103(
                rankings_data,
                teams_data,
                relay=args.relay,
                order_str=args.order,
                headline=args.headline,
                comment=args.comment,
            )
        except ValueError as exc:
            print(f"参数错误: {exc}", file=sys.stderr)
            return 2
        if args.dry_run:
            print(json.dumps(updated["edition103"], ensure_ascii=False, indent=2))
            return 0
        save_json_atomic(args.rankings_output, updated)
        print(f"已更新第103回第{args.relay}中继所实时走势 -> {args.rankings_output}")
        return 0

    if args.set_mode:
        current = load_json(args.output)
        current["mode"] = args.set_mode
        current["timestamp"] = datetime.now(CST).isoformat(timespec="seconds")
        if args.dry_run:
            print(json.dumps(current, ensure_ascii=False, indent=2))
            return 0
        save_json_atomic(args.output, current)
        print(f"已更新状态 mode={args.set_mode} -> {args.output}")
        return 0

    if args.manual:
        try:
            payload = build_manual_payload(args, teams_data, course_data)
        except ValueError as exc:
            print(f"参数错误: {exc}", file=sys.stderr)
            return 2
        if args.dry_run:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
            return 0
        save_json_atomic(args.output, payload)
        print(f"手动校准已写入: {args.output}")
        return 0

    # 自动抓取分支
    urls = args.url if args.url else DEFAULT_SOURCE_URLS
    if not urls:
        print("未配置已核实的 2027 自动抓取源，请通过 --url 传入实测速报地址。", file=sys.stderr)
        return 0 if args.keep_last else 1
    errors: list[str] = []
    for url in urls:
        try:
            raw_html = fetch_url(url, proxy=args.proxy)
            parsed = parse_live_html(raw_html, teams_data, course_data, source_url=url)
            if parsed:
                if args.dry_run:
                    print(json.dumps(parsed, ensure_ascii=False, indent=2))
                    return 0
                if not args.force and args.output.exists():
                    try:
                        current_disk = load_json(args.output)
                    except (OSError, json.JSONDecodeError):
                        current_disk = None
                    skip, reason = should_skip_backward_update(current_disk, parsed)
                    if skip:
                        print(f"{reason}（来源：{url}）")
                        return 0
                save_json_atomic(args.output, parsed)
                print(f"自动抓取成功 ({url}) -> {args.output}")
                return 0
            errors.append(f"{url}: 未检测到有效实时赛况（可能尚未开赛或页面结构变更）")
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            errors.append(f"{url}: 网络读取失败 ({exc})")

    print("自动抓取未更新原文件：", file=sys.stderr)
    for err in errors:
        print(f"  - {err}", file=sys.stderr)
    return 0 if args.keep_last else 1


if __name__ == "__main__":
    raise SystemExit(main())
