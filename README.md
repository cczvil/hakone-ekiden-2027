# 2027 第103回箱根驿传中文完全观赛手册（3.0 旗舰版）

融合日本官方与头部媒体视觉语言（箱根驿传官网 `hakone-ekiden.jp` / 読売新聞 / 日テレ NTV / Sportsnavi），并致敬开源 3D 地图项目 `nagix/hakone-ekiden`。规划子域名：`hakone.zwtravel.lol`。

## 核心亮点

- **全屏主视觉与实时倒计时**：大手町清晨起跑视觉大片 + 悬浮红白田字格方印导航 + 每秒跳动磨砂倒计时方块 + 带循环跑步小人动画的鲜红主按钮。
- **日テレ风深炭竖排绶带横廊**：横向滑动展示 21 校竖排校名彩色绶带牌。
- **3D 真实地形 + 和风手绘双引擎地图**：
  - 默认引擎采用免 Key 的 **MapLibre GL JS + OpenFreeMap 矢量底图 + Terrarium 3D DEM 地形** + 国道 1 号/134 号真实经纬度路线（`data/route-geojson.json`），内置 4 个 3D 电影级镜头视角；
  - 若遇无 WebGL 或弱网环境，自动无缝降级至内置高清和风 SVG 地图。
- **21 校定制背心 + 短裤 + 竖排汉字绶带图鉴**（`js/uniforms.js`）：逐校还原背心、胸前徽章/字母、短裤与竖排绶带细节；支持点击滑出深度档案抽屉与 10 区间对阵矩阵（12/29 后可用 `scripts/import_entries.py` 一键导入）。
- **Sportsnavi 金色富士山横幅 + 读卖风 99–102 回历代优胜金牌表 + 动态排名走势回放**。
- **中国观众攻略**：赖床党必蹲 3 大黄金时段、一键导出 `.ics` 手机日历（北京时间）、云观赛/现场避坑与高频词典。

## 本地预览与测试

```bash
cd Projects/hakone-ekiden-2027
python3 -m unittest discover -s scripts -v
python3 -m http.server 8765
# 访问 http://127.0.0.1:8765（支持 #overview/#map/#rankings/#teams/#guide、?admin=1、?poster=1）
```
