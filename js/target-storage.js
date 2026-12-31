(() => {
  "use strict";

  const KEY = "dsa.tracker.targets.v1";
  const slug = (value) =>
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const canonicalUrl = (value) => {
    try {
      const url = new URL(value);
      url.hash = "";
      url.pathname = url.pathname.replace(/\/+$/, "") || "/";
      url.searchParams.sort();
      return url.href;
    } catch {
      return String(value).trim();
    }
  };
  const canonicalKey = (row) =>
    `${row.platform.toLowerCase()}|${row.url ? canonicalUrl(row.url) : slug(row.title)}`;
  const legacyId = (platform, title) => `target-${slug(platform)}-${slug(title)}`;
  const rows = window.DSA_TARGET_SOURCE_ROWS || [];
  const imported = new Map();
  const usedTargetIds = new Set();
  const targetId = (platform, title, key) => {
    const baseId = legacyId(platform, title);
    if (!usedTargetIds.has(baseId)) {
      usedTargetIds.add(baseId);
      return baseId;
    }
    let hash = 2166136261;
    for (const character of key) {
      hash ^= character.charCodeAt(0);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    const stem = `${baseId}-${hash.toString(36)}`;
    let candidate = stem;
    let suffix = 2;
    while (usedTargetIds.has(candidate)) candidate = `${stem}-${suffix++}`;
    usedTargetIds.add(candidate);
    return candidate;
  };
  const defaultState = () => ({
    completed: false,
    logEntryId: "",
    linkedExistingEntry: false,
    customUrl: "",
    activity: "New",
    completionType: "",
    actualPracticeDate: "",
    retrospectiveLoggedAt: "",
    note: "",
    updatedAt: "",
  });
  let persistenceError = "";

  for (const row of rows) {
    const key = canonicalKey(row);
    let target = imported.get(key);
    if (!target) {
      target = {
        id: targetId(row.platform, row.title, key),
        title: row.title,
        platform: row.platform,
        url: row.url || "",
        topics: [...(row.topics || [])],
        difficulty: row.difficulty || "",
        sourceRefs: [],
        assignmentDates: [],
        legacyIds: new Set(),
      };
      imported.set(key, target);
    }
    target.legacyIds.add(legacyId(row.platform, row.title));
    for (const id of row.legacyTargetIds || []) target.legacyIds.add(id);
    if (row.url && target.url && row.url !== target.url)
      throw new Error(`Conflicting source URLs for ${row.platform}: ${row.title}`);
    target.url = target.url || row.url || "";
    target.topics = [...new Set([...target.topics, ...(row.topics || [])])];
    target.difficulty = target.difficulty || row.difficulty || "";
    target.sourceRefs.push({
      sheet: row.sheet,
      sourceTitle: row.title,
      assignedDate: row.date,
      sourceOrder: row.order,
      originalUrl: row.url || "",
      category: row.label || "",
      rating: row.rating ?? null,
      notes: row.sourceNote || "",
      weekFocus: row.weekFocus || "",
    });
    target.assignmentDates.push(row.date);
  }

  for (const target of imported.values()) {
    target.legacyIds = [...target.legacyIds];
    target.sourceRefs.sort(
      (a, b) => a.assignedDate.localeCompare(b.assignedDate) || a.sourceOrder - b.sourceOrder,
    );
    target.assignmentDates = [...new Set(target.assignmentDates.filter(Boolean))].sort();
  }

  let stateById = new Map();

  function load() {
    let stored;
    try {
      const raw = localStorage.getItem(KEY);
      stored = raw ? JSON.parse(raw) : { version: 1, targets: [] };
    } catch (error) {
      throw new Error(`Could not read saved target progress: ${error.message}`);
    }
    if (
      !stored ||
      stored.version !== 1 ||
      !Array.isArray(stored.targets)
    )
      throw new Error("Saved target progress has an unsupported format.");

    stateById = new Map();
    for (const item of stored.targets) {
      if (!item || typeof item.id !== "string") continue;
      stateById.set(item.id, {
        completed: item.completed === true,
        logEntryId: typeof item.logEntryId === "string" ? item.logEntryId : "",
        linkedExistingEntry: item.linkedExistingEntry === true,
        customUrl: typeof item.customUrl === "string" ? item.customUrl : "",
        activity:
          item.activity === "Revised"
            ? "Revised"
            : item.activity === "New"
              ? "New"
              : "",
        completionType:
          item.completionType === "retrospective"
            ? "retrospective"
            : item.completed
              ? "normal"
              : "",
        actualPracticeDate:
          typeof item.actualPracticeDate === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(item.actualPracticeDate)
            ? item.actualPracticeDate
            : "",
        retrospectiveLoggedAt:
          typeof item.retrospectiveLoggedAt === "string"
            ? item.retrospectiveLoggedAt
            : "",
        note: typeof item.note === "string" ? item.note.slice(0, 150) : "",
        updatedAt:
          typeof item.updatedAt === "string" ? item.updatedAt : "",
      });
    }

    let changed = !localStorage.getItem(KEY);
    for (const target of imported.values()) {
      const current = stateById.get(target.id);
      const previousStates = target.legacyIds
        .filter((id) => id !== target.id)
        .map((id) => stateById.get(id))
        .filter(Boolean);
      const completedState = previousStates.find((state) => state.completed);
      if (!current || (completedState && !current.completed)) {
        const selected = completedState || current || defaultState();
        stateById.set(target.id, {
          ...selected,
          customUrl: current?.customUrl || selected.customUrl || "",
        });
        changed = true;
      }
    }
    if (changed && !persist())
      throw new Error("Could not save imported targets in this browser.");
  }

  function persist() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          version: 1,
          targets: [...stateById].map(([id, state]) => ({ id, ...state })),
        }),
      );
      persistenceError = "";
      window.dispatchEvent(
        new CustomEvent("dsa:local-data-changed", {
          detail: { kind: "targets" },
        }),
      );
      return true;
    } catch (error) {
      persistenceError = error.message || "Browser storage is unavailable.";
      return false;
    }
  }

  function getAll() {
    return [...imported.values()].map((target) => {
      const state = stateById.get(target.id) || {};
      return {
        ...target,
        ...state,
        url: state.customUrl || target.url,
        missingSourceUrl: !target.url && !state.customUrl,
      };
    });
  }

  function getById(id) {
    return getAll().find((target) => target.id === id) || null;
  }

  function update(id, patch) {
    if (![...imported.values()].some((target) => target.id === id))
      return false;
    if (
      Object.prototype.hasOwnProperty.call(patch, "note") &&
      (typeof patch.note !== "string" || patch.note.length > 150)
    )
      return false;
    if (
      Object.prototype.hasOwnProperty.call(patch, "completionType") &&
      !["", "normal", "retrospective"].includes(patch.completionType)
    )
      return false;
    const current = stateById.get(id) || defaultState();
    const next = new Map(stateById);
    next.set(id, {
      ...current,
      ...patch,
      updatedAt:
        typeof patch.updatedAt === "string"
          ? patch.updatedAt
          : new Date().toISOString(),
    });
    const previous = stateById;
    stateById = next;
    if (persist()) return true;
    stateById = previous;
    return false;
  }

  function reconcile(readEntry, readEntryForTarget) {
    const next = new Map(stateById);
    let changed = false;
    for (const [id, state] of stateById) {
      if (!state.completed || !state.logEntryId) continue;
      const byId = readEntry(state.logEntryId);
      const target = imported.get(id);
      const legacyIds = target?.legacyIds || [];
      const linkedProblem = byId?.problems?.find(
        (problem) =>
          problem.targetId === id ||
          legacyIds.includes(problem.targetId),
      );
      const completionType =
        linkedProblem?.completionType === "retrospective" ||
        byId?.completionType === "retrospective"
          ? "retrospective"
          : "normal";
      if (byId && state.linkedExistingEntry) {
        const nextState = {
          ...state,
          completionType: "retrospective",
          actualPracticeDate: byId.d || state.actualPracticeDate || "",
        };
        if (
          nextState.completionType !== state.completionType ||
          nextState.actualPracticeDate !== state.actualPracticeDate
        ) {
          next.set(id, nextState);
          changed = true;
        }
        continue;
      }
      if (
        byId &&
        (byId.targetId === id ||
          byId.targetIds?.includes(id) ||
          legacyIds.some(
            (legacy) => byId.targetId === legacy || byId.targetIds?.includes(legacy),
          ))
      ) {
        const nextState = {
          ...state,
          completionType,
          actualPracticeDate: byId.d || state.actualPracticeDate || "",
          retrospectiveLoggedAt:
            byId.retrospectiveLoggedAt || state.retrospectiveLoggedAt || "",
        };
        if (
          nextState.completionType !== state.completionType ||
          nextState.actualPracticeDate !== state.actualPracticeDate ||
          nextState.retrospectiveLoggedAt !== state.retrospectiveLoggedAt
        ) {
          next.set(id, nextState);
          changed = true;
        }
        continue;
      }
      const replacement = readEntryForTarget(id, legacyIds);
      if (replacement) {
        const replacementProblem = replacement.problems?.find(
          (problem) =>
            problem.targetId === id ||
            legacyIds.includes(problem.targetId),
        );
        const replacementType =
          replacementProblem?.completionType === "retrospective" ||
          replacement.completionType === "retrospective"
            ? "retrospective"
            : "normal";
        const nextState = {
          ...state,
          logEntryId: replacement.id,
          completionType: replacementType,
          actualPracticeDate: replacement.d || state.actualPracticeDate || "",
          retrospectiveLoggedAt:
            replacement.retrospectiveLoggedAt ||
            state.retrospectiveLoggedAt ||
            "",
        };
        if (
          nextState.logEntryId !== state.logEntryId ||
          nextState.completionType !== state.completionType ||
          nextState.actualPracticeDate !== state.actualPracticeDate ||
          nextState.retrospectiveLoggedAt !== state.retrospectiveLoggedAt
        ) {
          next.set(id, nextState);
          changed = true;
        }
        continue;
      }
      next.set(id, {
        ...state,
        completed: false,
        logEntryId: "",
        completionType: "",
        linkedExistingEntry: false,
        actualPracticeDate: "",
        retrospectiveLoggedAt: "",
      });
      changed = true;
    }
    if (!changed) return true;
    const previous = stateById;
    stateById = next;
    if (persist()) return true;
    stateById = previous;
    return false;
  }

  window.DSA_TARGET_STORAGE = {
    load,
    getAll,
    getById,
    update,
    reconcile,
    get persistenceError() {
      return persistenceError;
    },
    get assignmentDates() {
      return [...new Set([...imported.values()].flatMap((target) => target.assignmentDates))].sort();
    },
  };
})();
