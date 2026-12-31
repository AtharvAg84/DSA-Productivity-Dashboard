(() => {
  "use strict";

  const IMPORT_SOURCE = "workbook-2026-12-31";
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
  let entries = null;
  let pendingLoad = null;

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

  async function fetchWorkbookEntries() {
    const rows = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from("dsa_app_records")
        .select("record_id,payload")
        .eq("record_type", "historical_entry")
        .eq("payload->>importSource", IMPORT_SOURCE)
        .order("record_id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    if (rows.length !== EXPECTED_ROWS) {
      throw new Error(
        `Expected ${EXPECTED_ROWS} workbook rows; Supabase returned ${rows.length}.`,
      );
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
        throw new Error(`Invalid workbook entry received from Supabase (${id}).`);
      }
      return payload;
    });
  }

  async function load() {
    if (entries) return entries;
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
        entries = await fetchWorkbookEntries();
        setStatus("loaded", `Cloud workbook loaded · ${entries.length} rows`);
        window.dispatchEvent(new CustomEvent("dsa:cloud-data-loaded"));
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

  window.addEventListener("online", () => {
    if (!entries) void load();
  });
})();
