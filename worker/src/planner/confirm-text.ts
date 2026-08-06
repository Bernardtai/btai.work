/**
 * Confirm-phrasing detector (UX gate only — not modality routing).
 * Kept separate so keyword intent helpers can leave the production graph.
 */
export function isCrewConfirmText(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return /準備好|准备好|開始建立|开始建立|建立\s*crew|build\s*(the\s*)?crew|draft\s*(the\s*)?crew|可以了|就這樣|就这样|確認建立|确认建立|go\s*ahead|let'?s\s*(go|build|start)|yes[,.]?\s*(build|draft|create)|開始吧|开始吧|沒問題.*建立|没问题.*建立|^(確認|确认|ok|okay|好的|好)$/i.test(
    t,
  );
}
