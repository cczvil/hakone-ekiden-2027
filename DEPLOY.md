# 零额外费用上线指引（Cloudflare Pages + GitHub Actions）

已选定方案：**Cloudflare Pages + GitHub Actions**（复用已有 Porkbun 域名 `zwtravel.lol`，不额外花钱，不占用 `trek.zwtravel.lol` VPS 资源）。**当前保持本地就绪，等你通知后再执行公网推送与绑定。**

## 上线步骤

1. 在 GitHub 新建仓库（如 `hakone-ekiden-2027`），仅将 `Projects/hakone-ekiden-2027/` 目录内文件推送进去（不要在 Caocangku vault 根目录执行 `git init`）。
2. Cloudflare → Workers & Pages → Create → Pages → Connect to Git → 选择该仓库：
   - Build command：留空
   - Build output directory：`/`
3. 在 Cloudflare Pages → Custom domains 绑定 `hakone.zwtravel.lol`。
4. 在 **Porkbun** DNS 管理中为 `zwtravel.lol` 新增一条记录：
   - Type：`CNAME`
   - Host：`hakone`
   - Answer：Cloudflare 分配的 `*.pages.dev` 地址
5. 比赛日：`.github/workflows/sync-live.yml` 定时抓取并更新 `data/live-status.json`；需要兜底时可在 GitHub App → Actions 手动填表校准。

## 赛前更新清单（北京时间）

- **12 月 29 日**：官方公布区间名单后，运行 `python3 scripts/import_entries.py --csv ... --status published` 刷新 `data/entries.json`。
- **1 月 2–3 日 05:50**：核对「当日变更」并运行 `--merge --status changed`。
- **1 月 2–3 日 07:00–12:25**：直播期间自动抓取 + 手机 `?admin=1` / GitHub Actions 手动校准兜底。

*(备用方案：如未来想迁回 Google Cloud VPS，可使用 `deploy/Dockerfile` 和 `deploy/Caddyfile.hakone`，Dockerfile 已包含完整 `data/` 目录。)*
