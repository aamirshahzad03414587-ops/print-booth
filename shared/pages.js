function blankPage(number) {
  return {
    id: `page-${number}`,
    number,
    kind: "grid",
    slots: [null, null, null, null],
    print: null,
  };
}

function slotFromJob(job) {
  return {
    jobId: job.id,
    nickname: job.nickname || job.username || "Viewer",
    username: job.username || "viewer",
    avatarUrl: job.avatarUrl || "",
    avatarFallback: job.avatarFallback || "",
    giftName: job.giftName || "Gift",
    coins: job.coins || 0,
  };
}

function remember(finished, page) {
  return [...finished, page].slice(-40);
}

export function createState() {
  return { pageNumber: 1, current: blankPage(1), finished: [] };
}

export function isLargeKind(kind) {
  return kind === "big" || kind === "vip" || kind === "full";
}

export function isBlank(page) {
  if (!page) return true;
  if (isLargeKind(page.kind)) return !page.print;
  return !(page.slots || []).some(Boolean);
}

export function isFull(page) {
  if (!page) return false;
  if (isLargeKind(page.kind)) return Boolean(page.print);
  return (page.slots || []).length > 0 && page.slots.every(Boolean);
}

export function filledNames(page) {
  if (!page) return [];
  if (isLargeKind(page.kind)) {
    const name = page.print?.nickname || page.print?.username;
    return name ? [name] : [];
  }
  return (page.slots || []).filter(Boolean).map((slot) => slot.nickname || slot.username);
}

function eject(state, reason) {
  const page = state.current;
  return {
    state: {
      pageNumber: state.pageNumber + 1,
      current: blankPage(state.pageNumber + 1),
      finished: remember(state.finished, page),
    },
    effects: [{ type: "eject", page, reason }],
  };
}

export function reduce(state, action) {
  if (!action || action.type === "eject-partial") {
    if (isBlank(state.current)) return { state, effects: [] };
    return eject(state, "partial");
  }

  if (action.type !== "job" || !action.job) return { state, effects: [] };

  const job = action.job;
  let next = state;
  const effects = [];

  if (!isBlank(next.current) && isFull(next.current)) {
    const ejected = eject(next, "full");
    effects.push(...ejected.effects);
    next = ejected.state;
  }

  if (isLargeKind(job.kind)) {
    if (!isBlank(next.current)) {
      const ejected = eject(next, "before-full");
      effects.push(...ejected.effects);
      next = ejected.state;
    }
    const page = {
      id: `page-${next.pageNumber}`,
      number: next.pageNumber,
      kind: job.kind,
      slots: null,
      print: slotFromJob(job),
    };
    effects.push({ type: "feed", page, printingIndex: 0, full: true });
    effects.push({ type: "print-full", page, job });
    effects.push({ type: "eject", page, reason: "full" });
    return {
      state: {
        pageNumber: next.pageNumber + 1,
        current: blankPage(next.pageNumber + 1),
        finished: remember(next.finished, page),
      },
      effects,
    };
  }

  if (isBlank(next.current) === false && isFull(next.current)) {
    const ejected = eject(next, "full");
    effects.push(...ejected.effects);
    next = ejected.state;
  }

  const slots = next.current.slots.map((slot) => (slot ? { ...slot } : null));
  let index = slots.findIndex((slot) => !slot);
  if (index === -1) {
    const ejected = eject(next, "full");
    effects.push(...ejected.effects);
    next = ejected.state;
    slots.splice(0, slots.length, null, null, null, null);
    index = 0;
  }
  slots[index] = slotFromJob(job);
  const page = { ...next.current, kind: "grid", slots, print: null };
  if (isBlank(next.current)) {
    effects.push({ type: "feed", page, printingIndex: index, full: false });
  }
  effects.push({ type: "print-small", page, slotIndex: index, job });
  if (slots.every(Boolean)) {
    effects.push({ type: "eject", page, reason: "full" });
    return {
      state: {
        pageNumber: next.pageNumber + 1,
        current: blankPage(next.pageNumber + 1),
        finished: remember(next.finished, page),
      },
      effects,
    };
  }
  return { state: { ...next, current: page }, effects };
}

export function applyJobs(jobs) {
  let state = createState();
  const effects = [];
  for (const job of jobs) {
    const result = reduce(state, { type: "job", job });
    state = result.state;
    effects.push(...result.effects);
  }
  return { state, effects, finished: state.finished, current: state.current };
}
