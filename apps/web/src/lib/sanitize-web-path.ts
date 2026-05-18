/** Serverda saqlanadigan virtual fayl yo‘li: `..` va bosh joylarsiz, odatda `.md`. */
export function sanitizeWebDocPath(raw: string): string {
  let p = raw.trim().replace(/\\/g, "/");
  while (p.startsWith("/")) {
    p = p.slice(1);
  }
  const segments = p.split("/").filter(Boolean);
  for (const seg of segments) {
    if (seg === ".." || seg === ".") {
      throw new Error("Path ichida «..» yoki «.» bo‘lmasin");
    }
  }
  const joined = segments.join("/");
  if (!joined) {
    throw new Error("Path bo‘sh bo‘lmasin (masalan: rules/cursor yoki docs/api.md)");
  }
  if (/\.(md|mdx|txt)$/i.test(joined)) {
    return joined;
  }
  return `${joined}.md`;
}
