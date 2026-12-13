const SECRET_PATTERNS = [
  /\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
  /(authorization\s*[:=]\s*bearer\s+)[^\s,;]+/gi,
  /((?:api[_-]?key|secret|password|access[_-]?token|refresh[_-]?token)\s*[:=]\s*)["']?[^"'\s,;}]+/gi
];
export function redactSensitiveText(value: string) {
  let safe = value;
  for (const pattern of SECRET_PATTERNS) {
    safe = safe.replace(pattern, (_match, prefix) => prefix ? prefix + "[REDACTED]" : "[REDACTED]");
  }
  return safe.slice(0, 8000);
}
