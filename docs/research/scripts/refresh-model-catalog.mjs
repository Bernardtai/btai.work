#!/usr/bin/env node
/**
 * Fetch OpenRouter + Runware APIs and emit canonical CSV for ai-model-catalog.
 * Run: OPENROUTER_API_KEY=... RUNWARE_API_KEY=... node refresh-model-catalog.mjs
 *
 * CSV is canonical; MD plan section is maintained separately (or via --write-md-stats).
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CSV_PATH = join(ROOT, "ai-model-catalog-openrouter-runware.csv");
const PICKS_PATH = join(__dirname, "catalog-curated-picks.json");

const LOCATION_EXCLUDE = [
  /\bbaidu\b/i,
  /\bernie\b/i,
  /自架/,
  /on-prem/i,
  /civitai:/i,
  /\blora\b/i,
  /china.?only/i,
  /region.?restrict/i,
  /COM3D2/i,
];

/** Documented / inferred launch dates when API returns no timestamp (video). */
const VIDEO_RELEASE = {
  "bytedance:seedance@2.0": "2026-02",
  "bytedance:seedance@2.0-fast": "2026-04-03",
  "bytedance:seedance@2.0-mini": "2026-03",
  "bytedance:seedance@1.5-pro": "2025-12",
  "bytedance:seedream@5.0-pro": "2026-03",
  "klingai:kling-video@3.0-turbo": "2025-12",
  "klingai:kling-video@3-standard": "2025-11",
  "klingai:kling-video@3-pro": "2025-11",
  "klingai:kling-video@o3-pro": "2026-01",
  "klingai:kling-video@o3-standard": "2026-01",
  "google:veo@3.1-lite": "2025-10",
  "google:gemini@omni-flash": "2026-03",
  "alibaba:wan@2.7": "2026-02",
  "alibaba:wan@2.6": "2025-10",
  "alibaba:wan@2.6-flash": "2025-11",
  "lightricks:ltx@2.3": "2026-01",
  "lightricks:ltx@2.3-fast": "2026-01",
  "xai:grok-imagine@video-1.5": "2026-02",
  "pixverse:1@8": "2026-01",
  "runway:aleph@2.0": "2025-12",
};

/** $/sec estimates at 480p-ish; Playground may differ. */
const VIDEO_PRICE = {
  "bytedance:seedance@2.0-fast": { in: "$0.06/sec (480p)", out: "$0.13/sec (720p)", cat: "mid" },
  "bytedance:seedance@2.0": { in: "$0.10/sec (480p est.)", out: "$0.20/sec (720p est.)", cat: "mid" },
  "bytedance:seedance@2.0-mini": { in: "$0.04/sec (480p est.)", out: "$0.08/sec (720p est.)", cat: "cheap" },
  "bytedance:seedance@1.5-pro": { in: "$0.08/sec (480p est.)", out: "$0.16/sec (720p est.)", cat: "mid" },
  "klingai:kling-video@3.0-turbo": { in: "$0.08/sec est.", out: "—", cat: "mid" },
  "klingai:kling-video@3-standard": { in: "$0.10/sec est.", out: "—", cat: "mid" },
  "klingai:kling-video@3-pro": { in: "$0.14/sec est.", out: "—", cat: "mid" },
  "klingai:kling-video@o3-pro": { in: "$0.18/sec est.", out: "—", cat: "expensive" },
  "google:veo@3.1-lite": { in: "$0.12/sec est.", out: "—", cat: "mid" },
  "google:gemini@omni-flash": { in: "$0.10/sec est.", out: "—", cat: "mid" },
  "alibaba:wan@2.6-flash": { in: "$0.03/sec est.", out: "—", cat: "cheap" },
  "alibaba:wan@2.7": { in: "$0.05/sec est.", out: "—", cat: "cheap" },
  "lightricks:ltx@2.3-fast": { in: "$0.04/sec est.", out: "—", cat: "cheap" },
  "runway:aleph@2.0": { in: "$0.25/sec est.", out: "—", cat: "expensive" },
  "xai:grok-imagine@video-1.5": { in: "$0.08/sec est.", out: "—", cat: "mid" },
};

const TIER_LABELS = {
  free: "實習生",
  cheap: "初級文員",
  mid: "中級",
  expensive: "高級",
};

function csvEscape(val) {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function yearFromUnix(ts) {
  if (!ts) return null;
  return new Date(ts * 1000).getUTCFullYear();
}

function formatOrDate(ts) {
  const y = yearFromUnix(ts);
  if (!y || y < 2020) return null;
  const d = new Date(ts * 1000);
  return d.toISOString().slice(0, 10);
}

function parsePricePerM(val) {
  const n = parseFloat(val);
  return Number.isFinite(n) ? n : null;
}

function tokenCostCategory(prompt, completion) {
  const pPerM = (parsePricePerM(prompt) ?? 0) * 1e6;
  const cPerM = (parsePricePerM(completion) ?? 0) * 1e6;
  if (pPerM === 0 && cPerM === 0) return "free";
  const avg = (pPerM + cPerM) / 2;
  if (avg <= 0.5) return "cheap";
  if (avg <= 5) return "mid";
  return "expensive";
}

function imageCostCategory(priceStr) {
  if (!priceStr || priceStr === "0" || priceStr === "$0") return "free";
  const n = parseFloat(String(priceStr).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n)) return "mid";
  if (n === 0) return "free";
  if (n <= 0.02) return "cheap";
  if (n <= 0.08) return "mid";
  return "expensive";
}

function isExcluded(name, provider, notes = "") {
  const hay = `${name} ${provider} ${notes}`;
  return LOCATION_EXCLUDE.some((p) => p.test(hay));
}

function enrichGoodAt(group, name, tags = []) {
  const n = name.toLowerCase();
  const set = new Set(tags);
  const add = (...t) => t.forEach((x) => x && set.add(x));

  switch (group) {
    case "text_image_to_text":
      add("chat", "text generation");
      break;
    case "text_image_to_image":
      add("text-to-image", "image generation");
      break;
    case "text_image_to_video":
      add("video generation", "i2v", "t2v");
      break;
    case "text_image_video_to_video":
      add("video editing", "video-to-video");
      break;
  }

  if (/claude|opus|gpt-5|gemini.*pro/i.test(n)) add("frontier reasoning", "long context");
  if (/flash|lite|mini|nano|turbo|fast/i.test(n)) add("fast inference", "low latency", "cost efficient");
  if (/kimi|moonshot/i.test(n)) add("vision analysis", "Chinese-English bilingual", "document understanding");
  if (/deepseek/i.test(n)) add("reasoning", "cost efficient");
  if (/qwen/i.test(n)) add("multilingual", "vision analysis");
  if (/seedream|flux|recraft|nano banana/i.test(n)) add("reference editing", "marketing visuals");
  if (/seedance/i.test(n)) add("first-last frame", "motion generation", "cinematic motion");
  if (/kling/i.test(n)) add("high fidelity", "cinematic quality");
  if (/wan@/i.test(n)) add("motion generation", "fast iteration");
  if (/veo|runway|sora/i.test(n)) add("high fidelity", "cinematic quality");
  if (/lipsync|avatar|heygen/i.test(n)) add("talking head", "lip sync");
  if (/enhancement|upscale|topaz/i.test(n)) add("video enhancement", "upscaling");
  if (/free|\(free\)/i.test(n)) add("free tier", "experimentation");

  const result = [...set];
  if (result.length < 3) add("API accessible", "HTTPS REST");
  return result.slice(0, 8).join(", ");
}

function inferVideoRelease(air, name) {
  if (VIDEO_RELEASE[air]) return VIDEO_RELEASE[air];
  const m = (air || name).match(/@(\d+(?:\.\d+)?)/);
  if (m) {
    const major = parseInt(m[1], 10);
    if (major >= 3) return "2025-06";
    if (major >= 2) return "2025-01";
  }
  if (/2\.0|3\.0|o3|veo@3|wan@2\.[67]|seedance@2|happyhorse@1\.[15]/i.test(air || name)) return "2025-06";
  return "2025-01";
}

function inferVideoPrice(air, name) {
  if (VIDEO_PRICE[air]) return VIDEO_PRICE[air];
  const n = (air || name).toLowerCase();
  if (/fast|flash|lite|mini|turbo|480/i.test(n)) {
    return { in: "Playground", out: "—", cat: "cheap" };
  }
  if (/pro|4k|o3|veo|runway|aleph|enhancement@pro/i.test(n)) {
    return { in: "Playground", out: "—", cat: "expensive" };
  }
  if (/lipsync|avatar|enhancement|modify|fabric|sync:/i.test(n)) {
    return { in: "Playground", out: "—", cat: "mid" };
  }
  return { in: "Playground", out: "—", cat: "mid" };
}

function videoPassesDate(release) {
  const y = parseInt(String(release).slice(0, 4), 10);
  return y >= 2025;
}

async function fetchOpenRouterModels() {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY required");
  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`OpenRouter models ${res.status}`);
  const json = await res.json();
  return json.data || [];
}

async function fetchOpenRouterImageModels() {
  const key = process.env.OPENROUTER_API_KEY;
  const res = await fetch("https://openrouter.ai/api/v1/images/models", {
    headers: { Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`OpenRouter images ${res.status}`);
  const json = await res.json();
  return json.data || json || [];
}

async function fetchRunwareCategory(category) {
  const key = process.env.RUNWARE_API_KEY;
  if (!key) throw new Error("RUNWARE_API_KEY required");
  const all = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const body = [{ taskType: "modelSearch", taskUUID: randomUUID(), category, limit: 100, offset }];
    const res = await fetch("https://api.runware.ai/v1", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    const batch = json.data?.[0]?.results || [];
    if (!batch.length) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

function buildOpenRouterTextRows(models) {
  const rows = [];
  for (const m of models) {
    const mod = m.architecture?.modality || "";
    const inputs = m.architecture?.input_modalities || [];
    const hasVision = inputs.includes("image") || mod.includes("image");
    if (!hasVision && !mod.includes("text")) continue;

    const date = formatOrDate(m.created);
    if (!date || yearFromUnix(m.created) < 2026) continue;
    if (isExcluded(m.name, "openrouter")) continue;

    const p = m.pricing?.prompt;
    const c = m.pricing?.completion;
    const cat = tokenCostCategory(p, c);
    const inCost = cat === "free" ? "$0" : `$${(parsePricePerM(p) * 1e6).toFixed(3)}/M`;
    const outCost = cat === "free" ? "$0" : `$${(parsePricePerM(c) * 1e6).toFixed(2)}/M`;

    rows.push({
      group: "text_image_to_text",
      model_name: m.name || m.id,
      provider: "openrouter",
      input_cost: inCost,
      output_cost: outCost,
      cost_category: cat,
      release_date: date,
      good_at: enrichGoodAt("text_image_to_text", m.name || m.id, hasVision ? ["vision", "vision analysis"] : []),
      notes: m.id,
      recommended: false,
      tier_role: "",
    });
  }
  return rows;
}

function buildOpenRouterImageRows(models) {
  const rows = [];
  for (const m of models) {
    const date = formatOrDate(m.created);
    if (!date || yearFromUnix(m.created) < 2026) continue;
    if (isExcluded(m.name, "openrouter")) continue;

    const pricing = m.pricing || {};
    const perImage = pricing.image ?? pricing.request ?? "見 endpoint";
    const cat = imageCostCategory(perImage);
    rows.push({
      group: "text_image_to_image",
      model_name: m.name || m.id,
      provider: "openrouter",
      input_cost: perImage === "見 endpoint" ? "見 endpoint" : typeof perImage === "number" ? `$${perImage}/image` : String(perImage),
      output_cost: "—",
      cost_category: cat,
      release_date: date,
      good_at: enrichGoodAt("text_image_to_image", m.name || m.id, ["image editing", "visual design"]),
      notes: m.id,
      recommended: false,
      tier_role: "",
    });
  }
  return rows;
}

function buildRunwareImageRows(checkpoints) {
  const rows = [];
  const imageCaps = ["io:text-to-image", "io:image-to-image"];
  for (const m of checkpoints) {
    if (m.source !== "curated") continue;
    const air = m.air || "";
    if (/civitai:|lora-training|@training\b/i.test(air)) continue;
    const caps = m.capabilities || [];
    const isImageModel =
      imageCaps.some((c) => caps.includes(c)) ||
      /seedream|flux|nano-banana|z-image|krea|riverflow|ideogram|bria|recraft|wan@.*image|qwen-image|kling-image|grok-imagine@image|gpt-image|imagineart|reve:|kandinsky/i.test(
        air,
      );
    if (!isImageModel) continue;
    if (isExcluded(m.name || air, "runware")) continue;

    const release = VIDEO_RELEASE[air] || inferVideoRelease(air, m.name);
    if (yearFromUnix(m.addedUnixTimestamp) >= 2026) {
      // prefer API timestamp when present
    }

    let inCost = "Playground";
    let cat = "mid";
    if (/seedream@5\.0-lite/i.test(air)) {
      inCost = "$0.024/image est.";
      cat = "cheap";
    } else if (/seedream@5\.0-pro/i.test(air)) {
      inCost = "$0.048–0.096/image";
      cat = "mid";
    } else if (/turbo|lite|fast|z-image@turbo/i.test(air)) {
      inCost = "Playground";
      cat = "cheap";
    }

    rows.push({
      group: "text_image_to_image",
      model_name: `${m.name} (${air})`,
      provider: "runware",
      input_cost: inCost,
      output_cost: "—",
      cost_category: cat,
      release_date: release,
      good_at: enrichGoodAt("text_image_to_image", m.name || air, (m.tags || []).slice(0, 4)),
      notes: air === "bytedance:seedream@5.0-pro" ? "btai_v2 雪景 prototype 終場景圖" : "",
      recommended: false,
      tier_role: "",
    });
  }
  return rows;
}

function buildRunwareVideoRows(videoModels) {
  const t2vRows = [];
  const v2vRows = [];

  for (const m of videoModels) {
    const air = m.air || "";
    const caps = m.capabilities || [];
    if (isExcluded(m.name || air, "runware")) continue;

    const release = inferVideoRelease(air, m.name);
    if (!videoPassesDate(release)) continue;

    const price = inferVideoPrice(air, m.name);
    const base = {
      model_name: `${m.name} (${air})`,
      provider: "runware",
      input_cost: price.in,
      output_cost: price.out,
      cost_category: price.cat,
      release_date: release,
      notes: "",
      recommended: false,
      tier_role: "",
    };

    if (air === "bytedance:seedance@2.0-fast") {
      base.notes = "btai_v2 雪景 prototype I2V；支援 first/last frame";
    }

    const tags = (m.tags || []).concat(
      caps.includes("io:image-to-video") ? ["I2V"] : [],
      caps.includes("io:text-to-video") ? ["T2V"] : [],
    );

    if (caps.includes("io:text-to-video") || caps.includes("io:image-to-video")) {
      t2vRows.push({
        ...base,
        group: "text_image_to_video",
        good_at: enrichGoodAt("text_image_to_video", m.name || air, tags),
      });
    }
    if (caps.includes("io:video-to-video") || caps.includes("op:edit")) {
      v2vRows.push({
        ...base,
        group: "text_image_video_to_video",
        good_at: enrichGoodAt("text_image_video_to_video", m.name || air, tags),
      });
    }
    // Lip-sync / avatar-only without T2V still useful for video pipeline
    if (
      !caps.includes("io:text-to-video") &&
      !caps.includes("io:image-to-video") &&
      !caps.includes("io:video-to-video") &&
      /lipsync|avatar|enhancement|fabric|sync:/i.test(air)
    ) {
      v2vRows.push({
        ...base,
        group: "text_image_video_to_video",
        good_at: enrichGoodAt("text_image_video_to_video", m.name || air, tags),
      });
    }
  }

  return { t2vRows, v2vRows };
}

function nilRows() {
  const mk = (group, provider, good_at, notes) => ({
    group,
    model_name: "(none)",
    provider,
    input_cost: "nil",
    output_cost: "nil",
    cost_category: "",
    release_date: "",
    good_at,
    notes,
    recommended: false,
    tier_role: "",
  });
  return [
    mk(
      "ocr_to_text",
      "openrouter",
      "document OCR, text extraction, vision LLM fallback",
      "無專用 OCR 端點；可用 vision LLM 或 SiliconFlow DeepSeek-OCR 替代",
    ),
    mk(
      "ocr_to_text",
      "runware",
      "document OCR, text extraction",
      "無專用 OCR 端點；建議用 SiliconFlow DeepSeek-OCR 或 OpenRouter vision LLM",
    ),
    mk(
      "search_internet_to_text",
      "openrouter",
      "web search, grounded answers, citations, research synthesis",
      "無專用搜尋端點；可放寬日期納入 Perplexity Sonar 或 OpenRouter web 插件",
    ),
    mk(
      "search_internet_to_text",
      "runware",
      "web search, grounded answers",
      "無專用搜尋端點；Runware 無原生 grounding 模型",
    ),
  ];
}

function applyCuratedPicks(rows, picks) {
  const byKey = new Map();
  for (const r of rows) {
    byKey.set(`${r.group}::${r.model_name}`, r);
  }
  for (const [group, tiers] of Object.entries(picks)) {
    for (const [tier, items] of Object.entries(tiers)) {
      for (const item of items) {
        const row = byKey.get(`${group}::${item.model_name}`);
        if (row) {
          row.recommended = true;
          row.tier_role = TIER_LABELS[tier] || tier;
          if (item.why && !row.notes) row.notes = item.why;
        }
      }
    }
  }
}

function dedupeRows(rows) {
  const seen = new Set();
  return rows.filter((r) => {
    const k = `${r.group}::${r.model_name}::${r.provider}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function rowsToCsv(rows) {
  const header =
    "group,model_name,provider,input_cost,output_cost,cost_category,recommended,tier_role,release_date,good_at,notes";
  const lines = rows.map((r) =>
    [
      r.group,
      r.model_name,
      r.provider,
      r.input_cost,
      r.output_cost,
      r.cost_category,
      r.recommended ? "true" : "false",
      r.tier_role,
      r.release_date,
      r.good_at,
      r.notes,
    ]
      .map(csvEscape)
      .join(","),
  );
  return [header, ...lines].join("\n") + "\n";
}

function countByGroup(rows) {
  const c = {};
  for (const r of rows) c[r.group] = (c[r.group] || 0) + 1;
  return c;
}

async function main() {
  const picks = JSON.parse(readFileSync(PICKS_PATH, "utf8"));

  const [orText, orImages, rwVideo, rwCheckpoint] = await Promise.all([
    fetchOpenRouterModels(),
    fetchOpenRouterImageModels(),
    fetchRunwareCategory("video"),
    fetchRunwareCategory("checkpoint"),
  ]);

  const textRows = buildOpenRouterTextRows(orText);
  const orImageRows = buildOpenRouterImageRows(orImages);
  const rwImageRows = buildRunwareImageRows(rwCheckpoint);
  const { t2vRows, v2vRows } = buildRunwareVideoRows(rwVideo);

  let all = dedupeRows([
    ...textRows,
    ...orImageRows,
    ...rwImageRows,
    ...t2vRows,
    ...v2vRows,
    ...nilRows(),
  ]);

  applyCuratedPicks(all, picks);

  all.sort((a, b) => {
    if (a.group !== b.group) return a.group.localeCompare(b.group);
    if (a.recommended !== b.recommended) return a.recommended ? -1 : 1;
    return a.model_name.localeCompare(b.model_name);
  });

  writeFileSync(CSV_PATH, rowsToCsv(all), "utf8");

  const counts = countByGroup(all);
  const freeCount = all.filter((r) => r.cost_category === "free").length;
  const recommendedCount = all.filter((r) => r.recommended).length;

  console.log(
    JSON.stringify(
      {
        total: all.length,
        counts,
        freeCount,
        recommendedCount,
        videoBefore: 4,
        videoAfter: (counts.text_image_to_video || 0) + (counts.text_image_video_to_video || 0),
        rwVideoFetched: rwVideo.length,
        csv: CSV_PATH,
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
