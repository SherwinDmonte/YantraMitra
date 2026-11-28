/**
 * Canonical form of a machine error/alarm code, used to group and search codes
 * regardless of how a user typed them: "e-012", "E 012" and "E012" → "E012".
 * (The AI service applies a richer normalisation for retrieval in Phase 7.)
 */
export function normalizeErrorCode(code) {
  return String(code)
    .toUpperCase()
    .replace(/[\s\-_.:/]+/g, '')
    .slice(0, 50);
}
