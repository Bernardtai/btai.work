/**
 * Official Crew example prompts — product gallery + future regression copy.
 * Consumer-safe: no model / provider IDs. zh-TW is the authoring locale.
 */

export const OFFICIAL_CREW_EXAMPLE_IDS = [
  'official.structured-pdf-studio',
  'official.idea-to-video-concept',
  'official.research-brief',
  'official.social-post-pack',
  'official.qa-polished-brief-pack',
  'official.brand-visual-draft',
  'official.photo-restyle-size-pack',
  'official.mobile-wallpaper-outpaint',
  'official.structured-illustrated-pdf',
  'official.document-intelligence',
  'official.short-video-mux',
  'official.snow-scene-short',
] as const;

export type OfficialCrewExampleId = (typeof OFFICIAL_CREW_EXAMPLE_IDS)[number];

export type OfficialCrewKind = 'document' | 'video' | 'image' | 'social';

export type OfficialCrewInputMode = 'text' | 'upload';

export type OfficialCrewVerify = 'unit' | 'needs_upload' | 'local';

export type OfficialCrewExample = {
  id: OfficialCrewExampleId;
  kind: OfficialCrewKind;
  inputMode: OfficialCrewInputMode;
  /** Home prompt chips — keep short. */
  featured?: boolean;
  chip: { en: string; 'zh-TW': string; 'zh-CN': string };
  title: { en: string; 'zh-TW': string; 'zh-CN': string };
  blurb: { en: string; 'zh-TW': string; 'zh-CN': string };
  prompt: { en: string; 'zh-TW': string; 'zh-CN': string };
  verify: OfficialCrewVerify;
};

export const OFFICIAL_CREW_EXAMPLES: OfficialCrewExample[] = [
  {
    id: 'official.structured-pdf-studio',
    kind: 'document',
    inputMode: 'text',
    featured: true,
    chip: { en: 'Proposal', 'zh-TW': '商業提案', 'zh-CN': '商业提案' },
    title: {
      en: 'Editable Business Proposal',
      'zh-TW': '可編輯商業提案',
      'zh-CN': '可编辑商业提案',
    },
    blurb: {
      en: 'Client-editable DOCX. Not a locked PDF.',
      'zh-TW': '給客戶直接改的 DOCX，不是鎖死的 PDF。',
      'zh-CN': '给客户直接改的 DOCX，不是锁死的 PDF。',
    },
    prompt: {
      en: 'Write an editable business proposal for fictional Harbor Loom (handwoven home textiles, a small Songshan studio in Taipei). Goal: 2026 autumn pop-up. Budget band TWD 180k–280k. Timeline 8 weeks. Include executive summary, opportunity, solution, timeline, and next steps. Mark all numbers as illustrative.',
      'zh-TW':
        '為虛構品牌 Harbor Loom（手織家居織品，台北松山小工作室）寫一份可給客戶直接改的商業提案：目標是 2026 秋季快閃店，預算區間 18–28 萬台幣，時程 8 週，含執行摘要、機會、方案、時程與下一步。數字請標明為示意。',
      'zh-CN':
        '为虚构品牌 Harbor Loom（手织家居织品，台北松山小工作室）写一份可给客户直接改的商业提案：目标是 2026 秋季快闪店，预算区间 18–28 万新台币，时程 8 周，含执行摘要、机会、方案、时程与下一步。数字请标明为示意。',
    },
    verify: 'unit',
  },
  {
    id: 'official.qa-polished-brief-pack',
    kind: 'document',
    inputMode: 'text',
    featured: true,
    chip: { en: 'QA brief', 'zh-TW': '品管 Brief', 'zh-CN': '品管 Brief' },
    title: {
      en: 'QA-polished Brief Pack',
      'zh-TW': '品管潤稿 Brief 包',
      'zh-CN': '品管润稿 Brief 包',
    },
    blurb: {
      en: 'Structured brief + a separate QA checklist.',
      'zh-TW': '結構化 Brief，外加獨立 QA 清單。',
      'zh-CN': '结构化 Brief，外加独立 QA 清单。',
    },
    prompt: {
      en: 'Turn these notes into a product brief with a separate QA checklist. Draft: a mobile editing app for creators, 15-second vertical cuts, local-first (do not require cloud upload), audience is one-person studios. Separate Facts from Assumptions. Do not invent download numbers.',
      'zh-TW':
        '把這份草稿整理成產品 Brief，並附獨立 QA 清單。草稿：我們要做一款給創作者用的手機剪輯 App，主打 15 秒直式成片、不上傳素材到雲端（本機為主）、目標用戶是一人工作室。請分開事實與假設，不要宣稱已有下載量。',
      'zh-CN':
        '把这份草稿整理成产品 Brief，并附独立 QA 清单。草稿：我们要做一款给创作者用的手机剪辑 App，主打 15 秒竖式成片、不上传素材到云端（本机为主）、目标用户是一人工作室。请分开事实与假设，不要宣称已有下载量。',
    },
    verify: 'unit',
  },
  {
    id: 'official.research-brief',
    kind: 'document',
    inputMode: 'text',
    chip: { en: 'Knowledge', 'zh-TW': '知識簡報', 'zh-CN': '知识简报' },
    title: {
      en: 'Honest Knowledge Brief',
      'zh-TW': '誠實知識簡報',
      'zh-CN': '诚实知识简报',
    },
    blurb: {
      en: 'Not live web search. Facts vs assumptions stay split.',
      'zh-TW': '不是即時搜尋。事實與假設必須分開。',
      'zh-CN': '不是即时搜索。事实与假设必须分开。',
    },
    prompt: {
      en: 'From my notes only, write an Honest Knowledge Brief (not live search) on “how solo creators test product packaging with short video.” Notes: we only tested 3 IG Reels, each under 800 views, no A/B tool. Split facts / inferences / unknowns. Do not invent URLs or papers.',
      'zh-TW':
        '根據以下我提供的筆記，寫一份誠實知識簡報（不是即時搜尋）：主題是「個人創作者如何用短影音測產品包裝」。筆記：我們只在 IG Reels 測過 3 支、每支不到 800 次觀看、沒有 A/B 工具。請分開事實／推論／未知，不要編造網址或論文。',
      'zh-CN':
        '根据以下我提供的笔记，写一份诚实知识简报（不是即时搜索）：主题是「个人创作者如何用短影音测产品包装」。笔记：我们只在 IG Reels 测过 3 支、每支不到 800 次观看、没有 A/B 工具。请分开事实／推论／未知，不要编造网址或论文。',
    },
    verify: 'unit',
  },
  {
    id: 'official.structured-illustrated-pdf',
    kind: 'document',
    inputMode: 'text',
    chip: { en: 'Illustrated PDF', 'zh-TW': '插圖 PDF', 'zh-CN': '插图 PDF' },
    title: {
      en: 'Illustrated PDF Studio',
      'zh-TW': '結構化插圖 PDF',
      'zh-CN': '结构化插图 PDF',
    },
    blurb: {
      en: 'Shareable finalize PDF with embedded art. Not Word.',
      'zh-TW': '可分享定稿 PDF（含插圖），不是 Word。',
      'zh-CN': '可分享定稿 PDF（含插图），不是 Word。',
    },
    prompt: {
      en: 'Turn this brief into a shareable illustrated PDF (finalize, not Word): “Weekend outdoor market guide — stall flow, lighting, sign height.” Both illustrations must be outdoor courtyard / stalls. Do not draw an indoor cafe bar.',
      'zh-TW':
        '把以下簡報做成可分享的插圖 PDF（定稿，不是 Word）：「週末戶外市集指南——攤位動線、燈光、招牌高度」。兩張插圖都必須是戶外庭院／攤位，不要畫成室內咖啡吧。',
      'zh-CN':
        '把以下简报做成可分享的插图 PDF（定稿，不是 Word）：「周末户外市集指南——摊位动线、灯光、招牌高度」。两张插图都必须是户外庭院／摊位，不要画成室内咖啡吧。',
    },
    verify: 'unit',
  },
  {
    id: 'official.document-intelligence',
    kind: 'document',
    inputMode: 'upload',
    chip: { en: 'Extract', 'zh-TW': '文件擷取', 'zh-CN': '文件提取' },
    title: {
      en: 'Document Intelligence',
      'zh-TW': '文件 Intelligence',
      'zh-CN': '文件 Intelligence',
    },
    blurb: {
      en: 'Born-digital extract + ledger. Not OCR.',
      'zh-TW': '可抽取文字的進件擷取＋帳本。不是 OCR。',
      'zh-CN': '可抽取文字的进件提取＋账本。不是 OCR。',
    },
    prompt: {
      en: 'Extract a structured intelligence report and source ledger from my uploaded DOCX/PDF (text layer). This is not OCR and not a rewrite. Scenario: Harbor Loom intake form.',
      'zh-TW':
        '請從我上傳的 DOCX／PDF（可抽取文字）抽出結構化 Intelligence 報告＋來源帳本。這不是 OCR、也不是幫我重寫提案。情境：Harbor Loom 進件表。',
      'zh-CN':
        '请从我上传的 DOCX／PDF（可抽取文字）抽出结构化 Intelligence 报告＋来源账本。这不是 OCR、也不是帮我重写提案。情境：Harbor Loom 进件表。',
    },
    verify: 'needs_upload',
  },
  {
    id: 'official.social-post-pack',
    kind: 'social',
    inputMode: 'text',
    featured: true,
    chip: { en: 'Social pack', 'zh-TW': '社群貼文', 'zh-CN': '社群帖文' },
    title: {
      en: 'Social Post Pack',
      'zh-TW': '社群貼文包',
      'zh-CN': '社群帖文包',
    },
    blurb: {
      en: 'Three square posts + captions. No fake metrics.',
      'zh-TW': '三則正方形貼文＋文案。不造假數字。',
      'zh-CN': '三则正方形帖文＋文案。不造假数字。',
    },
    prompt: {
      en: 'Fictional brand Harbor Loom weekend market pop-up: three square social posts, warm tone, no fake engagement numbers, no real celebrities or trademarks. Each post needs a hook, body, 3–6 hashtags, and one visual direction for the designer.',
      'zh-TW':
        '虛構品牌「港織 Harbor Loom」週末市集快閃：三則正方形社群貼文，語氣親切、不造假互動數字、不要影射真明星或真商標。每則含 hook、本文、3–6 個 hashtag、以及給設計師的畫面指示。',
      'zh-CN':
        '虚构品牌「港织 Harbor Loom」周末市集快闪：三则正方形社群帖文，语气亲切、不造假互动数字、不要影射真明星或真商标。每则含 hook、正文、3–6 个 hashtag、以及给设计师的画面指示。',
    },
    verify: 'unit',
  },
  {
    id: 'official.brand-visual-draft',
    kind: 'image',
    inputMode: 'text',
    featured: true,
    chip: { en: 'Brand draft', 'zh-TW': '品牌視覺', 'zh-CN': '品牌视觉' },
    title: {
      en: 'Brand Visual Draft',
      'zh-TW': '品牌視覺草稿',
      'zh-CN': '品牌视觉草稿',
    },
    blurb: {
      en: 'Concept only — not trademark clearance.',
      'zh-TW': '僅概念草稿，不是商標或完整 VI。',
      'zh-CN': '仅概念草稿，不是商标或完整 VI。',
    },
    prompt: {
      en: 'Draft a brand visual concept for fictional Harbor Loom (not trademark, not a finished VI). Keywords: warm linen, harbor morning fog, handwoven texture, low-saturation amber. Need mood / palette / type feel + one key visual draft.',
      'zh-TW':
        '為虛構織品品牌 Harbor Loom 產出一組品牌視覺草稿（僅概念，不是商標或完整 VI）：關鍵字＝暖亞麻、港口晨霧、手工織紋、低飽和琥珀。需要氣氛／色盤／字感說明 + 一張主視覺草稿。',
      'zh-CN':
        '为虚构织品品牌 Harbor Loom 产出一组品牌视觉草稿（仅概念，不是商标或完整 VI）：关键词＝暖亚麻、港口晨雾、手工织纹、低饱和琥珀。需要气氛／色盘／字感说明 + 一张主视觉草稿。',
    },
    verify: 'unit',
  },
  {
    id: 'official.photo-restyle-size-pack',
    kind: 'image',
    inputMode: 'upload',
    chip: { en: 'Restyle', 'zh-TW': '照片重風格', 'zh-CN': '照片重风格' },
    title: {
      en: 'Photo Restyle Size Pack',
      'zh-TW': '照片重風格 → 多尺寸',
      'zh-CN': '照片重风格 → 多尺寸',
    },
    blurb: {
      en: 'Restyle + crops. No face-lock promise.',
      'zh-TW': '重風格＋裁切包。不保證鎖臉。',
      'zh-CN': '重风格＋裁切包。不保证锁脸。',
    },
    prompt: {
      en: 'Restyle my uploaded rights-clear product photo into “harbor-fog linen, soft side light, still-life magazine,” then export a size pack. Do not promise face lock; if a person is present, keep composition but allow stylization.',
      'zh-TW':
        '請把我上傳的權利清楚商品照，重風格成「港霧亞麻、柔和側光、雜誌靜物」，再輸出多尺寸裁切包。不要保證鎖臉；若照片有人物，請保留構圖但允許風格化。',
      'zh-CN':
        '请把我上传的权利清楚商品照，重风格成「港雾亚麻、柔和侧光、杂志静物」，再输出多尺寸裁切包。不要保证锁脸；若照片有人物，请保留构图但允许风格化。',
    },
    verify: 'needs_upload',
  },
  {
    id: 'official.mobile-wallpaper-outpaint',
    kind: 'image',
    inputMode: 'text',
    chip: { en: 'Wallpaper', 'zh-TW': '手機壁紙', 'zh-CN': '手机壁纸' },
    title: {
      en: 'Mobile Wallpaper Outpaint',
      'zh-TW': '手機壁紙 + 外擴',
      'zh-CN': '手机壁纸 + 外扩',
    },
    blurb: {
      en: 'Generate then extend. Never stretch.',
      'zh-TW': '先生成再外擴。不要拉伸充當外擴。',
      'zh-CN': '先生成再外扩。不要拉伸充当外扩。',
    },
    prompt: {
      en: 'Make a phone wallpaper: empty aurora snow field, vertical 1080×1920 feel. Generate the key scene then outpaint to a full wallpaper. No stretching. No readable text.',
      'zh-TW':
        '做一組手機壁紙：主題是無人極光雪原、直式 1080×1920 感覺，先生成主畫面再外擴成完整桌布，不要拉伸、不要可讀文字。',
      'zh-CN':
        '做一组手机壁纸：主题是无人极光雪原、竖式 1080×1920 感觉，先生成主画面再外扩成完整桌布，不要拉伸、不要可读文字。',
    },
    verify: 'unit',
  },
  {
    id: 'official.idea-to-video-concept',
    kind: 'video',
    inputMode: 'text',
    featured: true,
    chip: { en: 'Idea film', 'zh-TW': '靈感短片', 'zh-CN': '灵感短片' },
    title: {
      en: 'Idea-to-Video Concept',
      'zh-TW': '靈感概念短片',
      'zh-CN': '灵感概念短片',
    },
    blurb: {
      en: 'Single-shot ~5s concept. Not a long film.',
      'zh-TW': '單鏡約 5 秒概念片，不是長片。',
      'zh-CN': '单镜约 5 秒概念片，不是长片。',
    },
    prompt: {
      en: 'A ~5s single-shot concept clip: golden-hour alley flower market, shallow depth of field, one vendor arranging seasonal produce. No narration, no multi-shot, no readable text or logos in frame.',
      'zh-TW':
        '一個約 5 秒的單鏡概念短片：黃昏金光下，無人的巷口花市，淺景深，一位攤販正在擺放當季蔬果。不要旁白、不要多鏡頭、畫面不要出現可讀文字或商標。',
      'zh-CN':
        '一个约 5 秒的单镜概念短片：黄昏金光下，无人的巷口花市，浅景深，一位摊贩正在摆放当季蔬果。不要旁白、不要多镜头、画面不要出现可读文字或商标。',
    },
    verify: 'unit',
  },
  {
    id: 'official.snow-scene-short',
    kind: 'video',
    inputMode: 'upload',
    featured: true,
    chip: { en: 'Snow short', 'zh-TW': '雪景短片', 'zh-CN': '雪景短片' },
    title: {
      en: 'Snow Scene Short',
      'zh-TW': '雪景短片',
      'zh-CN': '雪景短片',
    },
    blurb: {
      en: '~5s 480p I2V + BGM. Landscape sources preferred.',
      'zh-TW': '約 5 秒 480p 雪景＋BGM。建議無人景觀。',
      'zh-CN': '约 5 秒 480p 雪景＋BGM。建议无人景观。',
    },
    prompt: {
      en: 'From my uploaded empty aurora landscape photo, make a ~5s 480p snow-atmosphere short and mux platform BGM. Preserve composition when possible; do not promise face lock. Do not use portraits.',
      'zh-TW':
        '請用我上傳的無人極光景觀照片，做成約 5 秒 480p 雪景氛圍短片並加上平台 BGM。盡力保留構圖，但不保證鎖臉；不要用人像測試。',
      'zh-CN':
        '请用我上传的无人极光景观照片，做成约 5 秒 480p 雪景氛围短片并加上平台 BGM。尽力保留构图，但不保证锁脸；不要用人像测试。',
    },
    verify: 'needs_upload',
  },
  {
    id: 'official.short-video-mux',
    kind: 'video',
    inputMode: 'upload',
    chip: { en: 'Add audio', 'zh-TW': '聲音增強', 'zh-CN': '声音增强' },
    title: {
      en: 'Video Voice Enhancer',
      'zh-TW': '影片聲音增強器',
      'zh-CN': '视频声音增强器',
    },
    blurb: {
      en: 'Mux audio onto your MP4. No new footage.',
      'zh-TW': '為你的短片疊音軌。不生成新鏡頭。',
      'zh-CN': '为你的短片叠音轨。不生成新镜头。',
    },
    prompt: {
      en: 'Mux rights-clear background audio (platform BGM is fine) onto my uploaded short MP4. Do not generate new footage.',
      'zh-TW':
        '幫我把上傳的短片 MP4 疊上權利清楚的背景音樂（可用平台 BGM），輸出有音軌的成品。不要生成新鏡頭。',
      'zh-CN':
        '帮我把上传的短片 MP4 叠上权利清楚的背景音乐（可用平台 BGM），输出有音轨的成品。不要生成新镜头。',
    },
    verify: 'needs_upload',
  },
];

export function featuredOfficialCrewExamples(): OfficialCrewExample[] {
  return OFFICIAL_CREW_EXAMPLES.filter((item) => item.featured);
}

export function localizedExampleField(
  locale: 'en' | 'zh-TW' | 'zh-CN',
  field: { en: string; 'zh-TW': string; 'zh-CN': string },
): string {
  return field[locale] ?? field['zh-TW'];
}
