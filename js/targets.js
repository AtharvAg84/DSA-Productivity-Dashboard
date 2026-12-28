(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const parseDate = (value) => new Date(`${value}T00:00:00`);
  const formatDate = (value, options = { month: "long", day: "numeric", year: "numeric" }) =>
    parseDate(value).toLocaleDateString("en-US", options);
  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
    );
  const validLink = (value) => {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch {
      return "";
    }
  };
  const platformOrder = ["LeetCode", "Codeforces", "CodeChef"];
  let date = todayISO();
  let showUnscheduled = false;
  let filter = "all";
  let pendingActionId = "";
  let linkTargetId = "";
  let undoTargetId = "";
  let notesTargetId = "";
  let retrospectiveTargetId = "";
  let retrospectiveDuplicate = null;
  let retrospectiveExistingEntry = null;
  let completionBusy = false;
  let retrospectiveBusy = false;
  let initialized = false;

  function targetsForDate(value) {
    return window.DSA_TARGET_STORAGE.getAll()
      .filter((target) =>
        value
          ? target.sourceRefs.some((source) => source.assignedDate === value)
          : target.assignmentDates.length === 0,
      )
      .map((target) => ({
        ...target,
        daySources: target.sourceRefs.filter((source) => source.assignedDate === value),
      }))
      .sort((a, b) => {
        const platform = platformOrder.indexOf(a.platform) - platformOrder.indexOf(b.platform);
        const platformSort = platformOrder.includes(a.platform) && platformOrder.includes(b.platform)
          ? platform
          : a.platform.localeCompare(b.platform);
        return (
          platformSort ||
          Math.min(...a.daySources.map((source) => source.sourceOrder)) -
            Math.min(...b.daySources.map((source) => source.sourceOrder))
        );
      });
  }

  function planStats() {
    const all = window.DSA_TARGET_STORAGE.getAll();
    const now = todayISO();
    return {
      total: all.length,
      completed: all.filter((target) => target.completed).length,
      pending: all.filter((target) => !target.completed).length,
      overdue: all.filter(
        (target) => !target.completed && target.assignmentDates.some((day) => day < now),
      ).length,
      upcoming: all.filter(
        (target) =>
          !target.completed &&
          target.assignmentDates.length > 0 &&
          target.assignmentDates.every((day) => day > now),
      ).length,
      unscheduled: all.filter((target) => target.assignmentDates.length === 0).length,
      missingLinks: all.filter((target) => target.missingSourceUrl).length,
    };
  }

  function dayStats(targets) {
    const completed = targets.filter((target) => target.completed).length;
    return {
      total: targets.length,
      completed,
      pending: targets.length - completed,
      percent: targets.length ? Math.round((completed / targets.length) * 100) : 0,
    };
  }

  function sourceText(source) {
    const details = [
      `#${source.sourceOrder}`,
      source.category,
      source.rating != null ? `Rating ${source.rating}` : "",
    ]
      .filter(Boolean);
    return `${esc(source.sheet)}${details.length ? ` · ${details.map(esc).join(" · ")}` : ""}`;
  }

  function renderCard(target) {
    const sources = [...new Map(
      target.sourceRefs.map((source) => [
        `${source.sheet}|${source.assignedDate}|${source.sourceOrder}`,
        source,
      ]),
    ).values()];
    const tags = [
      ...target.topics.map((topic) => `<span class="target-tag">${esc(topic)}</span>`),
      target.difficulty ? `<span class="target-tag difficulty">${esc(target.difficulty)}</span>` : "",
      ...target.daySources.map((source) =>
        source.category ? `<span class="target-tag category">${esc(source.category)}</span>` : "",
      ),
      ...target.daySources
        .filter((source) => source.rating != null)
        .map((source) => `<span class="target-tag rating">Rating ${esc(source.rating)}</span>`),
    ].filter(Boolean).join("");
    const title = target.url
      ? `<a class="target-title" href="${esc(target.url)}" target="_blank" rel="noopener noreferrer">${esc(target.title)} <span aria-hidden="true">↗</span></a>`
      : `<span class="target-title">${esc(target.title)}</span>`;
    const sourceDetails = sources
      .map((source) =>
        `<li>${sourceText(source)} <span>${source.assignedDate ? esc(formatDate(source.assignedDate, { month: "short", day: "numeric" })) : "No date assigned"}</span>${source.sourceTitle !== target.title ? `<small>Listed as: ${esc(source.sourceTitle)}</small>` : ""}${source.weekFocus ? `<small>Week focus: ${esc(source.weekFocus)}</small>` : ""}${source.notes ? `<small>${esc(source.notes)}</small>` : ""}</li>`,
      )
      .join("");
    const status = target.completionType === "retrospective"
      ? "Recorded earlier"
      : target.completed
        ? "Completed"
        : "Pending";
    const action = target.completed
      ? `<button type="button" class="btn target-undo" data-target-undo="${esc(target.id)}">Undo completion</button>`
      : `<button type="button" class="btn primary target-complete" data-target-complete="${esc(target.id)}">Mark complete</button>`;
    const retrospectiveAction =
      target.completed && target.completionType === "retrospective"
        ? `<button type="button" class="btn target-retrospective" disabled>Recorded earlier</button>`
        : `<button type="button" class="btn target-retrospective" data-target-retrospective="${esc(target.id)}">Did Earlier This Month</button>`;
    return `<article class="target-card${target.completed ? " is-complete" : ""}${target.completionType === "retrospective" ? " is-retrospective" : ""}" data-target-card="${esc(target.id)}">
      <div class="target-state" aria-label="${esc(status)}">${target.completionType === "retrospective" ? "↶" : target.completed ? "✓" : ""}</div>
      <div class="target-main">
        <div class="target-heading">${title}<span class="target-status${target.completed ? " complete" : ""}${target.completionType === "retrospective" ? " retrospective" : ""}">${esc(status)}</span></div>
        <div class="target-meta"><span class="platform-badge ${esc(target.platform.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}">${esc(target.platform)}</span>${tags}</div>
        <details class="target-sources"><summary>${sources.length > 1 ? `${sources.length} source references` : "Source details"}</summary><ul>${sourceDetails}</ul></details>
        ${target.missingSourceUrl ? `<p class="target-review">Original problem URL was not included in the supplied chat.</p>` : ""}
      </div>
      <div class="target-actions">
        ${target.url ? "" : `<button type="button" class="btn target-link" data-target-link="${esc(target.id)}">${target.missingSourceUrl ? "Add link" : "Open problem"}</button>`}
        <button type="button" class="btn target-notes${target.note ? " has-note" : ""}" data-target-notes="${esc(target.id)}" aria-label="${target.note ? "Edit target note" : "Add a target note"}" title="${target.note ? "Edit saved note" : "Add a short note"}">Notes</button>
        ${retrospectiveAction}
        ${action}
      </div>
    </article>`;
  }

  function render() {
    if (!initialized) return;
    if (
      window.DSA_JOURNEY_LOG &&
      !window.DSA_TARGET_STORAGE.reconcile(
        DSA_TARGET_DAILY_LOG.readEntry,
        DSA_TARGET_DAILY_LOG.readEntryForTarget,
      )
    )
      showToast("Target and Daily Log progress could not be synchronized. Check browser storage.", true);
    $("#targetDate").value = showUnscheduled ? "" : date;
    $("#targetDate").disabled = showUnscheduled;
    $("#targetUnscheduled").setAttribute("aria-pressed", String(showUnscheduled));
    $("#targetDateLabel").textContent = showUnscheduled
      ? "No date assigned"
      : formatDate(date);
    const dayKind = showUnscheduled
      ? "Unscheduled"
      : date < todayISO()
        ? "Past"
        : date > todayISO()
          ? "Upcoming"
          : "Today";
    $("#targetPageTitle").textContent =
      dayKind === "Today"
        ? "Today's Targets"
        : dayKind === "Unscheduled"
          ? "Unscheduled Targets"
          : `${dayKind} Targets`;

    let targets;
    try {
      targets = targetsForDate(showUnscheduled ? "" : date);
    } catch (error) {
      $("#targetList").innerHTML = `<li class="target-empty">Targets could not be loaded: ${esc(error.message)}</li>`;
      return;
    }
    const stats = dayStats(targets);
    $("#targetDateContext").textContent = showUnscheduled
      ? "Needs date review"
      : dayKind === "Past"
        ? stats.total
          ? stats.pending
            ? "Past incomplete"
            : "Completed"
          : "No targets"
        : dayKind;
    $("#targetCompletionText").textContent = `${stats.completed} of ${stats.total} completed`;
    $("#targetPendingCount").textContent = `${stats.pending} pending`;
    $("#targetProgress").style.width = `${stats.percent}%`;
    $("#targetProgress").setAttribute("aria-valuenow", String(stats.percent));
    $("#targetProgress").setAttribute("aria-label", `${stats.percent}% complete`);

    const summary = planStats();
    $("#targetPlanSummary").innerHTML = `
      <div><span>Plan progress</span><strong>${summary.completed} / ${summary.total}</strong><small>${summary.total ? Math.round((summary.completed / summary.total) * 1000) / 10 : 0}% completed</small></div>
      <div><span>Pending</span><strong>${summary.pending}</strong><small>Across all imported sheets</small></div>
      <div><span>Overdue</span><strong>${summary.overdue}</strong><small>Past targets still open</small></div>
      <div><span>Upcoming</span><strong>${summary.upcoming}</strong><small>Future assigned targets</small></div>
      <div><span>Unscheduled</span><strong>${summary.unscheduled}</strong><small>Need a calendar date</small></div>
      <div class="target-review-summary"><span>Links to review</span><strong>${summary.missingLinks}</strong><small>Not supplied in the chat</small></div>`;
    const sourceNotes = window.DSA_TARGET_SOURCE_NOTES || {};
    const sourceRows = window.DSA_TARGET_SOURCE_ROWS || [];
    const undatedAppearances = sourceRows.filter((source) => !source.date).length;
    $("#targetSourceNote").textContent =
      `${sourceRows.length} question appearances were imported from the supplied sheets, including ${undatedAppearances} without fixed dates. Repeated platform/title/URL entries share one target and keep their original source references. Supplied problem URLs are preserved; individual topic tags and LeetCode difficulty were not provided.` +
      (sourceNotes.unavailableReferencedSheet
        ? ` ${sourceNotes.unavailableReferencedSheet}`
        : "");

    if (!stats.total) {
      $("#targetList").innerHTML = showUnscheduled
        ? `<li class="target-empty"><strong>Every imported target has an assigned date.</strong><span>Choose a date in the plan or use the arrows to browse targets.</span></li>`
        : `<li class="target-empty"><strong>No targets assigned for ${esc(formatDate(date))}.</strong><span>Choose a date in the plan or use the arrows to browse assigned days.</span></li>`;
      return;
    }

    const visibleTargets = targets.filter((target) =>
      filter === "all" ||
      (filter === "completed" && target.completed) ||
      (filter === "pending" && !target.completed),
    );
    if (!visibleTargets.length) {
      $("#targetList").innerHTML = `<li class="target-empty">No ${esc(filter)} targets in this view. <button type="button" class="btn" data-target-filter-reset>Show all targets</button></li>`;
      return;
    }
    const groups = new Map();
    for (const target of visibleTargets) {
      if (!groups.has(target.platform)) groups.set(target.platform, []);
      groups.get(target.platform).push(target);
    }
    const html = [...groups].map(([platform, items]) => {
      const groupStats = dayStats(targets.filter((target) => target.platform === platform));
      return `<li class="target-group"><div class="target-group-heading"><h2>${esc(platform)}</h2><span>${groupStats.completed} / ${groupStats.total}</span></div>${items.map(renderCard).join("")}</li>`;
    }).join("");
    $("#targetList").innerHTML = html;
  }

  function showToast(message, bad = false) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.className = `toast show${bad ? " bad" : ""}`;
    clearTimeout(showToast.timeout);
    showToast.timeout = setTimeout(() => toast.classList.remove("show"), 4200);
  }

  function updateDate(value) {
    date = value;
    render();
  }

  function syncLogState() {
    if (!window.DSA_TARGET_STORAGE.reconcile(
      DSA_TARGET_DAILY_LOG.readEntry,
      DSA_TARGET_DAILY_LOG.readEntryForTarget,
    ))
      showToast("A deleted Daily Log entry could not be synchronized with Targets. Check browser storage.", true);
    render();
  }

  function openCompletion(id) {
    const target = window.DSA_TARGET_STORAGE.getById(id);
    if (!target || target.completed || target.logEntryId) {
      syncLogState();
      return;
    }
    pendingActionId = id;
    $("#targetCompletionName").textContent = target.title;
    $("#targetCompletionStatus").textContent = "";
    $("#targetCompletionForm").reset();
    $("#targetConfirmComplete").disabled = true;
    $("#targetCompletionDialog").showModal();
  }

  function closeCompletion() {
    if (completionBusy) return;
    $("#targetCompletionDialog").close();
    $("#targetCompletionForm").reset();
    $("#targetConfirmComplete").disabled = true;
    $("#targetCompletionStatus").textContent = "";
    pendingActionId = "";
  }

  function closeNotes() {
    $("#targetNotesDialog").close();
    notesTargetId = "";
  }

  function closeRetrospective() {
    if (retrospectiveBusy) return;
    $("#targetRetrospectiveDialog").close();
    retrospectiveTargetId = "";
    retrospectiveDuplicate = null;
    retrospectiveExistingEntry = null;
  }

  function setCompletionBusy(busy) {
    completionBusy = busy;
    $("#targetConfirmComplete").disabled =
      busy || !new FormData($("#targetCompletionForm")).get("activity");
    $("#targetCompletionCancel").disabled = busy;
    $("#targetCompletionCancelBottom").disabled = busy;
    $("#targetCompletionForm")
      .querySelectorAll('input[name="activity"]')
      .forEach((input) => {
        input.disabled = busy;
      });
    $("#targetCompletionStatus").textContent = busy
      ? "Validating question details and saving to the Daily Log…"
      : "";
  }

  async function confirmCompletion(event) {
    event.preventDefault();
    const activity = new FormData($("#targetCompletionForm")).get("activity");
    const target = window.DSA_TARGET_STORAGE.getById(pendingActionId);
    if (!target || !["New", "Revised"].includes(activity) || completionBusy)
      return;
    setCompletionBusy(true);
    try {
      const prepared = await DSA_TARGET_DAILY_LOG.prepare(target);
      if (!prepared.ok) {
        setCompletionBusy(false);
        showToast(prepared.error || "Target information could not be validated.", true);
        return;
      }
      const result = DSA_TARGET_DAILY_LOG.create(prepared.target, activity, {
        completionType: "normal",
      });
      if (!result.ok) {
        setCompletionBusy(false);
        showToast(result.error || "The Daily Log entry could not be saved.", true);
        return;
      }
      if (!window.DSA_TARGET_STORAGE.update(target.id, {
        completed: true,
        logEntryId: result.id,
        linkedExistingEntry: false,
        activity,
        completionType: result.completionType || "normal",
        actualPracticeDate: result.actualPracticeDate || todayISO(),
        retrospectiveLoggedAt: result.retrospectiveLoggedAt || "",
      })) {
        const rollback = result.existing
          ? { ok: false }
          : DSA_TARGET_DAILY_LOG.remove(target.id, result.id);
        setCompletionBusy(false);
        showToast(
          rollback.ok
            ? "Target progress could not be saved. The Daily Log entry was rolled back."
            : "Target progress could not be saved. The Daily Log entry remains linked and will be reused on retry.",
          true,
        );
        closeCompletion();
        render();
        return;
      }
      setCompletionBusy(false);
      closeCompletion();
      render();
      showToast(
        prepared.metadataReview
          ? `${target.title} added to the Daily Log as ${activity}. ${prepared.warning}`
          : `${target.title} added to the Daily Log as ${activity}.`,
      );
    } catch (error) {
      setCompletionBusy(false);
      showToast(
        `Target completion failed: ${error.message || "unknown error"}. No completion was recorded.`,
        true,
      );
    }
  }

  function openNotes(id) {
    const target = window.DSA_TARGET_STORAGE.getById(id);
    if (!target) return;
    notesTargetId = id;
    $("#targetNotesName").textContent = target.title;
    $("#targetNotesValue").value = target.note || "";
    $("#targetNotesCount").textContent = `${$("#targetNotesValue").value.length}/150`;
    $("#targetNotesError").textContent = "";
    $("#targetNotesDialog").showModal();
    $("#targetNotesValue").focus();
  }

  function saveNotes(event) {
    event.preventDefault();
    const note = $("#targetNotesValue").value;
    if (note.length > 150) {
      $("#targetNotesError").textContent = "Notes can be no longer than 150 characters.";
      return;
    }
    if (!window.DSA_TARGET_STORAGE.update(notesTargetId, { note })) {
      $("#targetNotesError").textContent =
        "The note could not be saved in this browser.";
      return;
    }
    $("#targetNotesDialog").close();
    notesTargetId = "";
    render();
    showToast("Target note saved.");
  }

  function setRetrospectiveDuplicate(duplicate) {
    retrospectiveDuplicate = duplicate;
    const warning = $("#targetRetrospectiveDuplicate");
    const confirm = $("#targetRetrospectiveDuplicateConfirm");
    confirm.hidden = !duplicate;
    confirm.querySelector("input").checked = false;
    warning.textContent = duplicate
      ? `This problem is already in the Daily Log for ${formatDate(duplicate.practiceDate)}. Review it before creating another entry.`
      : "";
    $("#targetRetrospectiveStatus").textContent = duplicate
      ? `Existing entry: ${duplicate.entryId}. A separate entry requires explicit confirmation.`
      : "";
    updateRetrospectiveSubmit();
  }

  function updateRetrospectiveSubmit() {
    const activity = new FormData($("#targetRetrospectiveForm")).get("activity");
    const dateValue = $("#targetRetrospectiveDate").value;
    const target = window.DSA_TARGET_STORAGE.getById(retrospectiveTargetId);
    if (retrospectiveExistingEntry) {
      $("#targetConfirmRetrospective").disabled =
        retrospectiveBusy || !target || target.completed;
      return;
    }
    const dateValid =
      dateValue &&
      dateValue.slice(0, 7) === todayISO().slice(0, 7) &&
      dateValue < todayISO();
    $("#targetConfirmRetrospective").disabled =
      retrospectiveBusy ||
      !target ||
      target.completed ||
      !dateValid ||
      !["New", "Revised"].includes(activity) ||
      (!!retrospectiveDuplicate &&
        !$("#targetRetrospectiveDuplicateConfirm input").checked);
  }

  function updateRetrospectiveDate() {
    const target = window.DSA_TARGET_STORAGE.getById(retrospectiveTargetId);
    const dateValue = $("#targetRetrospectiveDate").value;
    const duplicate =
      target && dateValue
        ? DSA_TARGET_DAILY_LOG.findProblemOnDate(target, dateValue)
        : null;
    const match = duplicate?.entryId ? duplicate : null;
    if (
      match?.entryId !== retrospectiveDuplicate?.entryId ||
      match?.practiceDate !== retrospectiveDuplicate?.practiceDate
    )
      setRetrospectiveDuplicate(match);
    else updateRetrospectiveSubmit();
  }

  function openRetrospective(id) {
    const target = window.DSA_TARGET_STORAGE.getById(id);
    if (!target) return;
    retrospectiveTargetId = id;
    retrospectiveExistingEntry =
      DSA_TARGET_DAILY_LOG.findProblemInCurrentMonth(target);
    $("#targetRetrospectiveForm").reset();
    retrospectiveDuplicate = null;
    $("#targetRetrospectiveName").textContent = target.title;
    $("#targetRetrospectiveExisting").hidden = !retrospectiveExistingEntry;
    $("#targetRetrospectiveExisting").textContent = retrospectiveExistingEntry
      ? `Already in your Daily Log on ${formatDate(retrospectiveExistingEntry.practiceDate)} as ${retrospectiveExistingEntry.activity}. This will link that entry; no date or practice type is needed, and no new chart count will be added.`
      : "";
    $("#targetRetrospectiveDateFields").hidden =
      !!retrospectiveExistingEntry;
    $("#targetRetrospectiveActivityFields").hidden =
      !!retrospectiveExistingEntry;
    $("#targetRetrospectiveDuplicate").hidden =
      !!retrospectiveExistingEntry;
    $("#targetRetrospectiveDuplicateConfirm").hidden =
      !!retrospectiveExistingEntry;
    $("#targetConfirmRetrospective").textContent =
      retrospectiveExistingEntry
        ? "Link existing Daily Log entry"
        : "Confirm earlier practice";
    $("#targetRetrospectiveDate").min = `${todayISO().slice(0, 7)}-01`;
    const yesterday = parseDate(todayISO());
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayISO = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
    $("#targetRetrospectiveDate").max = yesterdayISO;
    $("#targetRetrospectiveDate").value = "";
    $("#targetRetrospectiveDuplicate").textContent = "";
    $("#targetRetrospectiveDuplicateConfirm").hidden = true;
    $("#targetRetrospectiveStatus").textContent = target.completed
      ? target.completionType === "retrospective"
        ? "This target is already recorded retrospectively."
        : "This target has a normal completion. Undo it before recording a retrospective completion; it will not be overwritten."
      : "";
    $("#targetConfirmRetrospective").disabled =
      !!target.completed ||
      (!retrospectiveExistingEntry &&
        yesterdayISO < `${todayISO().slice(0, 7)}-01`);
    $("#targetRetrospectiveForm")
      .querySelectorAll('input[name="activity"], #targetRetrospectiveDate, #targetRetrospectiveDuplicateConfirm input')
      .forEach((input) => {
        input.disabled = !!target.completed || !!retrospectiveExistingEntry;
      });
    if (yesterdayISO < `${todayISO().slice(0, 7)}-01`)
      $("#targetRetrospectiveStatus").textContent =
        "There is no earlier date available in this month yet.";
    updateRetrospectiveSubmit();
    $("#targetRetrospectiveDialog").showModal();
  }

  function setRetrospectiveBusy(busy) {
    retrospectiveBusy = busy;
    $("#targetRetrospectiveCancel").disabled = busy;
    $("#targetRetrospectiveCancelBottom").disabled = busy;
    $("#targetRetrospectiveForm")
      .querySelectorAll('input[name="activity"], #targetRetrospectiveDate, #targetRetrospectiveDuplicateConfirm input')
      .forEach((input) => {
        input.disabled = busy || !!window.DSA_TARGET_STORAGE.getById(retrospectiveTargetId)?.completed;
      });
    $("#targetRetrospectiveStatus").textContent = busy
      ? "Validating question details and saving the actual practice date…"
      : "";
    updateRetrospectiveSubmit();
  }

  async function confirmRetrospective(event) {
    event.preventDefault();
    if (retrospectiveBusy) return;
    const target = window.DSA_TARGET_STORAGE.getById(retrospectiveTargetId);
    if (retrospectiveExistingEntry) {
      if (!target || target.completed) {
        $("#targetRetrospectiveStatus").textContent =
          "This target already has a completion. Undo it before linking an earlier practice.";
        return;
      }
      const currentMatch =
        DSA_TARGET_DAILY_LOG.findProblemInCurrentMonth(target);
      if (
        !currentMatch ||
        currentMatch.entryId !== retrospectiveExistingEntry.entryId
      ) {
        $("#targetRetrospectiveStatus").textContent =
          "The matching Daily Log entry is no longer available. Close this dialog and try again.";
        return;
      }
      const linkedAt = new Date().toISOString();
      if (
        !window.DSA_TARGET_STORAGE.update(target.id, {
          completed: true,
          logEntryId: currentMatch.entryId,
          linkedExistingEntry: true,
          activity: currentMatch.activity,
          completionType: "retrospective",
          actualPracticeDate: currentMatch.practiceDate,
          retrospectiveLoggedAt: linkedAt,
        })
      ) {
        $("#targetRetrospectiveStatus").textContent =
          "The existing entry could not be linked because browser storage is unavailable.";
        return;
      }
      closeRetrospective();
      render();
      showToast(
        `${target.title} linked to its existing ${currentMatch.activity} entry from ${formatDate(currentMatch.practiceDate)}. No extra question was counted.`,
      );
      return;
    }
    const practiceDate = $("#targetRetrospectiveDate").value;
    const activity = new FormData($("#targetRetrospectiveForm")).get("activity");
    const dateValid =
      practiceDate &&
      practiceDate.slice(0, 7) === todayISO().slice(0, 7) &&
      practiceDate < todayISO();
    if (!target || target.completed) {
      $("#targetRetrospectiveStatus").textContent =
        "This target already has a completion. Undo it before recording an earlier practice.";
      return;
    }
    if (!dateValid || !["New", "Revised"].includes(activity)) {
      $("#targetRetrospectiveStatus").textContent =
        "Choose an earlier date in this month and select New or Revised.";
      return;
    }
    const duplicateResult = DSA_TARGET_DAILY_LOG.findProblemOnDate(
      target,
      practiceDate,
    );
    const duplicate = duplicateResult?.entryId ? duplicateResult : null;
    const allowDuplicate =
      !!duplicate &&
      $("#targetRetrospectiveDuplicateConfirm input").checked;
    if (duplicate && !allowDuplicate) {
      $("#targetRetrospectiveStatus").textContent =
        "Confirm explicitly if you still want a separate entry for this already-logged practice.";
      return;
    }
    setRetrospectiveBusy(true);
    try {
      const prepared = await DSA_TARGET_DAILY_LOG.prepare(target);
      if (!prepared.ok) {
        setRetrospectiveBusy(false);
        showToast(prepared.error || "Target information could not be validated.", true);
        return;
      }
      const loggedAt = new Date().toISOString();
      const result = DSA_TARGET_DAILY_LOG.create(prepared.target, activity, {
        completionType: "retrospective",
        actualPracticeDate: practiceDate,
        retrospectiveLoggedAt: loggedAt,
        allowDuplicate,
      });
      if (!result.ok) {
        setRetrospectiveBusy(false);
        showToast(result.error || "The retrospective entry could not be saved.", true);
        return;
      }
      if (!window.DSA_TARGET_STORAGE.update(target.id, {
        completed: true,
        logEntryId: result.id,
        linkedExistingEntry: false,
        activity,
        completionType: "retrospective",
        actualPracticeDate: result.actualPracticeDate || practiceDate,
        retrospectiveLoggedAt: result.retrospectiveLoggedAt || loggedAt,
      })) {
        const rollback = result.existing
          ? { ok: false }
          : DSA_TARGET_DAILY_LOG.remove(target.id, result.id);
        setRetrospectiveBusy(false);
        showToast(
          rollback.ok
            ? "Target progress could not be saved. The Daily Log entry was rolled back."
            : "Target progress could not be saved. The Daily Log entry remains linked and will be reused on retry.",
          true,
        );
        $("#targetRetrospectiveDialog").close();
        render();
        return;
      }
      setRetrospectiveBusy(false);
      closeRetrospective();
      render();
      showToast(
        prepared.metadataReview
          ? `${target.title} recorded for ${formatDate(practiceDate)}. ${prepared.warning}`
          : `${target.title} recorded for ${formatDate(practiceDate)}.`,
      );
    } catch (error) {
      setRetrospectiveBusy(false);
      showToast(
        `Retrospective completion failed: ${error.message || "unknown error"}. No completion was recorded.`,
        true,
      );
    }
  }

  function openLinkEditor(id) {
    const target = window.DSA_TARGET_STORAGE.getById(id);
    if (!target) return;
    linkTargetId = id;
    $("#targetLinkName").textContent = target.title;
    $("#targetLinkValue").value = target.url || "";
    $("#targetLinkError").textContent = "";
    $("#targetLinkDialog").showModal();
    $("#targetLinkValue").focus();
  }

  function saveLink(event) {
    event.preventDefault();
    const url = validLink($("#targetLinkValue").value.trim());
    if (!url) {
      $("#targetLinkError").textContent = "Enter the original HTTP or HTTPS problem URL.";
      return;
    }
    if (!window.DSA_TARGET_STORAGE.update(linkTargetId, { customUrl: url })) {
      $("#targetLinkError").textContent = "The link could not be saved in this browser.";
      return;
    }
    $("#targetLinkDialog").close();
    linkTargetId = "";
    render();
    showToast("Problem link saved.");
  }

  function openUndo(id) {
    const target = window.DSA_TARGET_STORAGE.getById(id);
    if (!target?.completed || !target.logEntryId) return;
    undoTargetId = id;
    $("#targetUndoName").textContent = target.title;
    $("#targetUndoNote").textContent = target.linkedExistingEntry
      ? "This target is linked to an existing Daily Log entry. Undo will unlink the target and keep that activity in your log and charts."
      : "This removes the linked Daily Log entry and returns the target to pending.";
    $("#targetUndoDialog").showModal();
  }

  function confirmUndo() {
    const target = window.DSA_TARGET_STORAGE.getById(undoTargetId);
    if (!target?.completed || !target.logEntryId) return;
    if (!target.linkedExistingEntry) {
      const result = DSA_TARGET_DAILY_LOG.remove(
        target.id,
        target.logEntryId,
        target.legacyIds,
      );
      if (!result.ok) {
        showToast(result.error || "The linked Daily Log entry could not be removed.", true);
        return;
      }
    }
    if (!window.DSA_TARGET_STORAGE.update(target.id, {
      completed: false,
      logEntryId: "",
      linkedExistingEntry: false,
      activity: "New",
      completionType: "",
      actualPracticeDate: "",
      retrospectiveLoggedAt: "",
    })) {
      syncLogState();
      $("#targetUndoDialog").close();
      showToast("The Daily Log entry was removed, but target progress could not be saved.", true);
      return;
    }
    $("#targetUndoDialog").close();
    undoTargetId = "";
    render();
    showToast(
      target.linkedExistingEntry
        ? "Target unlinked. The existing Daily Log entry remains unchanged."
        : "Completion undone. The Daily Log entry was removed.",
    );
  }

  function init() {
    if (initialized) return;
    try {
      window.DSA_TARGET_STORAGE.load();
    } catch (error) {
      $("#targetList").innerHTML = `<li class="target-empty">Target storage is unavailable: ${esc(error.message)}</li>`;
      $("#targetCompletionText").textContent = "Progress unavailable";
      return;
    }
    initialized = true;
    $("#targetDate").value = date;
    $("#targetDate").addEventListener("change", (event) => {
      showUnscheduled = false;
      updateDate(event.target.value || todayISO());
    });
    $("#targetPrevious").addEventListener("click", () => {
      showUnscheduled = false;
      const next = parseDate(date);
      next.setDate(next.getDate() - 1);
      updateDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`);
    });
    $("#targetNext").addEventListener("click", () => {
      showUnscheduled = false;
      const next = parseDate(date);
      next.setDate(next.getDate() + 1);
      updateDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`);
    });
    $("#targetToday").addEventListener("click", () => {
      showUnscheduled = false;
      updateDate(todayISO());
    });
    $("#targetUnscheduled").addEventListener("click", () => {
      showUnscheduled = true;
      render();
    });
    $("#targetFilter").addEventListener("change", (event) => {
      filter = event.target.value;
      render();
    });
    $("#targetList").addEventListener("click", (event) => {
      const complete = event.target.closest("[data-target-complete]");
      const undo = event.target.closest("[data-target-undo]");
      const link = event.target.closest("[data-target-link]");
      const notes = event.target.closest("[data-target-notes]");
      const retrospective = event.target.closest("[data-target-retrospective]");
      if (complete) openCompletion(complete.dataset.targetComplete);
      else if (undo) openUndo(undo.dataset.targetUndo);
      else if (link) openLinkEditor(link.dataset.targetLink);
      else if (notes) openNotes(notes.dataset.targetNotes);
      else if (retrospective)
        openRetrospective(retrospective.dataset.targetRetrospective);
      else if (event.target.closest("[data-target-filter-reset]")) {
        filter = "all";
        $("#targetFilter").value = filter;
        render();
      }
    });
    $("#targetCompletionForm").addEventListener("change", (event) => {
      if (event.target.name === "activity" && !completionBusy)
        $("#targetConfirmComplete").disabled =
          !new FormData($("#targetCompletionForm")).get("activity");
    });
    $("#targetCompletionForm").addEventListener("submit", confirmCompletion);
    $("#targetCompletionCancel").addEventListener("click", closeCompletion);
    $("#targetCompletionCancelBottom").addEventListener("click", closeCompletion);
    $("#targetCompletionDialog").addEventListener("cancel", (event) => {
      if (completionBusy) event.preventDefault();
    });
    $("#targetNotesForm").addEventListener("submit", saveNotes);
    $("#targetNotesValue").addEventListener("input", () => {
      $("#targetNotesCount").textContent =
        `${$("#targetNotesValue").value.length}/150`;
    });
    $("#targetNotesCancel").addEventListener("click", closeNotes);
    $("#targetNotesCancelBottom").addEventListener("click", closeNotes);
    $("#targetNotesDialog").addEventListener("close", () => {
      notesTargetId = "";
    });
    $("#targetRetrospectiveForm").addEventListener("submit", confirmRetrospective);
    $("#targetRetrospectiveForm").addEventListener("change", (event) => {
      if (
        event.target.name === "activity" ||
        event.target.id === "targetRetrospectiveDate"
      )
        updateRetrospectiveDate();
      else if (
        event.target.closest("#targetRetrospectiveDuplicateConfirm")
      )
        updateRetrospectiveSubmit();
    });
    $("#targetRetrospectiveDate").addEventListener("input", updateRetrospectiveDate);
    $("#targetRetrospectiveCancel").addEventListener("click", closeRetrospective);
    $("#targetRetrospectiveCancelBottom").addEventListener("click", closeRetrospective);
    $("#targetRetrospectiveDialog").addEventListener("cancel", (event) => {
      if (retrospectiveBusy) event.preventDefault();
    });
    $("#targetRetrospectiveDialog").addEventListener("close", () => {
      if (!retrospectiveBusy) {
        retrospectiveTargetId = "";
        retrospectiveDuplicate = null;
        retrospectiveExistingEntry = null;
      }
    });
    $("#targetLinkForm").addEventListener("submit", saveLink);
    $("#targetLinkCancel").addEventListener("click", () => $("#targetLinkDialog").close());
    $("#targetLinkCancelBottom").addEventListener("click", () => $("#targetLinkDialog").close());
    $("#targetUndoConfirm").addEventListener("click", confirmUndo);
    $("#targetUndoCancel").addEventListener("click", () => $("#targetUndoDialog").close());
    $("#targetUndoCancelBottom").addEventListener("click", () => $("#targetUndoDialog").close());
    window.addEventListener("dsa:log-changed", syncLogState);
    render();
  }

  window.DSA_TARGET_PAGE = { init, render };
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
