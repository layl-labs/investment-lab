// 말풍선/미리보기용 — 마크다운 문법을 걷어내고 읽을 수 있는 평문만 남긴다.
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^[|\s:-]+$/gm, '')
    .replace(/^\s*\|(.+)\|?\s*$/gm, (_, inner: string) =>
      inner.split('|').map(cell => cell.trim()).filter(Boolean).join(' '))
    .replace(/\|/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
}
