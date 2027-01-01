import json
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync_live  # noqa: E402
import import_entries  # noqa: E402
import sync_newyear  # noqa: E402


class TestSyncLive(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.teams = sync_live.load_json(sync_live.TEAMS_PATH)
        cls.course = sync_live.load_json(sync_live.COURSE_PATH)
        cls.alias_index = sync_live.build_alias_index(cls.teams)

    def test_course_distances_exact(self) -> None:
        out_sum = round(sum(l["distanceKm"] for l in self.course["legs"] if l["day"] == "outbound"), 1)
        in_sum = round(sum(l["distanceKm"] for l in self.course["legs"] if l["day"] == "inbound"), 1)
        self.assertEqual(out_sum, 107.5)
        self.assertEqual(in_sum, 109.6)
        self.assertEqual(len(self.course["legs"]), 10)
        self.assertIn("strongWindLinks", self.course)
        self.assertIn("watchGuide", self.course)

    def test_all_21_teams_resolve(self) -> None:
        self.assertEqual(len(self.teams["teams"]), 21)
        for team in self.teams["teams"]:
            for sample in [team["id"], team["name"], team["jpName"], team["shortName"], *team["aliases"]]:
                resolved = sync_live.resolve_team(sample, self.alias_index)
                self.assertIsNotNone(resolved, f"无法映射: {sample}")
                self.assertEqual(resolved["id"], team["id"])

    def test_chuo_vs_chuogakuin_no_collision(self) -> None:
        self.assertEqual(sync_live.resolve_team("中央学院大", self.alias_index)["id"], "chuogakuin")
        self.assertEqual(sync_live.resolve_team("中央大", self.alias_index)["id"], "chuo")

    def test_jst_to_cst(self) -> None:
        self.assertEqual(sync_live.jst_to_cst("08:00"), "07:00")
        self.assertEqual(sync_live.jst_to_cst("10:35"), "09:35")
        with self.assertRaises(ValueError):
            sync_live.jst_to_cst("25:00")

    def test_parse_sportsnavi_like_html_outbound(self) -> None:
        sample_html = """
        <div class="live">
          <h2>第103回箱根駅伝 往路 2区 権太坂 通過速報</h2>
          <p>09:41現在</p>
          <ul>
            <li>1位 早稲田大学</li>
            <li>2位 國學院大學 +0:16</li>
            <li>3位 青山学院大 +0:39</li>
          </ul>
        </div>
        """
        result = sync_live.parse_live_html(sample_html, self.teams, self.course, "mock://test")
        self.assertIsNotNone(result)
        self.assertEqual(result["mode"], "live")
        self.assertEqual(result["day"], "outbound")
        self.assertEqual(result["leg"], 2)
        self.assertEqual(result["km"], 35.5)
        self.assertEqual(result["timeCst"], "08:41")
        self.assertEqual([t["teamId"] for t in result["topTeams"]], ["waseda", "kokugakuin", "aoyama"])

    def test_parse_empty_or_prerace_returns_none(self) -> None:
        self.assertIsNone(sync_live.parse_live_html("<html><body>大会は1月2日開催予定です</body></html>", self.teams, self.course))
        self.assertIsNone(sync_live.parse_live_html("", self.teams, self.course))

    def test_manual_cli_writes_valid_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "live-status.json"
            code = sync_live.main([
                "--manual",
                "--day", "inbound",
                "--leg", "6",
                "--checkpoint", "小涌园前",
                "--km", "9.1",
                "--time-cst", "07:27",
                "--top", "soka,aoyama,waseda",
                "--gaps", "+0:12,+0:28",
                "--output", str(out_path),
            ])
            self.assertEqual(code, 0)
            saved = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(saved["source"], "manual_override")
            self.assertEqual(saved["leg"], 6)
            self.assertEqual(saved["topTeams"][0]["teamId"], "soka")
            self.assertEqual(saved["timeCst"], "07:27")

    def test_rankings_json_integrity(self) -> None:
        rankings = sync_live.load_json(sync_live.DATA_DIR / "rankings.json")
        ed102 = rankings["edition102"]
        self.assertEqual(len(ed102["nodes"]), 5)
        self.assertEqual(len(ed102["series"]), 8)
        self.assertEqual(len(ed102["finalTop10"]), 10)
        team_ids = {t["id"] for t in self.teams["teams"]}
        for s in ed102["series"]:
            self.assertIn(s["teamId"], team_ids)
            self.assertEqual(len(s["ranks"]), 5)
        self.assertEqual(rankings["edition103"]["status"], "pending")

    def test_entries_json_published_structure(self) -> None:
        entries = sync_live.load_json(import_entries.ENTRIES_PATH)
        self.assertIn(entries["status"], {"published", "changed"})
        self.assertEqual(len(entries["teams"]), 21)
        self.assertEqual(len(entries["reserves"]), 21)
        total_reg = 0
        total_res = 0
        for tid, leg_map in entries["teams"].items():
            self.assertEqual(set(leg_map.keys()), {str(i) for i in range(1, 11)})
            for leg_key, entry in leg_map.items():
                self.assertIsNotNone(entry, f"{tid} {leg_key}区不应为空")
                self.assertTrue(entry.get("runner"), f"{tid} {leg_key}区选手姓名为空")
                self.assertTrue(entry.get("grade"), f"{tid} {leg_key}区年级为空")
                total_reg += 1
            res_list = entries["reserves"][tid]
            self.assertEqual(len(res_list), 6, f"{tid} 替补应为 6 人")
            total_res += len(res_list)
        self.assertEqual(total_reg, 210)
        self.assertEqual(total_res, 126)

    def test_import_entries_csv_and_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_file = Path(tmp) / "entries.csv"
            out_file = Path(tmp) / "entries.json"
            csv_file.write_text(
                "team,leg,runner,grade,pb,is_change,note\n"
                "# comment row\n"
                "早稲田大,5,测试甲,4年,28:10,0,主力\n"
                "中央学院大,1,测试乙,3年,,変更,当日换人\n",
                encoding="utf-8",
            )
            code = import_entries.main(["--csv", str(csv_file), "--status", "changed", "--output", str(out_file)])
            self.assertEqual(code, 0)
            saved = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(saved["status"], "changed")
            self.assertEqual(saved["teams"]["waseda"]["5"]["runner"], "测试甲")
            self.assertFalse(saved["teams"]["waseda"]["5"]["isChange"])
            self.assertEqual(saved["teams"]["chuogakuin"]["1"]["runner"], "测试乙")
            self.assertTrue(saved["teams"]["chuogakuin"]["1"]["isChange"])
            self.assertIsNone(saved["teams"]["chuo"]["1"])

            bad_csv = Path(tmp) / "bad.csv"
            bad_csv.write_text("team,leg,runner\n早稲田大,11,测试丙\n", encoding="utf-8")
            self.assertEqual(import_entries.main(["--csv", str(bad_csv), "--output", str(out_file)]), 2)

    def test_v3_geojson_champions_and_uniforms(self) -> None:
        geo = sync_live.load_json(sync_live.DATA_DIR / "route-geojson.json")
        self.assertEqual(geo["type"], "FeatureCollection")
        self.assertEqual(len(geo["features"]), 5)
        self.assertEqual(len(geo["landmarks"]), 7)
        total_pts = sum(len(f["geometry"]["coordinates"]) for f in geo["features"])
        self.assertGreaterEqual(total_pts, 65)

        rankings = sync_live.load_json(sync_live.DATA_DIR / "rankings.json")
        champs = rankings.get("pastChampions", [])
        self.assertEqual([c["edition"] for c in champs], [102, 101, 100, 99])
        self.assertEqual(champs[0]["overall"]["time"], "10:37:34")

        for team in self.teams["teams"]:
            self.assertIn("uniform", team, f"{team['id']} 缺少 uniform 配置")
            self.assertIn("tasukiBg", team["uniform"])

    def test_import_entries_reserves_csv_and_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_file = Path(tmp) / "entries_res.csv"
            out_file = Path(tmp) / "entries.json"
            csv_file.write_text(
                "team,leg,runner,grade,pb,is_change,note\n"
                "早稲田大,1,正选甲,4年,27:50,0,\n"
                "早稲田大,reserve,替补乙,2年,28:20,0,候选\n"
                "青学大,替补,替补丙,3年,,0,\n",
                encoding="utf-8",
            )
            code = import_entries.main(["--csv", str(csv_file), "--output", str(out_file)])
            self.assertEqual(code, 0)
            saved = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(saved["teams"]["waseda"]["1"]["runner"], "正选甲")
            self.assertEqual(saved["reserves"]["waseda"][0]["runner"], "替补乙")
            self.assertEqual(saved["reserves"]["aoyama"][0]["runner"], "替补丙")

            json_file = Path(tmp) / "res_patch.json"
            json_file.write_text(
                json.dumps({"teams": {}, "reserves": {"国学院": [{"runner": "替补丁", "grade": "1年"}]}}, ensure_ascii=False),
                encoding="utf-8",
            )
            code2 = import_entries.main(["--json", str(json_file), "--merge", "--output", str(out_file)])
            self.assertEqual(code2, 0)
            saved2 = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(saved2["reserves"]["kokugakuin"][0]["runner"], "替补丁")
            self.assertEqual(saved2["reserves"]["waseda"][0]["runner"], "替补乙")

    def test_update_rankings_103_and_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rank_out = Path(tmp) / "rankings.json"
            rank_out.write_text((sync_live.DATA_DIR / "rankings.json").read_text(encoding="utf-8"), encoding="utf-8")

            code1 = sync_live.main([
                "--update-rankings",
                "--relay", "1",
                "--order", "kokugakuin,chuo,waseda,aoyama",
                "--headline", "国学院率先通过鹤见",
                "--rankings-output", str(rank_out),
            ])
            self.assertEqual(code1, 0)
            data1 = json.loads(rank_out.read_text(encoding="utf-8"))
            self.assertEqual(data1["edition103"]["status"], "live")
            self.assertEqual(data1["edition103"]["nodes"][0]["headline"], "国学院率先通过鹤见")
            self.assertEqual(len(data1["edition103"]["series"]), 4)

            code2 = sync_live.main([
                "--update-rankings",
                "--relay", "2",
                "--order", "waseda,aoyama,kokugakuin,chuo",
                "--rankings-output", str(rank_out),
            ])
            self.assertEqual(code2, 0)
            data2 = json.loads(rank_out.read_text(encoding="utf-8"))
            by_id = {s["teamId"]: s for s in data2["edition103"]["series"]}
            self.assertEqual(by_id["waseda"]["ranks"], [3, 1])
            self.assertEqual(by_id["aoyama"]["ranks"], [4, 2])

            code_r6 = sync_live.main([
                "--update-rankings",
                "--relay", "6",
                "--order", "aoyama,waseda,kokugakuin,chuo",
                "--headline", "青山复路率先下山",
                "--rankings-output", str(rank_out),
            ])
            self.assertEqual(code_r6, 0)
            data6 = json.loads(rank_out.read_text(encoding="utf-8"))
            self.assertEqual(len(data6["edition103"]["nodes"]), 10)
            self.assertEqual(data6["edition103"]["label"], "第103回（2027）往复路实时排名推移")

            code_r10 = sync_live.main([
                "--update-rankings",
                "--relay", "10",
                "--order", "waseda,aoyama,kokugakuin,chuo",
                "--rankings-output", str(rank_out),
            ])
            self.assertEqual(code_r10, 0)
            data10 = json.loads(rank_out.read_text(encoding="utf-8"))
            by_id10 = {s["teamId"]: s for s in data10["edition103"]["series"]}
            self.assertEqual(len(by_id10["waseda"]["ranks"]), 10)
            self.assertEqual(by_id10["waseda"]["ranks"][9], 1)

            self.assertEqual(
                sync_live.main(["--update-rankings", "--relay", "0", "--order", "waseda", "--rankings-output", str(rank_out)]),
                2,
            )
            self.assertEqual(
                sync_live.main(["--update-rankings", "--relay", "11", "--order", "waseda", "--rankings-output", str(rank_out)]),
                2,
            )

    def test_data_corrections_terminology_and_onsite_routes(self) -> None:
        teams_raw = sync_live.TEAMS_PATH.read_text(encoding="utf-8")
        course_raw = sync_live.COURSE_PATH.read_text(encoding="utf-8")
        aoyama = next(t for t in self.teams["teams"] if t["id"] == "aoyama")
        juntendo = next(t for t in self.teams["teams"] if t["id"] == "juntendo")
        self.assertTrue(any(p["name"] == "平松享祐" for p in aoyama["keyPlayers"]))
        self.assertFalse(any(p["name"] == "平松享佑" for p in aoyama["keyPlayers"]))
        self.assertEqual(next(p for p in juntendo["keyPlayers"] if p["name"] == "玉目陆")["grade"], "3年")

        for bad in ["臙脂", "三本柱", "驿传巧者"]:
            self.assertNotIn(bad, teams_raw)
        for bad in ["平塚", "山上り", "山下り", "新八ツ山", "串烧超车"]:
            self.assertNotIn(bad, course_raw)

        entries = sync_live.load_json(import_entries.ENTRIES_PATH)
        self.assertEqual(len(entries["reserves"]), 21)
        routes = self.course["watchGuide"].get("onsiteRoutes", [])
        self.assertGreaterEqual(len(routes), 4)

        kaze5 = next(x for x in self.course["strongWindLinks"] if x["id"] == "kaze-5")
        self.assertIn("神童", kaze5["anime"])
        self.assertNotIn("灰二", kaze5["anime"])
        kaze10 = next(x for x in self.course["strongWindLinks"] if x["id"] == "kaze-10")
        self.assertIn("灰二", kaze10["anime"])

        rules = self.course["watchGuide"].get("rules", [])
        self.assertGreaterEqual(len(rules), 5)
        rules_text = json.dumps(rules, ensure_ascii=False)
        self.assertIn("能量胶", rules_text)
        self.assertIn("05:45", rules_text)

    def test_record_top5_weather_and_channels(self) -> None:
        for leg in self.course["legs"]:
            top5 = leg.get("recordTop5", [])
            self.assertEqual(len(top5), 5, f"{leg['name']} recordTop5 应有 5 条")
            for row in top5:
                for k in ("runner", "team", "edition", "time"):
                    self.assertTrue(row.get(k), f"{leg['name']} 缺少字段 {k}")

        weather_spots = self.course["watchGuide"].get("weather", {}).get("spots", [])
        self.assertEqual([s["id"] for s in weather_spots], ["tokyo", "shonan", "hakone"])

        channels_text = json.dumps(self.course["watchGuide"].get("onlineChannels", []), ensure_ascii=False)
        self.assertIn("TVer", channels_text)
        self.assertIn("国内视频平台伴看", channels_text)
        self.assertIn("B站", channels_text)
        self.assertIn("抖音", channels_text)
        self.assertIn("企鹅体育", channels_text)

    def test_newyear_course_and_live_integrity(self) -> None:
        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        legs = course.get("legs", [])
        self.assertEqual(len(legs), 7)
        dist_sum = sum(Decimal(str(l["distanceKm"])) for l in legs)
        self.assertEqual(dist_sum, Decimal("100.0"))
        self.assertEqual(Decimal(str(course["totalDistanceKm"])), Decimal("100.0"))

        prev_end = Decimal("0.0")
        for idx, leg in enumerate(legs, start=1):
            self.assertEqual(leg["leg"], idx)
            start_km = Decimal(str(leg["startKm"]))
            end_km = Decimal(str(leg["endKm"]))
            dist_km = Decimal(str(leg["distanceKm"]))
            self.assertEqual(start_km, prev_end, f"第{idx}区 startKm 未与上一区 endKm 衔接")
            self.assertEqual(end_km - start_km, dist_km, f"第{idx}区里程差不匹配")
            prev_end = end_km
        self.assertEqual(prev_end, Decimal("100.0"))

        featured = course.get("featuredTeams", [])
        alumni = course.get("hakoneAlumni", [])
        self.assertGreaterEqual(len(featured), 6)
        self.assertGreaterEqual(len(alumni), 8)

        live = sync_newyear.load_json(sync_newyear.LIVE_PATH)
        self.assertIn(live.get("mode"), {"pre_race", "live", "finished"})
        team_ids = {t["id"] for t in featured}
        top_teams = live.get("topTeams", [])
        self.assertGreaterEqual(len(top_teams), 1)
        for item in top_teams:
            tid = str(item.get("teamId") or "")
            self.assertTrue(tid in team_ids or (tid.startswith("team_") and tid[5:].isdigit()), f"无效 teamId: {tid}")
            self.assertTrue(item.get("name"))

    def test_sync_newyear_cli_and_validation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_path = Path(tmp) / "newyear-live.json"
            code = sync_newyear.main([
                "--manual",
                "--leg", "2",
                "--checkpoint", "高崎市役所",
                "--km", "21.5",
                "--time-cst", "09:16",
                "--top", "toyota,honda,gmo",
                "--gaps", "+0:12,+0:28",
                "--note", "丰田与 Honda 在 2 区交替领跑",
                "--output", str(out_path),
            ])
            self.assertEqual(code, 0)
            saved = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(saved["mode"], "live")
            self.assertEqual(saved["leg"], 2)
            self.assertEqual(saved["km"], 21.5)
            self.assertEqual(saved["timeCst"], "09:16")
            self.assertEqual([t["teamId"] for t in saved["topTeams"]], ["toyota", "honda", "gmo"])
            self.assertEqual([t["gap"] for t in saved["topTeams"]], ["领跑", "+0:12", "+0:28"])

            # 验证 --set-mode 正常更新 mode
            for target_mode in ("finished", "pre_race", "live"):
                code_mode = sync_newyear.main([
                    "--set-mode", target_mode,
                    "--output", str(out_path),
                ])
                self.assertEqual(code_mode, 0)
                updated = json.loads(out_path.read_text(encoding="utf-8"))
                self.assertEqual(updated["mode"], target_mode)

            # 非法参数校验均应返回 exit 2
            self.assertEqual(
                sync_newyear.main(["--manual", "--leg", "8", "--km", "10", "--output", str(out_path)]),
                2,
            )
            self.assertEqual(
                sync_newyear.main(["--manual", "--leg", "7", "--km", "101", "--output", str(out_path)]),
                2,
            )
            self.assertEqual(
                sync_newyear.main(["--manual", "--leg", "1", "--km", "5", "--time-cst", "25:00", "--output", str(out_path)]),
                2,
            )

    def test_svg_map_required_ids(self) -> None:
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="hakone-map-svg"', html)

        required_ids = [
            "leg-path-1", "leg-path-2", "leg-path-3", "leg-path-4", "leg-path-5",
            "map-leg-badges", "map-runners-layer",
            "runner-dot-1", "runner-dot-2", "runner-dot-3", "runner-pulse-1",
            "runner-callout", "runner-callout-text",
            "map-day-title", "map-day-sub",
            "label-otemachi-sub", "label-ashinoko-sub",
        ]
        for req_id in required_ids:
            self.assertIn(f'id="{req_id}"', html, f"index.html 缺少 id={req_id}")

        required_nodes = ["otemachi", "tsurumi", "totsuka", "hiratsuka", "odawara", "peak", "ashinoko"]
        for node_key in required_nodes:
            self.assertIn(f'data-node-key="{node_key}"', html, f"index.html 缺少 data-node-key={node_key}")

        self.assertNotIn("birdseye-map.js", html)
        self.assertNotIn('id="birdseye-credit"', html)

    def test_viewer_copy_and_hidden_admin(self) -> None:
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        ny_course = (sync_live.DATA_DIR / "newyear-course.json").read_text(encoding="utf-8")
        ny_live = (sync_live.DATA_DIR / "newyear-live.json").read_text(encoding="utf-8")

        self.assertNotIn('id="open-admin-btn"', html)
        for label, content in [
            ("index.html", html),
            ("js/newyear.js", ny_js),
            ("data/newyear-course.json", ny_course),
            ("data/newyear-live.json", ny_live),
        ]:
            self.assertNotIn("元旦预演", content, f"{label} 不应包含内部文案「元旦预演」")
            self.assertNotIn("实战预演", content, f"{label} 不应包含内部文案「实战预演」")
        self.assertIn('data-ny-calib-details ${isAdmin ? "" : "hidden"}', ny_js)

    def test_newyear_route_geojson_integrity(self) -> None:
        geo = sync_live.load_json(sync_live.DATA_DIR / "newyear-route-geojson.json")
        self.assertEqual(geo["type"], "FeatureCollection")
        features = geo.get("features", [])
        self.assertEqual([f["properties"]["leg"] for f in features], [1, 2, 3, 4, 5, 6, 7])
        landmarks = geo.get("landmarks", [])
        self.assertEqual(len(landmarks), 7)
        for lm in landmarks:
            lon, lat = lm["coords"]
            self.assertTrue(138.7 <= lon <= 139.5, f"经度越界: {lm}")
            self.assertTrue(36.1 <= lat <= 36.6, f"纬度越界: {lm}")
        self.assertIn("overview", geo.get("cameras", {}))
        self.assertIn("follow", geo.get("cameras", {}))

    def test_newyear_alumni_portraits_and_colors(self) -> None:
        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        featured_ids = {t["id"] for t in course.get("featuredTeams", [])}
        extra_ids = set(course.get("extraCorpColors", {}).keys())
        for t in course.get("featuredTeams", []):
            self.assertTrue(t.get("colorDark"), f"{t['id']} 缺少 colorDark")
            self.assertTrue(t.get("rankBadge"), f"{t['id']} 缺少 rankBadge")
        for a in course.get("hakoneAlumni", []):
            self.assertIn(a["corpId"], featured_ids | extra_ids, f"缺少企业色映射: {a['runner']} ({a['corpId']})")
            self.assertTrue(a.get("almaColor"), f"{a['runner']} 缺少 almaColor")
            photo = a.get("photo", "")
            if photo:
                photo_path = sync_live.ROOT / photo.lstrip("./")
                self.assertTrue(photo_path.is_file(), f"头像文件不存在: {photo_path}")
                self.assertGreater(photo_path.stat().st_size, 5000, f"头像文件异常过小: {photo_path}")

    def test_flipclock_and_onsite_addendum(self) -> None:
        flip_js = (sync_live.ROOT / "js" / "flipclock.js").read_text(encoding="utf-8")
        self.assertIn("export function setSplitFlap(", flip_js)
        self.assertIn("is-flipping", flip_js)
        routes_text = json.dumps(self.course["watchGuide"].get("onsiteRoutes", []), ensure_ascii=False)
        self.assertIn("19:52", routes_text)
        self.assertIn("22:20", routes_text)
        self.assertIn("Royal Host", routes_text)
        self.assertIn("牛なべ右近", routes_text)

    def test_header_newyear_pill_and_5tab_bottom_nav(self) -> None:
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="newyear-header-btn"', html)
        self.assertNotIn('id="toggle-poster-btn"', html)
        nav_match = html.split('<nav class="mobile-bottom-nav', 1)[1].split("</nav>", 1)[0]
        self.assertEqual(nav_match.count('class="mb-tab'), 6)
        self.assertIn('class="creator-strip', html)
        self.assertIn('data-copy-handle="Zev带你看比赛"', html)
        self.assertIn('id="open-group-qr-btn"', html)
        self.assertIn('id="group-qr-modal"', html)
        self.assertTrue((sync_live.ROOT / "assets" / "group-qr-2027.jpg").is_file())
        self.assertRegex(html, r"styles\.css\?v=2027\d+[a-z]+")
        self.assertRegex(html, r"app\.js\?v=2027\d+[a-z]+")
        self.assertIn('id="athlete-modal"', html)
        self.assertIn('id="athlete-modal-backdrop"', html)
        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertRegex(app_js, r"\./data/athletes\.json\?v=2027\d+[a-z]+")
        self.assertRegex(app_js, r"\./data/route-geojson\.json\?v=2027\d+[a-z]+")
        self.assertRegex(app_js, r"\./data/replay-2026\.json\?v=2027\d+[a-z]+")
        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        self.assertRegex(ny_js, r"newyear-route-geojson\.json\?v=2027\d+[a-z]+")
        self.assertIn("ny-sun-mark", html)

    def test_3d_terrain_suite_integrity(self) -> None:
        geo = sync_live.load_json(sync_live.DATA_DIR / "route-geojson.json")
        peaks = geo.get("peaks", [])
        by_key = {p["key"]: p for p in peaks}
        self.assertIn("fuji", by_key)
        self.assertEqual(by_key["fuji"]["elevM"], 3776)
        self.assertIn("kamiyama", by_key)
        self.assertEqual(by_key["kamiyama"]["elevM"], 1438)
        self.assertGreaterEqual(geo["cameras"]["overview"]["pitch"], 55)
        self.assertGreaterEqual(geo["cameras"]["mountain5"]["pitch"], 70)
        total_hakone_pts = sum(len(f["geometry"]["coordinates"]) for f in geo["features"])
        self.assertGreaterEqual(total_hakone_pts, 900)
        leg5 = next(f for f in geo["features"] if f["properties"]["routeIndex"] == 5)
        self.assertGreaterEqual(len(leg5["geometry"]["coordinates"]), 400)
        for f in geo["features"]:
            elevs = f["properties"].get("elevations", [])
            self.assertEqual(len(elevs), len(f["geometry"]["coordinates"]))

        ny_geo = sync_live.load_json(sync_live.DATA_DIR / "newyear-route-geojson.json")
        total_ny_pts = sum(len(f["geometry"]["coordinates"]) for f in ny_geo.get("features", []))
        self.assertGreaterEqual(total_ny_pts, 300)
        for f in ny_geo.get("features", []):
            self.assertIn("startElevM", f["properties"])
            self.assertIn("endElevM", f["properties"])

        map3d_js = (sync_live.ROOT / "js" / "map3d.js").read_text(encoding="utf-8")
        for token in ["hillshade-dem", "setSky", "seamlessphoto", "relief", "queryTerrainElevation", "setAutoFollow"]:
            self.assertIn(token, map3d_js, f"js/map3d.js 缺少 {token}")

        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        for token in ["ny-hillshade-dem", "setSky", "seamlessphoto", "queryTerrainElevation"]:
            self.assertIn(token, ny_js, f"js/newyear.js 缺少 {token}")

        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        for token in ['data-basemap="satellite"', 'data-exag=', 'id="map3d-legend"']:
            self.assertIn(token, html, f"index.html 缺少 {token}")

    def test_newyear_official_1230_lineups(self) -> None:
        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        self.assertEqual(course.get("entriesStatus"), "published")
        teams_by_id = {t["id"]: t for t in course.get("featuredTeams", [])}
        self.assertEqual(len(teams_by_id), 10)
        for tid, team in teams_by_id.items():
            lineup = team.get("lineup", {})
            self.assertEqual(set(lineup.keys()), {str(i) for i in range(1, 8)}, f"{tid} 缺少 1–7 区名单")
            for k, v in lineup.items():
                self.assertTrue(v and v != "—", f"{tid} {k}区选手为空")
            self.assertEqual(len(team.get("reserves", [])), 5, f"{tid} 替补应为 5 人")

        self.assertEqual(teams_by_id["gmo"]["lineup"]["1"], "太田苍生")
        self.assertEqual(teams_by_id["gmo"]["lineup"]["5"], "黑田朝日")
        self.assertIn("鹤川正也", teams_by_id["gmo"]["reserves"])
        self.assertEqual(teams_by_id["toyota"]["lineup"]["1"], "吉居大和")
        self.assertEqual(teams_by_id["toyota"]["lineup"]["3"], "铃木芽吹")
        self.assertEqual(teams_by_id["toyota"]["lineup"]["5"], "山川拓马")
        self.assertEqual(teams_by_id["asahi"]["lineup"]["5"], "盐出翔太")
        self.assertEqual(teams_by_id["sumitomo"]["lineup"]["2"], "青木瑠郁")
        self.assertEqual(teams_by_id["fujitsu"]["lineup"]["2"], "筱原幸太朗")
        self.assertEqual(teams_by_id["fujitsu"]["lineup"]["3"], "伊藤苍唯")
        self.assertEqual(teams_by_id["fujitsu"]["intlLeg"], 6)
        self.assertEqual(teams_by_id["sg_holdings"]["lineup"]["5"], "山口智规")
        self.assertEqual(teams_by_id["logisteed"]["lineup"]["2"], "平林清澄")

    def test_jaic_auto_parser_and_halfwidth_matching(self) -> None:
        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        prerace_kyougi = '<a href="rel001.html">オーダー・リスト</a><a href="rel00100.html">エントリー・リスト</a>'
        self.assertEqual(sync_newyear.detect_jaic_latest_leg(prerace_kyougi), (0, False))

        midrace_kyougi = '<a href="rel00101t.html">チーム順リスト</a><a href="rel00103t.html">チーム順リスト</a>'
        self.assertEqual(sync_newyear.detect_jaic_latest_leg(midrace_kyougi), (3, False))

        finished_kyougi = '<a href="rel001.html">総合成績</a><a href="rel00107t.html">チーム順リスト</a>'
        self.assertEqual(sync_newyear.detect_jaic_latest_leg(finished_kyougi), (7, True))

        sample_leg1_html = """
        <table>
          <tr><td>1</td><td>34:23</td><td>2</td><td>ロジスティード</td><td>東日本</td></tr>
          <tr><td>2</td><td>34:24</td><td>19</td><td>中国電力</td><td>中 国</td></tr>
          <tr><td>3</td><td>34:25</td><td>8</td><td>Ｈｏｎｄａ</td><td>東日本</td></tr>
          <tr><td>4</td><td>34:28</td><td>1</td><td>GMOｲﾝﾀｰﾈｯﾄ</td><td>東日本</td></tr>
        </table>
        """
        parsed = sync_newyear.parse_jaic_team_standings(sample_leg1_html, course, leg_num=1, is_finished=False)
        self.assertIsNotNone(parsed)
        self.assertEqual(parsed["mode"], "live")
        self.assertEqual(parsed["leg"], 1)
        self.assertEqual(parsed["km"], 12.3)
        self.assertEqual(parsed["timeCst"], "08:49")
        self.assertEqual(parsed["source"], "jaic_official")
        self.assertEqual([t["teamId"] for t in parsed["topTeams"]], ["logisteed", "team_19", "honda"])
        self.assertEqual([t["name"] for t in parsed["topTeams"]], ["Logisteed", "中国电力", "Honda"])
        self.assertEqual([t["gap"] for t in parsed["topTeams"]], ["领跑", "+0:01", "+0:02"])

        sample_fin_html = """
        <table>
          <tr><td>1</td><td>4:44:00<br>NGR</td><td>1</td><td>GMOｲﾝﾀｰﾈｯﾄ</td><td>東日本</td></tr>
          <tr><td>2</td><td>4:46:27</td><td>2</td><td>ロジスティード</td><td>東日本</td></tr>
          <tr><td>3</td><td>4:47:12</td><td>3</td><td>トヨタ自動車</td><td>中 部</td></tr>
        </table>
        """
        fin = sync_newyear.parse_jaic_team_standings(sample_fin_html, course, leg_num=7, is_finished=True)
        self.assertEqual(fin["mode"], "finished")
        self.assertEqual(fin["km"], 100.0)
        self.assertEqual(fin["timeCst"], "12:59")
        self.assertEqual([t["teamId"] for t in fin["topTeams"]], ["gmo", "logisteed", "toyota"])
        self.assertEqual([t["gap"] for t in fin["topTeams"]], ["完赛夺冠", "+2:27", "+3:12"])


    def test_athletes_json_integrity(self) -> None:
        ath_path = sync_live.DATA_DIR / "athletes.json"
        self.assertTrue(ath_path.is_file(), "缺少 data/athletes.json")
        ath = sync_live.load_json(ath_path)
        entries = sync_live.load_json(import_entries.ENTRIES_PATH)
        self.assertEqual(ath["edition"], 103)
        self.assertEqual(ath["count"], 336)
        self.assertEqual(len(ath["teams"]), 21)
        self.assertEqual(ath["photoCount"], 336)
        self.assertGreaterEqual(ath["historyCount"], 100)

        checked_photos = 0
        for tid, leg_map in entries["teams"].items():
            team_list = ath["teams"][tid]
            self.assertEqual(len(team_list), 16, f"{tid} 应有 16 名选手")
            expected_names = {leg_map[str(i)]["runner"] for i in range(1, 11)} | {r["runner"] for r in entries["reserves"][tid]}
            actual_names = {a["name"] for a in team_list}
            self.assertEqual(actual_names, expected_names, f"{tid} 选手姓名与 entries.json 不一致")
            for a in team_list:
                for field in ("jpName", "kana", "enName", "highSchool", "faculty", "dob", "officialUrl"):
                    self.assertTrue(a.get(field), f"{tid} {a['name']} 缺少 {field}")
                if a.get("photo"):
                    p = sync_live.ROOT / a["photo"].lstrip("./")
                    self.assertTrue(p.is_file(), f"头像文件不存在: {p}")
                    self.assertGreater(p.stat().st_size, 1200, f"头像文件过小疑似损坏: {p}")
                    checked_photos += 1
        self.assertEqual(checked_photos, ath["photoCount"])


    def test_replay_2026_json_integrity(self) -> None:
        rp_path = sync_live.DATA_DIR / "replay-2026.json"
        self.assertTrue(rp_path.is_file(), "缺少 data/replay-2026.json")
        rp = sync_live.load_json(rp_path)
        self.assertEqual(rp["edition"], 102)
        self.assertEqual(len(rp["teams"]), 10)
        for t in rp["teams"]:
            self.assertEqual(len(t["outboundLegs"]), 5)
            self.assertEqual(len(t["inboundLegs"]), 5)
            self.assertEqual(sum(l["sec"] for l in t["outboundLegs"]), t["outboundSec"])
            self.assertEqual(sum(l["sec"] for l in t["inboundLegs"]), t["inboundSec"])
            self.assertEqual(t["outboundSec"] + t["inboundSec"], t["overallSec"])
        self.assertEqual(rp["teams"][0]["teamId"], "aoyama")
        self.assertEqual(rp["teams"][0]["overallTime"], "10:37:34")
        self.assertEqual(rp["teams"][8]["teamId"], "teikyo")
        self.assertTrue(rp["teams"][8]["inboundMassStart"])

    def test_topdown_live_map_defaults(self) -> None:
        hakone_geo = sync_live.load_json(sync_live.DATA_DIR / "route-geojson.json")
        self.assertIn("topdown", hakone_geo["cameras"])
        self.assertLessEqual(hakone_geo["cameras"]["topdown"]["pitch"], 25)
        self.assertEqual(hakone_geo["cameras"]["topdown"]["bearing"], 0)

        ny_geo = sync_live.load_json(sync_live.DATA_DIR / "newyear-route-geojson.json")
        self.assertIn("topdown", ny_geo["cameras"])
        self.assertLessEqual(ny_geo["cameras"]["topdown"]["pitch"], 25)
        self.assertEqual(ny_geo["cameras"]["topdown"]["bearing"], 0)

        map3d_js = (sync_live.ROOT / "js" / "map3d.js").read_text(encoding="utf-8")
        self.assertIn('this.basemap = "vector";', map3d_js)
        self.assertIn("fitTopdown(", map3d_js)
        self.assertIn("parseGapSeconds(", map3d_js)

        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        self.assertIn('basemap: "vector",', ny_js)
        self.assertIn("fitNyTopdown(", ny_js)
        self.assertIn('data-ny-cam="topdown"', ny_js)
        self.assertIn("liveTickTimer", ny_js)

        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('data-cam="topdown"', html)
        self.assertIn('id="cam-style-toggle"', html)
        self.assertIn('id="ny-live-banner"', html)
        self.assertIn('id="live-sync-strip"', html)

        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("liveTickTimer", app_js)
        self.assertIn("checkNewYearLiveBanner", app_js)

    def test_newyear_greeting_and_gun_auto_start(self) -> None:
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="ny-greet-bar"', html)
        self.assertIn('id="ny-greet-close"', html)
        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("setupNewYearGreeting", app_js)
        self.assertIn("launchNewYearConfetti", app_js)

        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        before_gun = sync_newyear.datetime.fromisoformat("2027-01-01T08:10:00+08:00")
        after_gun = sync_newyear.datetime.fromisoformat("2027-01-01T08:16:00+08:00")
        self.assertIsNone(sync_newyear.build_gun_start_payload(course, before_gun))
        gun = sync_newyear.build_gun_start_payload(course, after_gun)
        self.assertIsNotNone(gun)
        self.assertEqual(gun["mode"], "live")
        self.assertEqual(gun["source"], "gun_auto_start")
        self.assertEqual(gun["timeCst"], "08:15")

        wf = (sync_live.ROOT / ".github" / "workflows" / "sync-newyear.yml").read_text(encoding="utf-8")
        self.assertIn("schedule:", wf)
        self.assertIn("*/5 0-5 1 1 *", wf)
        self.assertIn("--auto-jaic", wf)
        self.assertNotIn("预演", wf)

    def test_live_first_controls_and_diamond_relay_pins(self) -> None:
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="sim-tools-drawer"', html)
        self.assertIn('id="sim-tools-toggle"', html)
        self.assertNotIn('id="play-sim-btn" class="btn btn-red', html)

        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn('viewMode: "live"', app_js)

        css = (sync_live.ROOT / "styles.css").read_text(encoding="utf-8")
        self.assertIn("rotate(45deg)", css)
        self.assertIn("is-zoom-hidden { display: none !important; }", css)

        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        self.assertIn('viewMode: "live"', ny_js)
        self.assertIn("rotate(45deg)", ny_js)
        self.assertIn("ml-runner-chase-dot", ny_js)
        self.assertIn("data-ny-sim-drawer", ny_js)

    def test_full_standings_and_spotlight_runners(self) -> None:
        # 1. 新年驿传 JAIC 12 队解析：standings 全量保留、topTeams 兼容前 3、签名感知第 4-10 名变化
        course_ny = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        jaic_rows = [
            (1, "34:23", 2, "ロジスティード"),
            (2, "34:24", 19, "中国電力"),
            (3, "34:25", 8, "Ｈｏｎｄａ"),
            (4, "34:28", 1, "GMOｲﾝﾀｰﾈｯﾄ"),
            (5, "34:31", 4, "ＪＲ東日本"),
            (6, "34:33", 6, "旭化成"),
            (7, "34:36", 7, "富士通"),
            (8, "34:39", 9, "ＳＵＢＡＲＵ"),
            (9, "34:41", 10, "住友電工"),
            (10, "34:44", 11, "SGﾎｰﾙﾃﾞｨﾝｸﾞｽ"),
            (11, "34:48", 15, "ヤクルト"),
            (12, "34:55", 3, "トヨタ自動車"),
        ]
        html_12 = "<table>" + "".join(
            f"<tr><td>{r}</td><td>{t}</td><td>{b}</td><td>{n}</td><td>東日本</td></tr>"
            for r, t, b, n in jaic_rows
        ) + "</table>"
        parsed_ny = sync_newyear.parse_jaic_team_standings(html_12, course_ny, leg_num=1, is_finished=False)
        self.assertEqual(len(parsed_ny["topTeams"]), 3)
        self.assertEqual(len(parsed_ny["standings"]), 12)
        self.assertEqual(parsed_ny["standings"][11]["teamId"], "toyota")
        self.assertEqual(parsed_ny["standings"][11]["gap"], "+0:32")
        self.assertEqual(parsed_ny["standings"][11]["time"], "34:55")

        parsed_ny_mod = json.loads(json.dumps(parsed_ny))
        parsed_ny_mod["standings"][5]["gap"] = "+0:15"
        self.assertNotEqual(
            sync_newyear.payload_signature(parsed_ny),
            sync_newyear.payload_signature(parsed_ny_mod),
        )

        # 新年驿传 --manual 支持超过 3 队
        with tempfile.TemporaryDirectory() as tmp:
            out_ny = Path(tmp) / "ny-live.json"
            code = sync_newyear.main([
                "--manual", "--leg", "2", "--km", "22.0", "--time-cst", "09:16",
                "--top", "logisteed,honda,jr_east,gmo,toyota",
                "--gaps", "+0:05,+0:11,+0:24,+0:48",
                "--output", str(out_ny),
            ])
            self.assertEqual(code, 0)
            saved_ny = json.loads(out_ny.read_text(encoding="utf-8"))
            self.assertEqual(len(saved_ny["topTeams"]), 3)
            self.assertEqual(len(saved_ny["standings"]), 5)
            self.assertEqual(saved_ny["standings"][4]["teamId"], "toyota")

        # 2. 箱根 parse_live_html 与 --manual 支持多校（含 12 位青山学院）
        sample_hakone = """
        <div>往路 2区 権太坂 09:41現在
          1位 早稲田大学 2位 國學院大學 +0:12 3位 中央大学 +0:20
          4位 駒澤大学 +0:32 5位 城西大学 +0:40 12位 青山学院大 +1:18
        </div>
        """
        parsed_hk = sync_live.parse_live_html(sample_hakone, self.teams, self.course, "mock://hk")
        self.assertIsNotNone(parsed_hk)
        self.assertEqual(len(parsed_hk["topTeams"]), 3)
        self.assertEqual(len(parsed_hk["standings"]), 6)
        self.assertEqual(parsed_hk["standings"][5]["teamId"], "aoyama")
        self.assertEqual(parsed_hk["standings"][5]["gap"], "+1:18")

        with tempfile.TemporaryDirectory() as tmp:
            out_hk = Path(tmp) / "live-status.json"
            code = sync_live.main([
                "--manual", "--day", "outbound", "--leg", "2", "--km", "35.5", "--time-cst", "08:42",
                "--top", "waseda,kokugakuin,chuo,komazawa,aoyama",
                "--gaps", "+0:12,+0:20,+0:32,+1:18",
                "--output", str(out_hk),
            ])
            self.assertEqual(code, 0)
            saved_hk = json.loads(out_hk.read_text(encoding="utf-8"))
            self.assertEqual(len(saved_hk["topTeams"]), 3)
            self.assertEqual(len(saved_hk["standings"]), 5)
            self.assertEqual(saved_hk["standings"][4]["teamId"], "aoyama")

        # 3. 前端实时排名榜、热门焦点池与样式 A 小胶囊断言
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        css = (sync_live.ROOT / "styles.css").read_text(encoding="utf-8")
        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        map3d_js = (sync_live.ROOT / "js" / "map3d.js").read_text(encoding="utf-8")
        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")

        self.assertIn('id="live-leaderboard"', html)
        self.assertRegex(html, r"styles\.css\?v=2027\d+[a-z]+")
        self.assertRegex(html, r"app\.js\?v=2027\d+[a-z]+")
        self.assertIn(".ml-runner-pill", css)
        self.assertIn(".chip-btn.chip-btn-live.active", css)
        self.assertIn("HAKONE_SPOTLIGHT_POOL", app_js)
        self.assertIn("buildHakoneMapRunners", app_js)
        self.assertIn("renderLiveLeaderboard", app_js)
        self.assertIn("ml-runner-pill", map3d_js)
        self.assertIn("NY_SPOTLIGHT_POOL", ny_js)
        self.assertIn("data-ny-live-lb", ny_js)
        self.assertIn("buildNyMapRunners", ny_js)
        self.assertIn("renderNyLiveLeaderboard", ny_js)
        self.assertRegex(ny_js, r"\?v=2027\d+[a-z]+")

    def test_tip_modal_live_first_rankings_and_clean_map_footer(self) -> None:
        wx_qr = sync_live.ROOT / "assets" / "tip-wechat.jpg"
        ali_qr = sync_live.ROOT / "assets" / "tip-alipay.jpg"
        self.assertTrue(wx_qr.is_file(), "缺少 assets/tip-wechat.jpg")
        self.assertTrue(ali_qr.is_file(), "缺少 assets/tip-alipay.jpg")
        self.assertGreater(wx_qr.stat().st_size, 15000)
        self.assertGreater(ali_qr.stat().st_size, 15000)

        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('id="open-tip-modal-btn"', html)
        self.assertIn('id="tip-modal"', html)
        self.assertIn('id="tip-alipay-direct-btn"', html)
        self.assertNotIn("afdian.com", html)
        self.assertIn("请站长喝杯热咖啡", html)
        self.assertIn('<button class="rank-ed-tab active" data-edition="103"', html)
        self.assertNotIn('class="sim-footnote"', html)
        self.assertIn("查看去年（第 102 回）前 10 名往复路对比", html)

        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn('rankEdition: "103"', app_js)
        self.assertIn("setupTipModal", app_js)

        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        self.assertNotIn('class="ny-map-footnote"', ny_js)

    def test_ui_polish_fonts_svg_nav_and_social_qr_modal(self) -> None:
        css = (sync_live.ROOT / "styles.css").read_text(encoding="utf-8")
        self.assertNotIn("Hiragino Mincho ProN", css)
        self.assertIn('"Noto Serif SC"', css)
        html = (sync_live.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn("https://fonts.googleapis.cn/css2?family=Noto+Serif+SC:wght@700", html)
        nav_block = html.split('<nav class="mobile-bottom-nav', 1)[1].split("</nav>", 1)[0]
        self.assertEqual(nav_block.count("<svg"), 6)
        self.assertIn("扫码进交流群", html)
        self.assertNotIn("扫码进伴看群", html)
        self.assertIn('id="social-qr-modal"', html)
        self.assertTrue((sync_live.ROOT / "assets" / "social-xhs-qr.jpg").is_file())
        self.assertTrue((sync_live.ROOT / "assets" / "social-douyin-qr.jpg").is_file())
        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("setupSocialQrModal", app_js)
        self.assertIn("detectHakoneAutoGunWindow", app_js)
        self.assertIn("isAutoGun", app_js)
        self.assertIn("userBrowsedLeg", app_js)
        self.assertNotIn("分钟前校准", app_js)
        ny_js = (sync_live.ROOT / "js" / "newyear.js").read_text(encoding="utf-8")
        self.assertIn("isAutoGun", ny_js)
        self.assertIn("userBrowsedLeg", ny_js)
        self.assertNotIn("分钟前校准", ny_js)

    def test_newyear_results_2027_integrity(self) -> None:
        res_path = sync_live.ROOT / "data" / "newyear-results-2027.json"
        self.assertTrue(res_path.is_file(), "缺少 data/newyear-results-2027.json")
        res = json.loads(res_path.read_text(encoding="utf-8"))
        self.assertEqual(res["edition"], 71)
        self.assertEqual(res["champion"]["name"], "GMO互联网集团")
        self.assertEqual(res["champion"]["time"], "4:47:24")
        self.assertEqual(len(res["teams"]), 37)
        self.assertEqual(len(res["sections"]), 7)
        for sec in res["sections"]:
            self.assertEqual(len(sec["results"]), 37)
        self.assertGreaterEqual(len(res["stars"]), 20)
        self.assertEqual(res["sections"][4]["results"][0]["name"], "黑田朝日")
        self.assertEqual(res["sections"][4]["results"][0]["time"], "46:13")

    def test_jaic_toyota_variants_no_collision(self) -> None:
        course = sync_newyear.load_json(sync_newyear.COURSE_PATH)
        sample_html = """
        <table>
          <tr><td>1</td><td>34:29</td><td>8</td><td>Honda</td></tr>
          <tr><td>2</td><td>34:37</td><td>14</td><td>トヨタ紡織</td></tr>
          <tr><td>3</td><td>34:52</td><td>1</td><td>GMOインターネット</td></tr>
          <tr><td>4</td><td>34:57</td><td>3</td><td>トヨタ自動車</td></tr>
          <tr><td>5</td><td>35:38</td><td>27</td><td>トヨタ自動車九州</td></tr>
          <tr><td>6</td><td>34:51</td><td>37</td><td>コモディイイダ</td></tr>
          <tr><td>7</td><td>34:54</td><td>36</td><td>NTTExCパートナーG</td></tr>
        </table>
        """
        parsed = sync_newyear.parse_jaic_team_standings(sample_html, course, leg_num=1)
        self.assertIsNotNone(parsed)
        standings = parsed["standings"]
        ids = [s["teamId"] for s in standings]
        self.assertEqual(len(ids), len(set(ids)), f"teamId 存在重复: {ids}")
        by_rank = {s["rank"]: s for s in standings}
        self.assertEqual(by_rank[2]["name"], "丰田纺织")
        self.assertNotEqual(by_rank[2]["teamId"], "toyota")
        self.assertEqual(by_rank[4]["teamId"], "toyota")
        self.assertEqual(by_rank[4]["name"], "丰田汽车")
        self.assertEqual(by_rank[5]["name"], "丰田九州")
        self.assertNotEqual(by_rank[5]["teamId"], "toyota")
        self.assertEqual(by_rank[6]["name"], "Comodi-iida")
        self.assertEqual(by_rank[7]["name"], "NTT ExC")

    def test_p0_p1_hakone_variants_no_collision(self) -> None:
        cases = [
            ("駒沢大", "komazawa"),
            ("駒沢大学", "komazawa"),
            ("駒沢", "komazawa"),
            ("東京農業大", "nodai"),
            ("学連", "kanto-gakusei"),
            ("関東学連", "kanto-gakusei"),
            ("中央学大", "chuogakuin"),
            ("中央大", "chuo"),
            ("山梨学大", "yamanashi"),
            ("山学大", "yamanashi"),
            ("日本体育大", "nittai"),
            ("日本大", "nihon"),
            ("國学院大", "kokugakuin"),
            ("大東文大", "daito"),
        ]
        for raw, expected_id in cases:
            resolved = sync_live.resolve_team(raw, self.alias_index)
            self.assertIsNotNone(resolved, f"无法匹配别名: {raw}")
            self.assertEqual(resolved["id"], expected_id, f"{raw} 误配为 {resolved['id']}")

    def test_p0_parse_live_html_rejects_static_and_stale(self) -> None:
        # 赛前静态出赛名单（含学校名与区间，但无显式 1位/2位 和实时时间）
        static_entries = "<div>第103回箱根駅伝 往路 1区 大手町 早稲田大学 青山学院大学 駒沢大学</div>"
        self.assertIsNone(sync_live.parse_live_html(static_entries, self.teams, self.course))

        # 预选赛页面（含 1位/2位 和时间，但不含往路/復路）
        qual_page = "<div>箱根駅伝 予選会 1区 10:00現在 1位 東洋大学 2位 中央学院大学 +0:10</div>"
        self.assertIsNone(sync_live.parse_live_html(qual_page, self.teams, self.course))

        # 第 102 回旧闻页面
        stale_page = "<div>第102回箱根駅伝 往路 2区 権太坂 09:41現在 1位 城西大学 2位 早稲田大学 +0:12</div>"
        self.assertIsNone(sync_live.parse_live_html(stale_page, self.teams, self.course))

        # 有 1位 2位 但缺明确实时时间戳
        no_time = "<div>第103回箱根駅伝 往路 2区 権太坂 1位 早稲田大学 2位 國學院大學 +0:16</div>"
        self.assertIsNone(sync_live.parse_live_html(no_time, self.teams, self.course))

        # 只有 2位 没有 1位
        no_rank1 = "<div>第103回箱根駅伝 往路 2区 権太坂 09:41現在 2位 早稲田大学 3位 青山学院大</div>"
        self.assertIsNone(sync_live.parse_live_html(no_rank1, self.teams, self.course))

    def test_p0_backward_guard_and_workflow_safety(self) -> None:
        self.assertTrue(
            sync_live.should_skip_backward_update(
                {"day": "outbound", "mode": "live", "km": 40.0},
                {"day": "outbound", "mode": "live", "km": 21.3},
            )[0]
        )
        self.assertTrue(
            sync_live.should_skip_backward_update(
                {"day": "outbound", "mode": "finished", "km": 107.5},
                {"day": "outbound", "mode": "live", "km": 95.0},
            )[0]
        )
        self.assertTrue(
            sync_live.should_skip_backward_update(
                {"day": "inbound", "mode": "live", "km": 12.0},
                {"day": "outbound", "mode": "live", "km": 107.5},
            )[0]
        )
        self.assertFalse(
            sync_live.should_skip_backward_update(
                {"day": "outbound", "mode": "live", "km": 21.3},
                {"day": "outbound", "mode": "live", "km": 35.5},
            )[0]
        )
        self.assertEqual(sync_live.DEFAULT_SOURCE_URLS, [])

        wf = (sync_live.ROOT / ".github" / "workflows" / "sync-live.yml").read_text(encoding="utf-8")
        self.assertNotIn("\n  schedule:\n", wf)
        self.assertIn("git pull --rebase --autostash origin main", wf)

    def test_p1_import_entries_merge_swaps_reserves_cleanly(self) -> None:
        entries = sync_live.load_json(import_entries.ENTRIES_PATH)
        athletes = sync_live.load_json(sync_live.DATA_DIR / "athletes.json")
        orig_aoyama_5 = entries["teams"]["aoyama"]["5"]["runner"]
        orig_aoyama_1 = entries["teams"]["aoyama"]["1"]["runner"]
        with tempfile.TemporaryDirectory() as tmp:
            patch_path = Path(tmp) / "changes.json"
            out_path = Path(tmp) / "entries.json"
            out_path.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
            patch_path.write_text(
                json.dumps(
                    {
                        "青学大": {"5": {"runner": "黑田然", "isChange": True, "note": "当日变更"}},
                        "駒沢大": {"1": {"runner": "桑田骏介", "isChange": True, "note": "当日变更"}},
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            code = import_entries.main([
                "--json", str(patch_path),
                "--merge",
                "--status", "changed",
                "--output", str(out_path),
            ])
            self.assertEqual(code, 0)
            merged = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(merged["teams"]["aoyama"]["5"]["runner"], "黑田然")
            self.assertTrue(merged["teams"]["aoyama"]["5"]["isChange"])
            self.assertTrue(merged["teams"]["aoyama"]["5"]["grade"])
            self.assertEqual(merged["teams"]["aoyama"]["1"]["runner"], orig_aoyama_1)
            aoyama_res_names = {r["runner"] for r in merged["reserves"]["aoyama"]}
            self.assertIn(orig_aoyama_5, aoyama_res_names)
            self.assertNotIn("黑田然", aoyama_res_names)
            # 确认全 21 校 16 人集合与 athletes.json 严格一致
            for tid, leg_map in merged["teams"].items():
                expected = {a["name"] for a in athletes["teams"][tid]}
                actual = {leg_map[str(i)]["runner"] for i in range(1, 11)} | {r["runner"] for r in merged["reserves"][tid]}
                self.assertEqual(actual, expected, f"{tid} 换人合并后与 athletes.json 集合不一致")

    def test_p0_p1_frontend_cache_finished_and_banner_guards(self) -> None:
        app_js = (sync_live.ROOT / "app.js").read_text(encoding="utf-8")
        map3d_js = (sync_live.ROOT / "js" / "map3d.js").read_text(encoding="utf-8")
        for token in [
            "rankings.json?t=${bust}",
            "entries.json?t=${bust}",
            "isFinished",
            "往路冠军",
            "总冠军",
            "2027-01-02T06:00:00+08:00",
            "非实时 GPS",
        ]:
            self.assertIn(token, app_js, f"app.js 缺少 {token}")
        self.assertIn("isFinished", map3d_js)
        self.assertIn("finishTitle", map3d_js)

    def test_import_entries_jpname_auto_mapping(self) -> None:
        entries = sync_live.load_json(import_entries.ENTRIES_PATH)
        athletes = sync_live.load_json(sync_live.DATA_DIR / "athletes.json")
        orig_aoyama_5 = entries["teams"]["aoyama"]["5"]["runner"]
        orig_komazawa_1 = entries["teams"]["komazawa"]["1"]["runner"]
        with tempfile.TemporaryDirectory() as tmp:
            patch_path = Path(tmp) / "changes_jp.json"
            out_path = Path(tmp) / "entries.json"
            out_path.write_text(json.dumps(entries, ensure_ascii=False), encoding="utf-8")
            patch_path.write_text(
                json.dumps(
                    {
                        "青学大": {"5": {"runner": "黒田 然", "isChange": True, "note": "当日变更"}},
                        "駒沢大": {"1": {"runner": "桑田 駿介", "isChange": True, "note": "当日变更"}},
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            code = import_entries.main([
                "--json", str(patch_path),
                "--merge",
                "--status", "changed",
                "--output", str(out_path),
            ])
            self.assertEqual(code, 0)
            merged = json.loads(out_path.read_text(encoding="utf-8"))
            self.assertEqual(merged["teams"]["aoyama"]["5"]["runner"], "黑田然")
            self.assertTrue(merged["teams"]["aoyama"]["5"]["grade"])
            self.assertTrue(merged["teams"]["aoyama"]["5"]["pb"])
            self.assertIn(orig_aoyama_5, {r["runner"] for r in merged["reserves"]["aoyama"]})
            self.assertEqual(merged["teams"]["komazawa"]["1"]["runner"], "桑田骏介")
            self.assertTrue(merged["teams"]["komazawa"]["1"]["grade"])
            self.assertTrue(merged["teams"]["komazawa"]["1"]["pb"])
            self.assertIn(orig_komazawa_1, {r["runner"] for r in merged["reserves"]["komazawa"]})
            for tid, leg_map in merged["teams"].items():
                expected = {a["name"] for a in athletes["teams"][tid]}
                actual = {leg_map[str(i)]["runner"] for i in range(1, 11)} | {r["runner"] for r in merged["reserves"][tid]}
                self.assertEqual(actual, expected, f"{tid} 日文原名换人合并后与 athletes.json 集合不一致")


if __name__ == "__main__":
    unittest.main()
