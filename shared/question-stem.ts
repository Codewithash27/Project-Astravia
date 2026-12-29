/**
 * The question on its own, without the options and answer line that a PDF or Word file may have left in the same text.
 * Only those are taken out: a question may use the word "answer" or name one of its own options.
 */
export function cleanQuestionStem(text: string, options?: string[] | null): string {
  let t = (text || "").replace(/\r\n/g, "\n").trim();
  if (!t) return "";

  // A line that starts with "Answer:", or "Answer: B" / "Answer: Delhi" at the very end
  t = t.replace(/^[ \t]*(?:(?:correct|right|model)\s+)?(?:answer|ans|solution)\s*(?:key)?\s*[:\-–.][^\n]*$/gim, "");
  const list = (options ?? []).map((o) => o.trim()).filter(Boolean);
  const escaped = list.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"));
  const given = ["\\(?[A-F]\\)?", ...escaped].join("|");
  t = t.replace(
    new RegExp(`\\s+(?:(?:correct|right|model)\\s+)?(?:answer|ans|solution)\\s*(?:key)?\\s*[:\\-–.]\\s*(?:[A-F][).]\\s*)?(?:${given})\\.?\\s*$`, "i"),
    "",
  );
  t = t.replace(/^\s*[A-F]\)\s*.+$/gim, "");
  t = t.replace(/^\s*Option\s+\d+\s*[.):\-]\s*.+$/gim, "");

  if ((t.match(/[A-F]\)/gi) || []).length >= 2) {
    t = t.replace(/\s+[A-F]\)\s+.+$/gi, "");
  }

  // The full list of options, in order, after the question
  if (list.length >= 2) {
    t = t.trim().replace(new RegExp(`\\s+${escaped.join("\\s+")}$`, "i"), "");
  }

  return t.replace(/\s+/g, " ").trim();
}
