# btai.work Credit 定價、動態 Worker 標準價與控制規格

## 文件狀態

- 文件版本：v1.1
- 更新日期：2026-07-24
- 狀態：MVP 定價單一真相來源
- 適用範圍：Stripe Credits、官方 Base Worker、私人 Custom Worker、模型路由、Quote、Reserve、Settle、管理控制及工作台報價 UI
- 關聯架構：`docs/btai_work_tech_stack_architecture.md`
- Base Worker 詳細目錄：`docs/btai_work_base_worker_catalog_and_credit_standard.md`

---

## 一、重新規劃後的核心決定

### 1.1 用戶購買能力，不是購買模型

btai.work 不應為每個模型建立一套用戶價格。

正式關係：

`Base Worker／Custom Worker Version → Price Profile → Capability + Quality Tier → Model Route`

- Base Worker：官方製作、可直接使用及可複製的唯讀角色模板。
- Custom Worker：用戶由 Base Worker 複製後修改的私人版本；不直接公開出售。
- Price Profile：用戶支付的固定標準費率。
- Capability：Text、Coding、Image、Video、Speech、OCR、Web Research 等能力。
- Quality Tier：Standard／Advanced 等用戶可理解的品質級別。
- Model Route：server-side 的模型槽位、primary／fallback、成本及健康狀態。

Worker 永遠引用 `price_profile_key`，不直接引用售價或 provider cost。

模型數量不等於 Worker 數量。一個模型可支援多個角色，一個角色也可有 Standard／Advanced 版本；新增官方 Base Worker 必須先證明它有清楚角色、輸入／輸出 contract、驗證流程及可成立的 Credit Profile，而不是每加入一個 model 就機械式複製一張 Worker Card。

模型可以替換，但只有成本不超過 Price Profile ceiling 才可啟用。這樣可同時做到：

- 用戶價穩定；
- UI 不因換模型而改；
- Crew 不需要重新定價；
- fallback 不會令平台虧損；
- Admin 可快速停用昂貴或故障模型。

### 1.2 用戶只理解四件事

工作台只要求用戶選：

1. 要做甚麼；
2. 要處理多少內容；
3. 要輸出多少／多長；
4. 要普通還是高階品質。

用戶不需要理解：

- provider USD 單價；
- input／output 成本差；
- UTF-8 bytes；
- model fallback；
- Stripe fee；
- 內部 3× margin 公式。

Quote Card 將所有複雜計量轉成一個「預計 Credits」及一個「最高預留 Credits」。

### 1.3 動態不等於不可預測

動態 Worker 價格是按用量變動，不是任意改價：

- Text：按已偵測 input blocks + 用戶選擇 output cap。
- Image：按輸出張數。
- Image Edit：按修改後輸出張數。
- Video：按 5 秒輸出 blocks。
- Speech：按輸入文字大小。
- OCR：按頁數及 detail。
- Crew：所有 Worker 標準價相加。

相同設定、相同 Price Book version 必須得到相同 Quote。

---

## 二、Stripe Credit 產品

以下四個 Stripe Price 已核實為 active 及 USD：

| Product Key | Stripe 類型 | 售價 | 發放 Credits | 到期規則 |
|---|---|---:|---:|---|
| `starter` | Monthly | USD 9.90 | 1,000,000／月 | Billing cycle 結束 |
| `pro` | Monthly | USD 29.90 | 5,000,000／月 | Billing cycle 結束 |
| `expert` | Monthly | USD 99.00 | 20,000,000／月 | Billing cycle 結束 |
| `topup_1m` | One-time | USD 12.00 | 1,000,000 | 永不失效 |

正式規則：

- Stripe 產品名稱及 description 使用 `Credits`，不再使用 `Token`。
- Subscription Credits 每期發放，不 rollover。
- Top-up Credits 永不失效。
- 消耗順序：所有有期限 Credits 按最早到期日優先，永不失效的 Top-up 最後使用。
- Promotional Credits 不可提現及不可產生 Creator cash earning。
- 客戶端只傳 Product Key；Server 對照 Stripe Price allowlist。
- Credit 數量只由 Stripe webhook 發放，Browser redirect 不可入帳。

---

## 三、平台不虧損底線

### 3.1 最差產品是 Expert

Expert 每 Credit 售價最低，因此所有 Worker Rate 必須以 Expert 驗證。

保守計入：

- 國際卡 3.9% + USD 0.30；
- Stripe Billing 0.7%；
- 淨收入再保留 10% 作退款、chargeback、匯率及供應商調價 reserve；
- 稅項由 Checkout 另加，不由 USD 標價吸收。

Expert 經上述扣除後，每 1M Credits 的保守淨值約為 USD 4.2366。

### 3.2 3× 內部換算

內部正式常數：

> 每 USD 1.00 最大 provider cost，最少收取 720,000 Credits。

在 Expert 最壞情況：

- 720,000 Credits 的保守淨收入約 USD 3.05；
- provider cost 為 USD 1.00；
- provider 成本前 gross margin 約 67%；
- 仍有空間支付 Cloudflare、客服及平台營運。

這個 720,000 常數只供 Pricing Service、Admin 及測試使用，不顯示給普通用戶。

### 3.3 固定價不代表無上限承擔

每個 Price Profile 都有 provider cost ceiling：

`Cost ceiling = Standard Credits ÷ 720,000`

新模型只有在以下條件全部通過才可取代舊模型：

- 計費單位可正規化；
- 最壞成本低於 ceiling；
- 最大 input／output 可在 Quote 前確定；
- primary 及 fallback 都通過 margin test；
- provider 失敗及重試政策已定義。

模型超出 ceiling 時：

- 不自動提高已存在的 Worker 價格；
- 不偷偷減少用戶輸出；
- 不由平台吸收；
- route 保持 disabled；
- 如確實需要，另建新的 High-End Price Profile。

---

## 四、Price Profile 與 Model Route 分離

### 4.1 Price Profile

每個 Price Profile 保存：

- `price_profile_key`；
- capability；
- 用戶顯示名稱；
- normalized billing unit；
- input Credit rate；
- output Credit rate；
- minimum charge；
- 支援的 input caps；
- 支援的 output caps；
- provider cost ceiling；
- allowed quality tiers；
- rounding rule；
- active price book version。

### 4.2 Model Route

每個 Model Route 保存：

- capability；
- quality tier；
- primary model；
- fallback model；
- provider 原幣及單價；
- normalized USD cost；
- context／output limits；
- 支援解析度、秒數及 batch；
- health status；
- ceiling test result；
- effective time；
- kill switch。

### 4.3 Worker

每個 Worker 只保存：

- Worker ID、owner type（official／user）及 base worker ID；
- 標題、功能描述、標籤及角色；
- default price profile；
- allowed upgrade profiles；
- default input cap；
- default output cap；
- 可選的 input／output schema（格式、尺寸、解析度、數量、時長等）；
- Prompt version；
- Self-Verification Policy；
- visibility（官方 Base Worker 為 public template；Custom Worker 預設 private）。

Base Worker 是唯讀模板。用戶可複製後覆寫 Prompt、標題、描述、標籤及允許範圍內的輸入／輸出設定，儲存為自己的 immutable Custom Worker version。Custom Worker 不可單獨放到 Marketplace，但可被封裝進 immutable Crew version 出售；買家只取得執行授權及可公開的 contract，不取得作者的隱藏 Prompt。

因此換模型不需要修改 Worker 或 Crew；Task 執行時由 capability、quality tier 及有效 Price Book 解出 Model Route。

---

## 五、已確認 Model Route

| Capability | Primary | Fallback | 對應 Price Profile |
|---|---|---|---|
| Fast Text | `deepseek-ai/DeepSeek-V4-Flash` | 無高價 fallback | `text_fast` |
| Advanced Text | `deepseek-ai/DeepSeek-V4-Pro` | Flash 可作降級 fallback | `text_advanced` |
| Coding | `moonshotai/Kimi-K2.7-Code` | `Qwen/Qwen3-Coder-30B-A3B-Instruct` | `coding_standard` |
| Text → Image | `Qwen/Qwen-Image` | `Kwai-Kolors/Kolors` | `image_generate` |
| Image → Image | `Qwen/Qwen-Image-Edit-2509` | `Qwen/Qwen-Image-Edit` | `image_edit` |
| Image → Video | `Wan-AI/Wan2.2-I2V-A14B` | 無同能力 fallback | `video_5s` |
| Text → Video | `Wan-AI/Wan2.2-T2V-A14B` | 無同能力 fallback | `video_5s` |
| Text → Speech | `fnlp/MOSS-TTSD-v0.5` | `FunAudioLLM/CosyVoice2-0.5B` | `speech_standard` |
| OCR | `deepseek-ai/DeepSeek-OCR` | `PaddlePaddle/PaddleOCR-VL-1.5` | `ocr_page` |

重要修正：

- I2V 與 T2V 是兩個不同 capability，不是彼此 fallback。
- 現有 `.env` 把 I2V 放在 `TEXT_TO_VIDEO` 名稱下，實作時應拆成兩個環境設定。
- 現有變數使用 `FAILBACK` 拼字；新設定統一改為 `FALLBACK`，舊名稱只作一次性 migration alias。
- Fast Text 不可自動 fallback 到昂貴 V4-Pro，否則低價 Profile 會虧損。
- 用戶要求高階品質時，Quote 改用 `text_advanced`，而不是執行中偷偷升級。
- Nano Banana、Image 2、SeedDance 2.0、Firecrawl 等尚未出現在目前 `.env` 的模型或服務只列作 planned route；在 provider、正式 model ID、價格、配額及 ceiling test 完成前不得標示為可用。

---

## 六、Text Worker 的簡單動態計價

### 6.1 使用 1K Blocks

文字輸入及輸出均以 1,000 model tokens 為一個 billing block，任何不足一個 block 都向上取整。

用戶不需要手動輸入 token：

- Prompt 及上載文件完成預處理後，系統自動偵測 input blocks。
- 用戶只選 output size。
- Quote 以 output cap 預留。
- 完成後按實際 output blocks settle。

### 6.2 三個文字 Price Profiles

| Price Profile | 用途 | 每 1K Input | 每 1K Output | Minimum | 模型策略 |
|---|---|---:|---:|---:|---|
| `text_fast` | 一般文案、摘要、分類、改寫 | 100 | 210 | 500 | V4-Flash；故障時暫停／退款 |
| `text_advanced` | 指揮官、研究、推理、長文、高階質檢 | 1,300 | 2,600 | 2,000 | V4-Pro；可降級至 Flash |
| `coding_standard` | Coding、資料處理、JSON／結構化輸出 | 650 | 2,800 | 2,000 | Kimi Code／Qwen Coder |

Fast 與 Advanced 是兩個固定價 Profile，不在執行中互相切換。

### 6.3 Input Size

系統在用戶上載內容後自動計算，不要求用戶估計：

| UI 名稱 | Input Cap | 適用情境 |
|---|---:|---|
| Compact | 4K | 短 Prompt、單段文字 |
| Standard | 16K | 一般文章、簡短文件 |
| Large | 64K | 長文件、研究資料 |
| X-Large | 256K | 多份文件、長內容 |
| Max | 1M | 只限支援模型及高階 Worker |

實際 input 超過目前 cap 時，工作台只顯示：

> 內容需要 Large Context。Input 上限將由 16K 調整到 64K，最高預留會同步更新。

用戶可刪除文件、縮短內容或接受新 Quote。

### 6.4 Output Size

| UI 名稱 | Output Cap | 大約用途 |
|---|---:|---|
| Short | 1K | 摘要、短文、標題 |
| Standard | 2K | 一般文章、分析 |
| Long | 4K | 長文、完整報告、較長程式 |
| Extended | 8K | 深度報告、大型程式輸出 |
| Custom | Worker 限制內 | 只放在進階設定 |

預設使用 Standard；故事作家、報告及 Coding 可預設 Long。

### 6.5 Text Quote

標準計算：

`Text Credits = max（Minimum，Input blocks × Input rate + Output cap blocks × Output rate）`

例子：

| Worker | Profile | Input | Output Cap | 最高預留 |
|---|---|---:|---:|---:|
| 文案筆手 | Fast | 8K | 2K | 1,220 Credits |
| 故事作家 | Fast | 8K | 4K | 1,640 Credits |
| 指揮官 | Advanced | 8K | 4K | 20,800 Credits |
| Coding Worker | Coding | 16K | 4K | 21,600 Credits |
| 質檢員 | Fast | 4K | 1K | 610 Credits |

如果故事作家實際只輸出 2.3K：

- 預留按 4K；
- 實際 output 向上計 3 blocks；
- 未使用的 1 block 自動 release。

### 6.6 高階切換

支援升級的 Text Worker 顯示：

- Standard：速度快、適合一般任務；
- High-End：較強推理及長內容。

切換 High-End 的實際行為：

- `text_fast` 改為 `text_advanced`；
- input／output caps 保持用戶選擇；
- Quote 即時按 Advanced Rate 更新；
- 用戶再次確認才可開始；
- Task 執行中不能偷偷升級。

---

## 七、Media Worker 標準價

### 7.1 圖片生成

| Profile | 標準價 | 計量 | Cost ceiling |
|---|---:|---|---:|
| `image_generate` | 15,000 Credits | 每張 output image | USD 0.02083／張 |

規則：

- 1–4 張，按輸出張數相乘。
- 支援比例之間同價，因目前 provider 按張收費。
- 解析度沒有 provider 差價時，不製造「高清加價」。
- Prompt Writer 是另一個 Text Worker，只有真的使用才另計。

### 7.2 圖片修改

| Profile | 標準價 | 計量 | Cost ceiling |
|---|---:|---|---:|
| `image_edit` | 30,000 Credits | 每張 edited output | USD 0.04167／張 |

規則：

- Input image 不另收圖片費。
- 每個新 output 計一次。
- 純 crop、resize、format conversion 在本機完成，不收 AI Credit。

### 7.3 影片

| Profile | 標準價 | 計量 | Cost ceiling |
|---|---:|---|---:|
| `video_5s` | 210,000 Credits | 每個 5 秒 output | USD 0.29167／output |

規則：

- Text → Video 及 Image → Video 使用相同標準費率。
- 5 秒 = 210,000。
- 10 秒 = 420,000。
- 15 秒 = 630,000。
- 6–10 秒仍需要兩個 provider outputs，因此按 10 秒計。
- 480P／720P 在 provider 同價時保持同價。
- Director、Prompt、字幕或 AI 質檢是獨立 Worker。
- 本機影片拼接不重複收 AI Credit。

### 7.4 語音

| Profile | 標準價 | 計量 | Cost ceiling |
|---|---:|---|---:|
| `speech_standard` | 5,200 Credits | 每 1K UTF-8 bytes | USD 7.2222／M bytes |

UI 顯示字數，不顯示 bytes：

- 英文約 1 byte／character；
- 中文通常約 3 bytes／漢字；
- 1,000 中文字預計約 15,600 Credits；
- Quote 仍按實際 UTF-8 bytes；
- 每不足 1K bytes 向上計一個 block。

語速不改 provider input bytes，因此不因音訊分鐘數再次加價。

### 7.5 OCR

| Profile | 標準價 | 計量 | Cost ceiling |
|---|---:|---|---:|
| `ocr_page` | 25,000 Credits | 每頁 | USD 0.03472／頁 |

規則：

- PDF 按頁數。
- `low`／`high` detail 由 Model Route 正規化。
- High detail 若超過每頁 ceiling，必須另建 `ocr_high` Profile，不能由平台吸收。
- OCR 後再摘要，摘要是另一個 Text Worker。

### 7.6 Deterministic Utility Worker

不呼叫 AI provider 的確定性步驟使用 `utility_included`：

| Worker | Profile | AI Credits |
|---|---|---:|
| PDF／文件編譯師 | `utility_included` | 0 |
| 影片片段拼接 | `utility_included` | 0 |
| 格式轉換 | `utility_included` | 0 |
| 字幕檔輸出 | `utility_included` | 0 |
| 本機 crop／resize | `utility_included` | 0 |

這些成本由訂閱及 AI Worker 毛利覆蓋。若日後出現大量運算或儲存成本，應另建清楚的 `compute_export` Profile，不能假裝成 model token 收費。

---

## 八、Worker 標準價目錄

### 8.1 Worker 不自行發明價格

| 官方 Base Worker | Route Tier | Default Profile | Default Input | Default Output | 可調整 |
|---|---|---|---:|---:|---|
| 指揮官 | Advanced Text | `text_advanced` | 16K | 4K | Context／output cap |
| 文案筆手 | Fast Text | `text_fast` | 8K | 2K | 語氣／長度；可升 Advanced |
| 作家 | Fast Text | `text_fast` | 16K | 4K | 文體／長度；可升 Advanced |
| 研究員 | Advanced Text | `text_advanced` | 64K | 4K | 搜尋深度／引用格式 |
| 數據分析師 | Advanced Text | `text_advanced` | 64K | 4K | 報告格式／output cap |
| 程式開發員 | Coding | `coding_standard` | 16K | 4K | Context／output cap |
| Prompt 導演 | Fast Text | `text_fast` | 4K | 2K | 目標媒體／語氣 |
| 平面設計師 | Standard Image | `image_generate` | Prompt／reference | 1 image | JPG／PNG／WebP、尺寸、比例、1–4 張 |
| 圖片修圖師 | Image Edit | `image_edit` | 1 image + prompt | 1 image | 格式、尺寸、多輸出 |
| 視頻導演 | Advanced Text | `text_advanced` | Brief／assets | Shot plan JSON | 鏡頭數／時長／風格 |
| 視頻生成師（文字） | Standard Video | `video_5s` | Prompt | 5 seconds | 5／10／15 秒、比例、解析度 |
| 動畫師（圖片） | Standard Video | `video_5s` | 1 image + prompt | 5 seconds | 5／10／15 秒、比例、解析度 |
| 配音員 | Speech | `speech_standard` | Text | Audio | 聲線／語速／audio format |
| OCR 文件處理員 | OCR | `ocr_page` | PDF／image | Structured text | detail／語言／輸出格式 |
| 質檢員 | Fast Text | `text_fast` | Artifact + contract | Verification JSON | 可升 Advanced |
| 文件編譯師 | Utility | `utility_included` | Files | 1 artifact | PDF／DOCX／Markdown |
| 影片剪接師 | Utility | `utility_included` | Clips | 1 artifact | Container／resolution |

3D 設計師、Web 爬蟲師、高級平面設計師及高級動畫師保留為 planned Base Worker；必須待 3D model／artifact provider、Firecrawl 類搜尋服務、Nano Banana／Image 2、SeedDance 2.0 的正式 route 與成本完成驗證後才啟用。完整 active／planned 清單及每個 Worker 的 Self-Verification Loop 見 Base Worker 詳細目錄。

新增 Worker 時只可：

- 選擇現有 Price Profile；或
- 經 Admin margin test 建立新 Profile。

不能把 Credit 數字直接寫在 Worker Prompt 或前端組件。

每個 Worker Card 顯示標題、功能描述、標籤、輸入／輸出格式、品質級別及 Credit Quote；官方 Worker 不顯示社區星級。評分、作品展示、流程基本 Credits、公開調用次數及系統內部品質分數只屬於 Crew。

### 8.2 Worker Card 顯示

Worker Card 只顯示：

> 故事作家  
> Standard · Input 已偵測 8K · Output 最多 4K  
> 預計最高 1,640 Credits  
> [輸出長度：Long] [升級 High-End]

展開「價格詳情」才顯示：

- Input 8 blocks；
- Output cap 4 blocks；
- 使用 `text_fast` Rate；
- 未使用 output 會退回。

不顯示 provider USD 或模型成本。

---

## 九、Crew 動態報價

### 9.1 Crew Price

`Crew Quote = 所有 Worker Quote + Marketplace License Fee`

每個 Worker 已包含 3× 成本保護，Crew 總價不能再乘一次。

Marketplace Crew listing 額外保存及顯示：

- 代表作品／輸出預覽；
- 以預設輸入計算的流程基本 Credits，並註明「實際按輸入及設定重新報價」；
- 完成 Task 後才可提交的社區評分及評分數；
- 成功調用次數；
- 作者、Crew version、更新日期及 license fee。

系統另計算不公開、不可由作者修改的 `crew_quality_score`，綜合成功率、驗證通過率、重試率、退款率、近期性及可信評分，用於指揮官排序及向用戶推薦 Crew。此內部分數不是 Base Worker 的社區評分。

### 9.2 互動例子：10 秒產品廣告

用戶輸入：

> 用這張產品相片製作 10 秒、9:16、720P 廣告，配一段廣東話旁白。

Quote：

| Step | 設定 | 最高 Credits |
|---|---|---:|
| 指揮官 | Advanced；8K input；2K output | 15,600 |
| Image → Video | 2 × 5 秒 | 420,000 |
| 旁白文案 | Fast；4K input；1K output | 610 |
| 語音 | 約 300 中文字；向上計 1K bytes | 5,200 |
| 質檢員 | Fast；4K input；1K output | 610 |
| 最高預留 |  | 442,020 Credits |

工作台不展示公式，只顯示：

> 產出：10 秒直向 720P 影片 + 廣東話旁白  
> 預計：438K Credits  
> 最高預留：442.1K Credits  
> 完成後只扣實際 Text／Speech 用量  
> [開始製作] [查看 5 個 Worker]

### 9.3 修改設定時即時更新

- 10 秒改 5 秒：減少一個 Video block，立即減 210,000。
- 刪除旁白：移除文案及 Speech Worker。
- Standard 改 High-End：只更新被升級的 Text Worker。
- 圖片輸出由 1 張改 4 張：15,000 改為 60,000。
- Input 文件變大：系統重新偵測 blocks，再更新 Quote。

---

## 十、工作台 UI

### 10.1 預設只顯示簡單模式

主工作台：

1. 一個主要輸入框；
2. 上載檔案；
3. 四個產出類型：文字、圖片、影片、語音；
4. 系統按需要詢問最少選項；
5. 一張 sticky Quote Card。

Quote Card：

> 目前餘額：1.2M Credits  
> 預計使用：1.6K  
> 最高預留：1.7K  
> Output：Long（最多 4K）  
> [開始工作] [調整] [查看詳情]

### 10.2 Text 調整 Drawer

只提供：

- 品質：Standard／High-End；
- Output：Short／Standard／Long／Extended；
- Context：Auto；
- 一個「進階」展開按鈕。

Auto Context 是預設。系統已知道 input 大小，不應要求普通用戶選 16K／64K。

### 10.3 Media 調整 Drawer

圖片：

- 生成／修改；
- 張數；
- 比例。

影片：

- 文字／圖片來源；
- 5／10／15 秒；
- 480P／720P；
- 比例。

語音：

- 聲線；
- 語言；
- 文字。

所有選項旁即時更新 Quote，不需要「重新計算」按鈕。

### 10.4 手機、iPad、Desktop

- 手機：Quote Card 固定底部；設定用 Bottom Sheet。
- iPad：設定及 Quote 在可收合右欄。
- Desktop：右欄常駐，但進階計算預設收起。
- 三者使用同一 Quote API 及同一顯示資料。

---

## 十一、Quote、Reserve 與 Settle

### 11.1 Quote

Quote 保存：

- price book version；
- Worker／Crew version；
- price profile；
- input blocks；
- output cap；
- media units；
- estimated Credits；
- maximum Credits；
- expires at；
- capability availability。

Quote 有效 5 分鐘，不扣款。

### 11.2 Reserve

用戶確認後：

- D1 原子地把 maximum Credits 從 available 移到 reserved；
- Quote 標記 consumed；
- 建立 Task；
- transaction 成功後才送 Queue。

### 11.3 Settle

- Text 按實際 input／output blocks；
- Speech 按實際 UTF-8 bytes；
- Image／Video 按已提交並產生成本的 outputs；
- 未使用 reserved 自動 release；
- 不可超過 maximum；
- 可能超支時停止下一步並重新 Quote；
- Wallet 不可變成負數。

### 11.4 失敗

- Provider 未收費：全部 release。
- Provider 已收費但無有效輸出：平台 reserve 最多承擔一次。
- 用戶要求再生成：新 Quote。
- 用戶輸入違規：按 provider 是否已產生成本處理。
- Queue duplicate：不可重複 provider call 或 capture。

---

## 十二、Pricing Admin Control

### 12.1 Admin 可控制

- Price Book Draft／Active version；
- Price Profiles；
- Model Routes；
- Provider rates 及匯率；
- Context／output caps；
- capability kill switch；
- primary／fallback health；
- 3× margin test；
- Stripe plan floor；
- Promotional Credit 限制；
- 每日 spend cap。

### 12.2 換模型流程

1. 建立 Draft Model Route。
2. 輸入 provider 原始價格及單位。
3. 正規化至 Price Profile unit。
4. 對 primary／fallback 跑 cost ceiling test。
5. 對 Starter／Pro／Expert／Top-up 跑 margin test。
6. 執行固定 calibration suite，保存估算量、provider 實際 usage、實際 Credits 及誤差。
7. 為首次正式執行前的 Quote 設定保守估算係數及最大預留。
8. 通過後設定生效時間。
9. 只影響生效後建立的新 Quote。
10. 保留舊 Route、校準結果及 Price Book 作歷史對帳。

「首次執行」後才可取得 provider 實際 usage；它用於改善之後的估算，不可倒過來當作首次 Quote。文字模型優先以 provider tokenizer／本機 tokenizer 估算，未知模型使用 calibration suite 的 p95 誤差加 safety buffer。Media 則按張、秒、頁或 provider 固定單位估算。前台始終只顯示 Credits：

- 執行前：預計 Credits、最高預留 Credits；
- 執行後：實際消耗 Credits、釋放 Credits；
- 內部：原始 token／張／秒／頁、provider cost、估算誤差。

### 12.3 自動保護

以下情況 fail closed：

- provider price 不存在；
- unit 無法正規化；
- model cost 超過 ceiling；
- fallback 未測試；
- price book 過期；
- provider 回傳 usage 與預期單位不符；
- Expert plan 低於 3×；
- 每日對帳差異超過門檻。

---

## 十三、資料責任

### 13.1 單一真相來源

| 資料 | 權威來源 |
|---|---|
| Stripe 售價及幣種 | Stripe active Price allowlist |
| Subscription／Top-up Credit 數量 | btai.work Billing Product config |
| 用戶標準價 | Versioned Price Profile |
| 模型選擇 | Model Route |
| Provider 成本 | Versioned Provider Rate |
| Quote | D1 quotes |
| Reserve／Capture／Release | D1 immutable ledger |
| 實際 usage | Task Step + provider response |

### 13.2 禁止事項

- 前端硬編 Credit 價格；
- Worker 自行保存模型 ID 及價格；
- Crew 複製 Price Profile 數字；
- 用 KV 作 Wallet 權威來源；
- 直接修改 Wallet balance；
- 執行中切換到超出 ceiling 的 fallback；
- 使用平均成本代替最壞成本報價；
- 把 Promotional Credit 當作現金收入。

---

## 十四、Golden Test Cases

Pricing Calculator 上線前至少固定以下測試：

| Case | 預期最高 Credits |
|---|---:|
| Fast Text：4K input、1K output | 610 |
| Fast Text：8K input、4K output | 1,640 |
| Advanced Text：8K input、4K output | 20,800 |
| Coding：16K input、4K output | 21,600 |
| 1 張生成圖片 | 15,000 |
| 4 張生成圖片 | 60,000 |
| 1 張圖片修改 | 30,000 |
| 5 秒影片 | 210,000 |
| 10 秒影片 | 420,000 |
| 1K UTF-8 bytes 語音 | 5,200 |
| 1 頁 OCR | 25,000 |

每個 Case 都要在四個 Stripe 產品下驗證：

- Expert 最差淨收入仍至少 3× provider cost；
- 其他產品不能低於 Expert；
- Quote 重播結果相同；
- Price Book version 改變後舊 Quote 不改；
- rounding 只向上，不使用浮點 Credit。

---

## 十五、MVP 實作順序

1. 建立 Price Profile schema。
2. 建立 Model Route 及 Provider Rate schema。
3. 寫固定 Golden Tests。
4. 實作 Text blocks calculator。
5. 實作 Image／Video／Speech／OCR unit calculator。
6. 實作 Quote API。
7. 實作 Reserve／Settle ledger。
8. 實作簡單 Quote Card 及設定 Drawer。
9. 實作 Admin ceiling test 及 kill switch。
10. 實作每日 provider／ledger reconciliation。

第一版不做：

- 讓普通用戶直接選模型；
- 每個模型一個價；
- 即時拍賣式價格；
- 無上限 custom context；
- 執行中自動升級高階模型；
- 複雜折扣碼疊加。

---

## 十六、最終定價摘要

1. Stripe 保持 USD 9.90／1M、29.90／5M、99／20M、12／1M Top-up。
2. Expert 是成本驗證底線。
3. 內部以 720,000 Credits／USD provider cost 保證約 3× 保守淨收入。
4. Worker 引用固定 Price Profile，不引用模型售價。
5. 官方 Base Worker 是唯讀模板；私人 Custom Worker 可覆寫 Prompt 及輸入／輸出設定，並可封裝進 Crew 出售。
6. 每個 Worker 都有 versioned input／output schema 及 Self-Verification Policy。
7. Fast Text、Advanced Text、Coding 使用不同標準 Rate。
8. Input 由系統自動偵測，Output 由用戶選 1K／2K／4K／8K。
9. 圖片按張、影片按 5 秒、Speech 按 input bytes、OCR 按頁。
10. 模型可以替換，但不得超過 Profile ceiling。
11. Fast Text 不 fallback 到昂貴 Pro；High-End 必須重新 Quote。
12. 工作台只顯示預計、最高預留、實際消耗及釋放 Credits，不展示 token 或成本公式。
13. 社區評分、作品、調用次數及內部推薦分數屬於 Crew，不屬於 Base Worker。

---

*任何 Stripe 售價、Credit 配額、Price Profile、Model Route、provider rate 或 rounding rule 的變更，都必須建立新 Price Book version 並通過 Golden Tests。*
