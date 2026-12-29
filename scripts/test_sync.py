import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sync_live  # noqa: E402
import import_entries  # noqa: E402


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
        self.assertEqual(entries["status"], "published")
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

            self.assertEqual(
                sync_live.main(["--update-rankings", "--relay", "6", "--order", "waseda", "--rankings-output", str(rank_out)]),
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


if __name__ == "__main__":
    unittest.main()
