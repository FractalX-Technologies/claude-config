// What a log line or an error may carry, taken out before a model or an issue sees it (shared rule 4). A net, not a
// licence to log personal data: the apps redact at the source too.
const RULES = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>'],
  [/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer <token>'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>'],
  [/\b[A-Za-z0-9_-]{32,}\b/g, '<token>'],
  // Phone and card numbers: eight or more digits, spaces, dots or dashes between them allowed.
  [/\+?\d(?:[\s.()-]*\d){7,}/g, '<number>'],
];

export function redact(text) {
  return RULES.reduce((s, [re, to]) => s.replace(re, to), String(text ?? ''));
}
