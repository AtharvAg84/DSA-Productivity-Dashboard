(() => {
  "use strict";

  function prepare(target) {
    const logger = window.DSA_JOURNEY_LOG;
    if (!logger || typeof logger.prepareTargetEntry !== "function")
      return Promise.resolve({
        ok: false,
        error: "The Daily Log is not ready. Refresh and try again.",
      });
    return logger.prepareTargetEntry(target);
  }

  function create(target, activity, options) {
    const logger = window.DSA_JOURNEY_LOG;
    if (!logger || typeof logger.createTargetEntry !== "function")
      return { ok: false, error: "The Daily Log is not ready. Refresh and try again." };
    return logger.createTargetEntry(target, activity, options);
  }

  function remove(targetId, entryId, legacyIds) {
    const logger = window.DSA_JOURNEY_LOG;
    if (!logger || typeof logger.removeTargetEntry !== "function")
      return { ok: false, error: "The Daily Log is not ready. Refresh and try again." };
    return logger.removeTargetEntry(targetId, entryId, legacyIds);
  }

  function readEntry(entryId) {
    return window.DSA_JOURNEY_LOG?.getEntry(entryId) || null;
  }

  function readEntryForTarget(targetId, legacyIds) {
    return window.DSA_JOURNEY_LOG?.getEntryForTarget(targetId, legacyIds) || null;
  }

  function findProblemOnDate(target, practiceDate) {
    const logger = window.DSA_JOURNEY_LOG;
    if (!logger || typeof logger.findProblemOnDate !== "function")
      return { ok: false, error: "The Daily Log is not ready. Refresh and try again." };
    return logger.findProblemOnDate(target, practiceDate);
  }

  function findProblemInCurrentMonth(target) {
    const logger = window.DSA_JOURNEY_LOG;
    if (!logger || typeof logger.findProblemInCurrentMonth !== "function")
      return null;
    return logger.findProblemInCurrentMonth(target);
  }

  window.DSA_TARGET_DAILY_LOG = {
    prepare,
    create,
    remove,
    readEntry,
    readEntryForTarget,
    findProblemOnDate,
    findProblemInCurrentMonth,
  };
})();
