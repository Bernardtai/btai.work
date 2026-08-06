# Study: Cloudflare Geo 與「執行位置」

## 為何重要

把 `request.cf.country`、`colo`、Smart Placement、Data Localization、KV jurisdiction 混為一談，會設計出「以為放到 US colo 就變 US eligible」的違法／違約捷徑。原文與本拆分方案的核心就是：**四維正交**。

## 內部閱讀

1. 上層 `../02-target-scheme.md` §4 四維表  
2. `tasks/plan-worker-geo-availability.md` §執行真相（CF country 每請求計算）  
3. `worker/src/planner/worker-context.ts` — `execution_region` vs「Browser country NEVER used」  
4. `worker/src/providers/health.ts` — health key 含 `execution_region`  
5. `wrangler.jsonc` — 確認無 Placement 語意可當資格  
6. 原文 §2.1（完整稿）

## 外部一手來源

| 主題 | URL |
|------|-----|
| `request.cf`（country、colo 等） | https://developers.cloudflare.com/workers/runtime-apis/request/ |
| Workers Placement／Smart Placement | https://developers.cloudflare.com/workers/configuration/placement/ |
| Data Localization for Workers | https://developers.cloudflare.com/data-localization/how-to/workers/ |
| KV data location | https://developers.cloudflare.com/kv/reference/data-location/ |

## 動手驗證

1. 在本地 `wrangler dev` 印出（僅開發）`request.cf` 有無 `country`；對照 production 預期。  
2. 說明為何 **不該**信任瀏覽器自行送的 `CF-IPCountry` 當 production 唯一真相。  
3. 寫四格表：某請求 `country=TW`、`colo=LAX` 時，對 user eligibility／processing region／residency 各能推論什麼、不能推論什麼。

## 讀完應能回答

1. `execution_region: 'worker-egress'` 今天代表什麼？它是不是 ISO country？  
2. Regional Services 是否涵蓋 Queue／Cron／outgoing subrequests？  
3. 為什麼「把 Worker 放到美國」不能解決 OpenAI supported-countries？  
4. 產品是否應永久儲存用戶 country？建議是什麼？
