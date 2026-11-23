export function summarizeLesson(
  statuses: ("correct" | "incorrect")[],
  isReview = false,
) {
  const correct = statuses.filter((status) => status === "correct").length;
  return {
    total: statuses.length,
    correct,
    percent:
      statuses.length === 0 ? 0 : Math.round((correct / statuses.length) * 100),
    xp: isReview ? 0 : correct * 10,
  };
}
