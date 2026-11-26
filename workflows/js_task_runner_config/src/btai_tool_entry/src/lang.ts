export type LangChain = string[];

const SCRIPT_RULES: Array<{ re: RegExp; tags: string[] }> = [
  { re: /[\u3040-\u30ff]/g, tags: ['ja'] },
  { re: /[\uac00-\ud7af]/g, tags: ['ko'] },
  { re: /[\u4e00-\u9fff]/g, tags: ['zh-Hant', 'zh-Hans'] },
  { re: /[\u0600-\u06ff]/g, tags: ['ar'] },
  { re: /[\u0400-\u04ff]/g, tags: ['ru'] },
  { re: /[\u0900-\u097f]/g, tags: ['hi'] },
  { re: /[A-Za-z]/g, tags: ['en'] }
];

const TRADITIONAL_MARKERS = /[臺灣個這們與為後點]/;

const LABELS: Record<string, Record<string, string>> = {
  en: {
    title: 'js_task_runner_config report',
    globals: 'Globals',
    tasks: 'Tasks',
    execution_order: 'Execution order',
    warnings: 'Warnings',
    field: 'Field',
    value: 'Value',
    task: 'Task',
    depends_on: 'Depends on',
    outputs: 'Outputs',
    cache: 'Cache',
    persistent: 'Persistent',
    env: 'Env',
    source: 'Source',
    surface: 'Surface',
    task_count: 'Task count',
    language: 'Language chain',
    none: '(none)',
    parse_error: 'turbo.json parse warning',
    cycle_detected: 'Circular dependsOn detected; falling back to alphabetical order'
  },
  'zh-Hant': {
    title: 'js_task_runner_config 報告',
    globals: '全域設定',
    tasks: '任務',
    execution_order: '執行順序',
    warnings: '警示',
    field: '欄位',
    value: '值',
    task: '任務',
    depends_on: '依賴',
    outputs: '輸出',
    cache: '快取',
    persistent: '常駐',
    env: '環境變數',
    source: '來源',
    surface: '任務面',
    task_count: '任務數',
    language: '語言鏈結',
    none: '（無）',
    parse_error: 'turbo.json 剖析警告',
    cycle_detected: '偵測到循環 dependsOn，已回退為字母序'
  },
  'zh-Hans': {
    title: 'js_task_runner_config 报告',
    globals: '全局设置',
    tasks: '任务',
    execution_order: '执行顺序',
    warnings: '警告',
    field: '字段',
    value: '值',
    task: '任务',
    depends_on: '依赖',
    outputs: '输出',
    cache: '缓存',
    persistent: '常驻',
    env: '环境变量',
    source: '来源',
    surface: '任务面',
    task_count: '任务数',
    language: '语言链',
    none: '（无）',
    parse_error: 'turbo.json 解析警告',
    cycle_detected: '检测到循环 dependsOn，已回退为字母序'
  },
  ja: {
    title: 'js_task_runner_config レポート',
    globals: 'グローバル設定',
    tasks: 'タスク',
    execution_order: '実行順序',
    warnings: '警告',
    field: '項目',
    value: '値',
    task: 'タスク',
    depends_on: '依存',
    outputs: '出力',
    cache: 'キャッシュ',
    persistent: '常駐',
    env: '環境変数',
    source: 'ソース',
    surface: 'タスク面',
    task_count: 'タスク数',
    language: '言語チェーン',
    none: '（なし）',
    parse_error: 'turbo.json 解析警告',
    cycle_detected: 'dependsOn の循環を検出、五十音順にフォールバック'
  }
};

// 依資料內容的主要字元腳本推斷可能的語言標籤，不寫死單一語言。
export function detectDataLanguages(text: string): LangChain {
  const scored = SCRIPT_RULES.map((rule) => ({ tags: rule.tags, n: (text.match(rule.re) ?? []).length }))
    .filter((s) => s.n > 0)
    .sort((a, b) => b.n - a.n);
  const out: LangChain = [];
  for (const s of scored) {
    let tags = s.tags;
    if (tags[0].startsWith('zh')) {
      tags = TRADITIONAL_MARKERS.test(text) ? ['zh-Hant', 'zh-Hans'] : ['zh-Hans', 'zh-Hant'];
    }
    for (const tag of tags) {
      if (!out.includes(tag)) out.push(tag);
    }
  }
  return out;
}

// 鏈結：使用者語言 > 資料內容語言 > en。
export function resolveLanguageChain(dataText: string, userHint?: string): LangChain {
  const chain: LangChain = [];
  const push = (tag?: string): void => {
    if (!tag) return;
    const norm = tag.trim().replace('_', '-');
    if (!norm) return;
    if (!chain.includes(norm)) chain.push(norm);
    const primary = norm.split('-')[0].toLowerCase();
    if (!chain.includes(primary)) chain.push(primary);
  };
  push(userHint);
  for (const tag of detectDataLanguages(dataText)) push(tag);
  push('en');
  return chain;
}

export function t(key: string, chain: LangChain): string {
  for (const tag of chain) {
    const dict = LABELS[tag];
    if (dict && dict[key]) return dict[key];
  }
  for (const dict of Object.values(LABELS)) {
    if (dict[key]) return dict[key];
  }
  return key;
}
