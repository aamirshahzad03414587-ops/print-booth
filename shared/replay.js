export function jobsSince(buffer, lastJobId) {
  if (!lastJobId) return [];
  const index = buffer.findIndex((job) => job.id === lastJobId);
  if (index === -1) return [];
  return buffer.slice(index + 1);
}

export function pushBuffer(buffer, jobs, limit = 100) {
  buffer.push(...jobs);
  if (buffer.length > limit) buffer.splice(0, buffer.length - limit);
  return buffer;
}
