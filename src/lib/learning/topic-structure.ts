export type Topic = { title: string; firstPage: number; lastPage: number };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid_structure');
  return value as Record<string, unknown>;
}

function pageNumber(value: unknown, limit: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > limit) throw new Error('invalid_page');
  return value;
}

export function validateTopics(value: unknown, pages: number): Topic[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > pages) throw new Error('invalid_topics');
  const covered = new Set<number>();
  const topics = value.map(entry => {
    const { title, firstPage, lastPage } = object(entry);
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 160 || /[\x00-\x1f\x7f]/u.test(title)) throw new Error('invalid_title');
    const first = pageNumber(firstPage, pages), last = pageNumber(lastPage, pages);
    if (first > last) throw new Error('invalid_range');
    for (let page = first; page <= last; page++) {
      if (covered.has(page)) throw new Error('overlapping_pages');
      covered.add(page);
    }
    return { title: title.trim(), firstPage: first, lastPage: last };
  });
  if (covered.size !== pages) throw new Error('unassigned_pages');
  return topics;
}

export function proposeTopics(pages: { page: number; text: string; warnings: string[] }[]) {
  const topics: Topic[] = [{ title: 'Тема 1', firstPage: 1, lastPage: pages.length }];
  const candidates: number[] = [];
  for (const { page, text, warnings } of pages) {
    if (warnings.length) continue;
    const heading = text.trimStart().split(/\r?\n/u, 1)[0].trim().replace(/\s+/gu, ' ');
    if (heading.length > 160 || /[\x00-\x1f\x7f]/u.test(heading) ||
        !/^(?:глава|раздел|лекция|тема|chapter|section|lecture)\s+\d+(?:[.\s:)–—-]|$)/iu.test(heading)) continue;
    candidates.push(page);
    if (page === 1) {
      topics[0].title = heading;
    } else {
      topics[topics.length - 1].lastPage = page - 1;
      topics.push({ title: heading, firstPage: page, lastPage: pages.length });
    }
  }
  return { topics, candidates };
}
