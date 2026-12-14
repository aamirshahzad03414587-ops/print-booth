export function createLikeTracker() {
  const totals = new Map();
  return {
    total(userId) {
      return totals.get(String(userId || "")) || 0;
    },
    add(userId, likeCount, threshold) {
      const id = String(userId || "");
      const step = Math.max(1, Math.floor(Number(threshold) || 0));
      const add = Math.max(0, Math.floor(Number(likeCount) || 0));
      if (!id || add === 0) return 0;
      const previous = totals.get(id) || 0;
      const next = previous + add;
      totals.set(id, next);
      return Math.floor(next / step) - Math.floor(previous / step);
    },
  };
}
