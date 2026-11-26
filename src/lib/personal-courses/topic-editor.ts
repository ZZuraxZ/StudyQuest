import { validateTopics, type Topic } from "../learning/topic-structure.ts";

export function parsePersonalTopics(text: string, pageCount: number): Topic[] {
  if (text.length > 54_000) throw new Error("too_many_topic_characters");
  const topics = text.split(/\r?\n/u).filter(line => line.trim()).map(line => {
    const match = /^\s*([1-9][0-9]{0,2})(?:\s*[-–]\s*([1-9][0-9]{0,2}))?\s+(.+)$/u.exec(line);
    if (!match) throw new Error("invalid_topic_line");
    return { firstPage: Number(match[1]), lastPage: Number(match[2] ?? match[1]), title: match[3] };
  });
  const validated = validateTopics(topics, pageCount);
  if (validated.some((topic, index) => index > 0 && topic.firstPage !== validated[index - 1].lastPage + 1)) {
    throw new Error("out_of_order_topics");
  }
  return validated;
}

export function formatPersonalTopics(topics: Topic[]) {
  return topics.map(({ firstPage, lastPage, title }) =>
    `${firstPage === lastPage ? firstPage : `${firstPage}-${lastPage}`} ${title}`,
  ).join("\n");
}
