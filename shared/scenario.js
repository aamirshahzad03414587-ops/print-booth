import { GiftCounter } from "./gifts.js";
import { applyJobs } from "./pages.js";
import { normalizeSettings } from "./settings.js";

export function runScenario(events, settingsInput, options = {}) {
  const settings = normalizeSettings(settingsInput);
  const counter = new GiftCounter(settings);
  const jobs = [];
  const trace = [];
  let now = options.now ?? 1_000_000;
  const step = options.stepMs ?? 10;
  for (const event of events) {
    now += step;
    const result = counter.ingest(event, now);
    trace.push(result.status);
    jobs.push(...result.jobs);
  }
  if (options.flush) {
    now += settings.streakFlushMs;
    jobs.push(...counter.flush(now));
  }
  const pages = applyJobs(jobs);
  return { jobs, trace, ...pages, counter };
}
