(() => {
  "use strict";

  const IMPORT_SOURCE = "workbook-2026-12-31";
  const NEW_ENTRY_SOURCE = "daily-log-new-v1";
  const PENDING_KEY = "dsa.tracker.cloud-pending-new.v1";
  const EXPECTED_ROWS = 436;
  const config = window.DSA_SUPABASE_CONFIG || {};
  const sdk = window.supabase;
  const configured =
    sdk &&
    typeof config.url === "string" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url) &&
    typeof config.anonKey === "string" &&
    config.anonKey.length > 20 &&
    !config.anonKey.includes("YOUR_");
  const client = configured
    ? sdk.createClient(config.url, config.anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null;
  let workbookEntries = null;
  let newEntries = [];
  let entries = null;
  let pendingLoad = null;
  let flushing = false;

  function setStatus(state, text) {
    const badge = document.getElementById("cloudDataBadge");
    const detail = document.getElementById("cloudDataStatus");
    if (badge) {
      badge.textContent = text;
      badge.dataset.state = state;
      badge.setAttribute("aria-label", `Cloud data: ${text}`);
    }
    if (detail) detail.textContent = text;
  }

  function readPending() {
    const raw = localStorage.getItem(PENDING_KEY);
    if (raw === null) return [];
    const pending = JSON.parse(raw);
    if (
      !Array.isArray(pending) ||
      pending.some(
        (entry) =>
          !entry ||
          typeof entry.id !== "string" ||
          entry.cloudSource !== NEW_ENTRY_SOURCE,
      )
    ) {
      throw new Error("The queued new Daily Log entries have an invalid format.");
    }
    return pending;
  }

  function savePending(pending) {
    try {
      localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    } catch (error) {
      throw new Error(`Could not save queued Daily Log entries: ${error.message}`);
    }
  }

  function stableStringify(value) {
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    if (!value || typeof value !== "object") return JSON.stringify(value);
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }

  function updateLoadedStatus() {
    let queued = 0;
    try {
      queued = readPending().length;
    } catch (error) {
      console.error("Could not read queued Daily Log entries.", error);
      setStatus("error", `Cloud data loaded, but the new-entry queue is unreadable: ${error.message}`);
      return;
    }
    const newLogCount = newEntries.length;
    const details = [
      `Cloud workbook loaded · ${workbookEntries.length} rows`,
      newLogCount ? `${newLogCount} new log entr${newLogCount === 1 ? "y" : "ies"}` : "",
      queued ? `${queued} waiting to upload` : "",
    ].filter(Boolean);
    setStatus(queued ? "pending" : "loaded", details.join(" · "));
  }

  function dispatchCloudDataLoaded() {
    window.dispatchEvent(new CustomEvent("dsa:cloud-data-loaded"));
  }

  async function fetchTaggedEntries(recordType, marker, value) {
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from("dsa_app_records")
        .select("record_id,payload")
        .eq("record_type", recordType)
        .eq(`payload->>${marker}`, value)
        .order("record_id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return rows.map(({ record_id: id, payload }) => {
      if (
        !payload ||
        typeof payload !== "object" ||
        payload.id !== id ||
        !/^\d{4}-\d{2}-\d{2}$/.test(payload.d) ||
        !Number.isFinite(Number(payload.n)) ||
        !Number.isFinite(Number(payload.r))
      ) {
        throw new Error(`Invalid Daily Log entry received from Supabase (${id}).`);
      }
      return payload;
    });
  }

  async function fetchWorkbookEntries() {
    const rows = await fetchTaggedEntries(
      "historical_entry",
      "importSource",
      IMPORT_SOURCE,
    );
    if (rows.length !== EXPECTED_ROWS) {
      throw new Error(
        `Expected ${EXPECTED_ROWS} workbook rows; Supabase returned ${rows.length}.`,
      );
    }
    return rows;
  }

  function addCloudEntry(payload) {
    if (!newEntries.some((entry) => entry.id === payload.id)) {
      newEntries.push(payload);
      entries = workbookEntries
        ? [...workbookEntries, ...newEntries]
        : null;
      if (entries) dispatchCloudDataLoaded();
    }
  }

  async function flushPending() {
    if (!client || !navigator.onLine || flushing) return;
    flushing = true;
    let pending = [];
    try {
      pending = readPending();
      while (pending.length) {
        const payload = pending[0];
        const { error } = await client.from("dsa_app_records").insert({
          record_type: "daily_entry",
          record_id: payload.id,
          payload,
        });
        if (error) {
          if (error.code !== "23505") throw error;
          const { data, error: readError } = await client
            .from("dsa_app_records")
            .select("payload")
            .eq("record_type", "daily_entry")
            .eq("record_id", payload.id)
            .maybeSingle();
          if (readError) throw readError;
          if (!data || stableStringify(data.payload) !== stableStringify(payload)) {
            throw new Error(`Cloud already has different data for new entry ${payload.id}.`);
          }
        }
        addCloudEntry(payload);
        pending = pending.slice(1);
        savePending(pending);
      }
      updateLoadedStatus();
    } catch (error) {
      console.error("Could not upload a new Daily Log entry.", error);
      setStatus(
        navigator.onLine ? "error" : "offline",
        `New Daily Log entry not uploaded · ${pending.length || 1} queued (${error.message})`,
      );
    } finally {
      flushing = false;
    }
  }

  async function queueNewEntry(entry) {
    try {
      if (
        !entry ||
        typeof entry.id !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(entry.d) ||
        !Number.isFinite(Number(entry.n)) ||
        !Number.isFinite(Number(entry.r))
      ) {
        throw new Error("The new Daily Log entry is invalid.");
      }
      const payload = JSON.parse(
        JSON.stringify({
          ...entry,
          source: entry.source || "Added in app",
          cloudSource: NEW_ENTRY_SOURCE,
        }),
      );
      const pending = readPending();
      const queuedEntry = pending.find((item) => item.id === payload.id);
      if (queuedEntry) {
        if (stableStringify(queuedEntry) !== stableStringify(payload))
          throw new Error(`Queued entry ID ${payload.id} has different data.`);
      } else {
        const cloudEntry = newEntries.find((item) => item.id === payload.id);
        if (
          cloudEntry &&
          stableStringify(cloudEntry) !== stableStringify(payload)
        ) {
          throw new Error(`Cloud entry ID ${payload.id} has different data.`);
        }
        if (!cloudEntry) {
          pending.push(payload);
          savePending(pending);
        }
      }
      if (!client) {
        setStatus("unconfigured", "New entry saved locally · Supabase is not configured");
        return;
      }
      if (!navigator.onLine) {
        setStatus(
          "offline",
          `Offline · ${pending.length} new log entr${pending.length === 1 ? "y" : "ies"} queued`,
        );
        return;
      }
      await flushPending();
    } catch (error) {
      console.error("Could not queue a new Daily Log entry.", error);
      setStatus("error", `New Daily Log entry remains local · ${error.message}`);
    }
  }

  async function load() {
    if (entries) {
      await flushPending();
      return entries;
    }
    if (pendingLoad) return pendingLoad;
    if (!client) {
      setStatus("unconfigured", "Supabase is not configured · showing bundled data");
      return null;
    }
    if (!navigator.onLine) {
      setStatus("offline", "Offline · showing bundled data");
      return null;
    }

    pendingLoad = (async () => {
      try {
        workbookEntries = await fetchWorkbookEntries();
        newEntries = await fetchTaggedEntries(
          "daily_entry",
          "cloudSource",
          NEW_ENTRY_SOURCE,
        );
        entries = [...workbookEntries, ...newEntries];
        updateLoadedStatus();
        dispatchCloudDataLoaded();
        await flushPending();
        return entries;
      } catch (error) {
        console.error("Could not load workbook data from Supabase.", error);
        setStatus(
          navigator.onLine ? "error" : "offline",
          navigator.onLine
            ? `Cloud data unavailable · showing bundled data (${error.message})`
            : "Offline · showing bundled data",
        );
        return null;
      } finally {
        pendingLoad = null;
      }
    })();
    return pendingLoad;
  }

  window.DSA_CLOUD_DATA = {
    getEntries() {
      return entries ? entries.slice() : null;
    },
    load,
  };

  window.addEventListener("dsa:new-entry-created", (event) => {
    void queueNewEntry(event.detail?.entry);
  });
  window.addEventListener("offline", () => {
    try {
      const queued = readPending().length;
      setStatus(
        "offline",
        queued
          ? `Offline · ${queued} new log entries queued`
          : "Offline · saved data remains available",
      );
    } catch (error) {
      console.error("Could not read queued Daily Log entries.", error);
      setStatus("error", `Offline · queued entries are unreadable (${error.message})`);
    }
  });
  window.addEventListener("online", () => {
    if (!entries) void load().then(flushPending);
    else void flushPending();
  });
})();
