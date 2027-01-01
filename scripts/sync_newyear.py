#!/usr/bin/env python3
"""
第71回新年驿传（2027 全日本实业团对抗驿传）实时赛况校准与 JAIC 官方自动同步脚本。
零第三方依赖，仅使用 Python 标准库。

用法示例：
1. 自动抓取日本官方 JAIC 速报并更新 data/newyear-live.json：
   python3 scripts/sync_newyear.py --auto-jaic --proxy http://127.0.0.1:30809 [--dry-run]
2. 元旦当天每 3 分钟自动抓取 JAIC 并在排名/中继所变化时自动提交推送上线：
   python3 scripts/sync_newyear.py --auto-jaic --watch --interval 180 --auto-push --proxy http://127.0.0.1:30809
3. 手动校准赛况（写入 data/newyear-live.json）：
   python3 scripts/sync_newyear.py --manual --leg 2 --checkpoint 高崎市役所 \
       --km 21.5 --time-cst 09:16 --top toyota,honda,gmo --gaps "+0:12,+0:28" \
       --note "丰田与 Honda 在 2 区中段交替领跑" [--dry-run]
4. 快速切换赛事状态：
   python3 scripts/sync_newyear.py --set-mode pre_race|live|finished [--dry-run]
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
COURSE_PATH = DATA_DIR / "newyear-course.json"
LIVE_PATH = DATA_DIR / "newyear-live.json"
CST = timezone(timedelta(hours=8))
DEFAULT_JAIC_BASE = "https://gold.jaic.org/jaic/res2027/nyeki/pcsp/"

MODE_LABELS = {
    "pre_race": "赛前待机",
    "live": "手动校准",
    "finished": "新年驿传已完赛",
}

EXTRA_TEAM_ALIASES: dict[str, list[str]] = {
    "gmo": ["GMOインターネット", "GMOｲﾝﾀｰﾈｯﾄ", "GMOインターネットグループ"],
    "logisteed": ["ロジスティード", "ロジス"],
    "toyota": ["トヨタ自動車"],
    "jr_east": ["JR東日本", "ＪＲ東日本"],
    "honda": ["Honda", "Ｈｏｎｄａ", "ホンダ"],
    "asahi": ["旭化成"],
    "fujitsu": ["富士通"],
    "subaru": ["SUBARU", "ＳＵＢＡＲＵ", "スバル"],
    "sumitomo": ["住友電工", "住友电工"],
    "sg_holdings": ["SGホールディングス", "SGﾎｰﾙﾃﾞｨﾝｸﾞｽ", "SGH"],
}

NON_FEATURED_CN_NAMES: dict[str, str] = {
    "サンベルクス": "Sanbelx",
    "中国電力": "中国电力",
    "黒崎播磨": "黑崎播磨",
    "三菱重工": "三菱重工",
    "ヤクルト": "养乐多",
    "コニカミノルタ": "柯尼卡美能达",
    "安川電機": "安川电机",
    "トヨタ紡織": "丰田纺织",
    "トヨタ自動車九州": "丰田九州",
    "九電工": "九电工",
    "クラフティア": "Kraftia",
    "花王": "花王",
    "マツダ": "马自达",
    "中電工": "中电工",
    "愛三工業": "爱三工业",
    "日立物流": "Logisteed",
    "NTN": "NTN",
    "愛知製鋼": "爱知制钢",
    "大塚製薬": "大冢制药",
    "大阪ガス": "大阪燃气",
    "NTT西日本": "NTT西日本",
    "西鉄": "西铁",
    "トーエネック": "Toenec",
    "中央発條": "中央发条",
    "プレス工業": "Press工业",
    "富士山の銘水": "富士山铭水",
    "M&Aベストパートナーズ": "M&A BP",
    "YKK": "YKK",
    "セキノ興産": "关野兴产",
    "JFEスチール": "JFE钢铁",
    "戸上電機製作所": "户上电机",
    "ひらまつ病院": "平松医院",
    "小森コーポレーション": "小森",
    "NDソフト": "ND软件",
    "自衛隊体育学校": "自卫队体校",
    "コモディイイダ": "Comodi-iida",
    "NTTExCパートナーG": "NTT ExC",
}


def norm_text(value: str) -> str:
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", value or "")).casefold()


NON_FEATURED_NORM_SET: set[str] = {norm_text(k) for k in NON_FEATURED_CN_NAMES}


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
    """按别名长度降序排列（NFKC 标准化），避免短名误匹配长名。"""
    pairs: list[tuple[str, dict[str, Any]]] = []
    for team in course_data.get("featuredTeams", []):
        candidates: set[str] = set(team.get("aliases", []) or [])
        candidates.update(EXTRA_TEAM_ALIASES.get(team.get("id", ""), []))
        for key in ("id", "name", "jpName", "shortName"):
            val = team.get(key)
            if isinstance(val, str) and val.strip():
                candidates.add(val.strip())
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
    if cleaned in NON_FEATURED_NORM_SET:
        return None
    for alias, team in alias_index:
        if len(alias) >= 2 and alias in cleaned:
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


def parse_elapsed_seconds(time_str: str) -> int | None:
    """解析 JAIC 记录时间（如 34:23、1:35:39、4:44:00|NGR）。"""
    m = re.search(r"(?:(\d+):)?(\d{1,2}):(\d{2})", str(time_str or ""))
    if not m:
        return None
    hh = int(m.group(1) or 0)
    mm = int(m.group(2))
    ss = int(m.group(3))
    return hh * 3600 + mm * 60 + ss


def format_gap_seconds(diff_sec: int) -> str:
    if diff_sec <= 0:
        return "+0:00"
    mins, secs = divmod(diff_sec, 60)
    return f"+{mins}:{secs:02d}"


def cst_from_start_and_elapsed(start_cst: str, elapsed_sec: int) -> str:
    m = re.match(r"^(\d{1,2}):(\d{2})$", start_cst.strip())
    base_sec = (int(m.group(1)) * 3600 + int(m.group(2)) * 60) if m else (8 * 3600 + 15 * 60)
    total = (base_sec + elapsed_sec) % 86400
    hh = total // 3600
    mm = (total % 3600) // 60
    return f"{hh:02d}:{mm:02d}"


def decode_jaic_bytes(raw: bytes) -> str:
    for enc in ("cp932", "shift_jis", "utf-8"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("cp932", errors="replace")


def fetch_url_text(url: str, proxy: str = "", timeout: float = 12.0, retries: int = 2) -> str:
    handlers: list[Any] = []
    proxy_url = proxy.strip() or os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy") or os.environ.get("HTTP_PROXY") or os.environ.get("http_proxy") or ""
    if proxy_url:
        handlers.append(urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url}))
    opener = urllib.request.build_opener(*handlers)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; HakoneEkiden2027Guide/1.0)",
            "Accept": "text/html,application/xhtml+xml",
        },
    )
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            with opener.open(req, timeout=timeout) as resp:
                return decode_jaic_bytes(resp.read())
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(1.2)
    raise RuntimeError(f"抓取 {url} 失败: {last_err}")


def detect_jaic_latest_leg(kyougi_html: str) -> tuple[int, bool]:
    """从 JAIC kyougi.html 检测最新已出成绩的区间号 (0-7) 与是否已完赛。"""
    legs_found = [int(m) for m in re.findall(r'href="rel0010([1-7])t\.html"', kyougi_html, flags=re.I)]
    latest_leg = max(legs_found) if legs_found else 0
    is_finished = latest_leg >= 7 or ("総合成績" in kyougi_html and "rel001.html" in kyougi_html)
    return latest_leg, is_finished


def parse_jaic_team_standings(standings_html: str, course_data: dict[str, Any], leg_num: int, is_finished: bool = False) -> dict[str, Any] | None:
    """解析 JAIC rel0010{N}t.html（团队累计顺位表）并生成 newyear-live.json 载荷。"""
    legs = course_data.get("legs") or []
    leg_obj = next((l for l in legs if int(l["leg"]) == leg_num), None)
    if not leg_obj:
        return None

    alias_index = build_alias_index(course_data)
    rows_parsed: list[dict[str, Any]] = []
    for chunk in re.split(r"<tr[^>]*>", standings_html, flags=re.I):
        cols = re.findall(r"<td[^>]*>(.*?)</td>", chunk, flags=re.S | re.I)
        if len(cols) < 4:
            continue
        clean = [
            re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<br\s*/?>", "|", c, flags=re.I)))).strip()
            for c in cols
        ]
        if not clean[0].isdigit():
            continue
        rank = int(clean[0])
        elapsed = parse_elapsed_seconds(clean[1])
        bib = clean[2] if clean[2].isdigit() else ""
        raw_team = clean[3].split("|")[0].strip()
        if elapsed is None or not raw_team:
            continue
        rows_parsed.append({"rank": rank, "elapsed": elapsed, "bib": bib, "rawTeam": raw_team, "timeText": clean[1].split("|")[0].strip()})

    if not rows_parsed:
        return None

    rows_parsed.sort(key=lambda r: r["rank"])
    lead_elapsed = rows_parsed[0]["elapsed"]
    finished_flag = bool(is_finished or leg_num >= 7)
    standings: list[dict[str, Any]] = []
    seen_team_ids: set[str] = set()
    for idx, row in enumerate(rows_parsed, start=1):
        resolved = resolve_team(row["rawTeam"], alias_index)
        if resolved and resolved["id"] not in seen_team_ids:
            tid = resolved["id"]
            tname = resolved["name"]
            seen_team_ids.add(tid)
        else:
            norm_jp = unicodedata.normalize("NFKC", row["rawTeam"]).strip()
            tname = NON_FEATURED_CN_NAMES.get(norm_jp, norm_jp)
            tid = f"team_{row['bib'] or idx}"
            seen_team_ids.add(tid)
        gap = (
            "完赛夺冠"
            if (idx == 1 and finished_flag)
            else ("领跑" if idx == 1 else format_gap_seconds(row["elapsed"] - lead_elapsed))
        )
        standings.append({
            "rank": idx,
            "teamId": tid,
            "name": tname,
            "gap": gap,
            "time": row["timeText"],
        })
    top_teams = [
        {"rank": s["rank"], "teamId": s["teamId"], "name": s["name"], "gap": s["gap"]}
        for s in standings[:3]
    ]

    date_str = course_data.get("date", "2027-01-01")
    start_cst = course_data.get("startTimeCst", "08:15")
    time_cst = cst_from_start_and_elapsed(start_cst, lead_elapsed)
    mode = "finished" if finished_flag else "live"
    km = float(leg_obj["endKm"])
    checkpoint = f"{leg_obj['to']}（完赛）" if finished_flag else f"{leg_obj['to']}（第{leg_num}中继所通过）"
    lead_time_str = rows_parsed[0]["timeText"]
    if finished_flag:
        note = f"JAIC 官方完赛速报：{top_teams[0]['name']}以 {lead_time_str} 率先冲线（第 2 名 {top_teams[1]['name']} {top_teams[1]['gap']}）。" if len(top_teams) >= 2 else f"JAIC 官方完赛速报：{top_teams[0]['name']}以 {lead_time_str} 夺冠。"
    else:
        note = f"JAIC 官方第 {leg_num} 中继所通过速报：{top_teams[0]['name']}（{lead_time_str}）领跑，第 2 名 {top_teams[1]['name']} {top_teams[1]['gap']}。" if len(top_teams) >= 2 else f"JAIC 官方第 {leg_num} 中继所通过速报：{top_teams[0]['name']}领跑。"

    return {
        "edition": int(course_data.get("edition", 71)),
        "mode": mode,
        "leg": leg_num,
        "checkpoint": checkpoint,
        "km": round(km, 1),
        "paceMinPerKm": round(lead_elapsed / 60.0 / max(1.0, km), 2),
        "timestamp": f"{date_str}T{time_cst}:00+08:00",
        "timeCst": time_cst,
        "source": "jaic_official",
        "sourceLabel": "JAIC 官方完赛速报" if finished_flag else "JAIC 官方实时速报",
        "topTeams": top_teams,
        "standings": standings,
        "note": note,
    }


def fetch_jaic_live_payload(course_data: dict[str, Any], base_url: str = DEFAULT_JAIC_BASE, proxy: str = "") -> dict[str, Any] | None:
    base = base_url.rstrip("/") + "/"
    kyougi_html = fetch_url_text(base + "kyougi.html", proxy=proxy)
    latest_leg, is_finished = detect_jaic_latest_leg(kyougi_html)
    if latest_leg <= 0:
        return None
    standings_html = fetch_url_text(f"{base}rel0010{latest_leg}t.html", proxy=proxy)
    return parse_jaic_team_standings(standings_html, course_data, latest_leg, is_finished=is_finished)


def payload_signature(payload: dict[str, Any] | None) -> tuple[Any, ...]:
    if not payload:
        return ()
    tops = tuple((t.get("teamId"), t.get("name"), t.get("gap")) for t in payload.get("topTeams", []))
    standings = payload.get("standings") or []
    st_head = tuple((s.get("teamId"), s.get("gap")) for s in standings[:10])
    return (payload.get("mode"), payload.get("leg"), payload.get("km"), payload.get("checkpoint"), tops, len(standings), st_head)


def git_commit_and_push_live(output_path: Path, payload: dict[str, Any], proxy: str = "") -> None:
    rel = output_path.resolve().relative_to(ROOT.resolve())
    msg = f"chore(newyear): JAIC live sync leg {payload.get('leg')} ({payload.get('checkpoint')})"
    subprocess.run(["git", "-C", str(ROOT), "add", str(rel)], check=True)
    diff_res = subprocess.run(["git", "-C", str(ROOT), "diff", "--cached", "--quiet"])
    if diff_res.returncode == 0:
        print("Git 暂存区无变化，跳过提交推送。")
        return
    subprocess.run(["git", "-C", str(ROOT), "commit", "-m", msg], check=True)
    push_cmd = ["git", "-C", str(ROOT)]
    if proxy.strip():
        push_cmd.extend(["-c", f"http.proxy={proxy.strip()}", "-c", f"https.proxy={proxy.strip()}"])
    push_cmd.extend(["push", "origin", "main"])
    subprocess.run(push_cmd, check=True)
    print(f"已自动推送上线: {msg}")


def build_gun_start_payload(course_data: dict[str, Any], now_cst: datetime | None = None) -> dict[str, Any] | None:
    """若已到元旦 08:15 鸣枪时间（且在 6 小时赛程窗口内），生成自动起跑 live 状态。"""
    date_str = course_data.get("date", "2027-01-01")
    start_cst = course_data.get("startTimeCst", "08:15")
    try:
        start_dt = datetime.fromisoformat(f"{date_str}T{start_cst}:00+08:00")
    except ValueError:
        return None
    now = now_cst.astimezone(CST) if now_cst else datetime.now(CST)
    if now < start_dt or now > start_dt + timedelta(hours=6):
        return None

    legs = course_data.get("legs") or []
    first_leg = legs[0] if legs else {"leg": 1, "from": "群马县厅"}
    teams = course_data.get("featuredTeams") or []
    standings = [
        {
            "rank": idx,
            "teamId": team["id"],
            "name": team["name"],
            "gap": "领跑" if idx == 1 else "",
        }
        for idx, team in enumerate(teams, start=1)
    ]
    top_teams = standings[:3]
    return {
        "edition": int(course_data.get("edition", 71)),
        "mode": "live",
        "leg": int(first_leg.get("leg", 1)),
        "checkpoint": f"{first_leg.get('from', '群马县厅')}起点（已鸣枪）",
        "km": 0.0,
        "paceMinPerKm": 2.9,
        "timestamp": start_dt.isoformat(timespec="seconds"),
        "timeCst": start_cst,
        "source": "gun_auto_start",
        "sourceLabel": "已鸣枪 · 自动推演",
        "topTeams": top_teams,
        "standings": standings,
        "note": f"第 {course_data.get('edition', 71)} 回新年驿传已于北京时间 {start_cst} 群马县厅鸣枪起跑，正按配速实时推演；第 1 中继所通过后将自动同步 JAIC 官方速报。",
    }


def build_default_payload(course_data: dict[str, Any], mode: str = "pre_race") -> dict[str, Any]:
    legs = course_data.get("legs") or []
    first_leg = legs[0] if legs else {"leg": 1, "from": "群马县厅", "startTimeCst": "08:15"}
    teams = course_data.get("featuredTeams") or []
    standings = []
    for idx, team in enumerate(teams, start=1):
        standings.append({
            "rank": idx,
            "teamId": team["id"],
            "name": team["name"],
            "gap": "待起跑" if (idx == 1 and mode == "pre_race") else ("领跑" if idx == 1 else ""),
        })
    top_teams = standings[:3]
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
        "standings": standings,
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
    standings: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw_name in raw_tops[:20]:
        team = resolve_team(raw_name, alias_index)
        if not team:
            choices = ", ".join(t["id"] for t in featured)
            raise ValueError(f"无法匹配企业队名/日文名/简称或ID: {raw_name}（可选 ID: {choices}）")
        if team["id"] in seen_ids:
            raise ValueError(f"领先企业队存在重复: {team['name']}")
        seen_ids.add(team["id"])
        rank = len(standings) + 1
        if rank == 1:
            gap = "待起跑" if args.mode == "pre_race" else "领跑"
        else:
            gap = raw_gaps[rank - 2] if len(raw_gaps) >= rank - 1 else ""
        standings.append({
            "rank": rank,
            "teamId": team["id"],
            "name": team["name"],
            "gap": gap,
        })

    if not standings:
        raise ValueError("至少需要提供 1 支领先企业队 (--top)")
    top_teams = standings[:3]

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
        "standings": standings,
        "note": note,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="第71回新年驿传（2027）实时状态校准与 JAIC 官方自动同步脚本")
    mode_group = parser.add_mutually_exclusive_group(required=True)
    mode_group.add_argument("--manual", action="store_true", help="手动校准写入实时赛况")
    mode_group.add_argument("--set-mode", choices=["pre_race", "live", "finished"], help="仅切换赛事模式")
    mode_group.add_argument("--auto-jaic", action="store_true", help="自动抓取日本官方 JAIC 速报并更新实时赛况")

    parser.add_argument("--course", type=Path, default=COURSE_PATH, help="赛道配置 JSON 路径")
    parser.add_argument("--output", type=Path, default=LIVE_PATH, help="输出实时状态 JSON 路径")
    parser.add_argument("--dry-run", action="store_true", help="仅打印 JSON，不写入磁盘")

    # JAIC 自动抓取与轮询参数
    parser.add_argument("--jaic-base-url", type=str, default=DEFAULT_JAIC_BASE, help="JAIC 速报基础 URL")
    parser.add_argument("--proxy", type=str, default="", help="HTTP/HTTPS 代理地址（如 http://127.0.0.1:30809）")
    parser.add_argument("--watch", action="store_true", help="配合 --auto-jaic 持续轮询直到完赛")
    parser.add_argument("--interval", type=int, default=180, help="轮询间隔秒数（默认 180 秒，最小 30 秒）")
    parser.add_argument("--auto-push", action="store_true", help="检测到新中继所成绩后自动 git commit 并 push origin main")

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

    if args.auto_jaic:
        interval = max(30, int(args.interval))
        last_sig: tuple[Any, ...] = ()
        if args.output.exists():
            try:
                last_sig = payload_signature(load_json(args.output))
            except (OSError, json.JSONDecodeError):
                last_sig = ()

        while True:
            now_str = datetime.now(CST).strftime("%H:%M:%S")
            try:
                payload = fetch_jaic_live_payload(course_data, base_url=args.jaic_base_url, proxy=args.proxy)
            except Exception as exc:  # noqa: BLE001
                print(f"[{now_str}] JAIC 抓取异常: {exc}", file=sys.stderr)
                if not args.watch:
                    return 1
                time.sleep(interval)
                continue

            if not payload:
                cur_mode = ""
                if args.output.exists():
                    try:
                        cur_mode = str(load_json(args.output).get("mode", ""))
                    except (OSError, json.JSONDecodeError):
                        cur_mode = ""
                gun_payload = build_gun_start_payload(course_data) if cur_mode == "pre_race" else None
                if gun_payload:
                    payload = gun_payload
                else:
                    print(f"[{now_str}] JAIC 尚无中继所通过成绩（赛前或第 1 区进行中），保持现有状态。")
                    if not args.watch:
                        return 0
                    time.sleep(interval)
                    continue

            if args.dry_run:
                print(json.dumps(payload, ensure_ascii=False, indent=2))
                return 0

            if args.output.exists():
                try:
                    current_disk = load_json(args.output)
                    if (
                        current_disk.get("mode") == "live"
                        and payload.get("mode") == "live"
                        and float(payload.get("km", 0) or 0) < float(current_disk.get("km", 0) or 0)
                    ):
                        print(
                            f"[{now_str}] 当前本地已手动校准至 {current_disk.get('km')} km"
                            f"（高于 JAIC 最新 {payload.get('km')} km），保留当前状态等待下一中继所。"
                        )
                        if not args.watch:
                            return 0
                        time.sleep(interval)
                        continue
                except (OSError, json.JSONDecodeError, TypeError, ValueError):
                    pass

            sig = payload_signature(payload)
            if sig != last_sig:
                save_json_atomic(args.output, payload)
                last_sig = sig
                print(f"[{now_str}] 已同步 JAIC 速报 -> 第 {payload['leg']} 区 {payload['checkpoint']}（领跑：{payload['topTeams'][0]['name']}）")
                if args.auto_push:
                    try:
                        git_commit_and_push_live(args.output, payload, proxy=args.proxy)
                    except subprocess.CalledProcessError as exc:
                        print(f"[{now_str}] 自动推送失败: {exc}", file=sys.stderr)
            else:
                print(f"[{now_str}] JAIC 成绩未变化（当前：第 {payload['leg']} 区 {payload['checkpoint']}）。")

            if not args.watch or payload.get("mode") == "finished":
                if payload.get("mode") == "finished":
                    print(f"[{now_str}] 检测到比赛已完赛，停止轮询。")
                return 0
            time.sleep(interval)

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
