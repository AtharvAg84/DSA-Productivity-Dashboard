(() => {
  "use strict";

  const ENTRY_KEY = "dsa.tracker.entries.v1";
  const SETTINGS_KEY = "dsa.tracker.settings.v1";
  const SYNC_KEY = "dsa.tracker.cloud-sync.v1";
  const CONFLICT_KEY = "dsa.tracker.cloud-conflicts.v1";
  const TARGET_STATE_FIELDS = [
    "completed",
    "logEntryId",
    "linkedExistingEntry",
    "customUrl",
    "activity",
    "completionType",
    "actualPracticeDate",
    "retrospectiveLoggedAt",
    "note",
    "updatedAt",
  ];
  const db = window.supabase;
  const config = window.DSA_SUPABASE_CONFIG || {};
  const configured =
    db &&
    typeof config.url === "string" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.url) &&
    typeof config.anonKey === "string" &&
    config.anonKey.length > 20 &&
    !config.anonKey.includes("YOUR_");
  const client = configured
    ? db.createClient(config.url, config.anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null;

  const initialState = () => ({
    clientId:
      (window.crypto && crypto.randomUUID && crypto.randomUUID()) ||
      `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    migrationApproved: false,
    baseHashes: {},
    revisions: {},
    pendingDeletes: [],
    lastEntryIds: [],
    lastEntryTypes: {},
    pendingRecordDeletes: [],
    lastDocumentKeys: [],
    deletedHistoricalIds: [],
  });
  const savedState = readJson(SYNC_KEY, {});
  let state = {
    ...initialState(),
    ...savedState,
    baseHashes:
      savedState.baseHashes && typeof savedState.baseHashes === "object"
        ? savedState.baseHashes
        : {},
    revisions:
      savedState.revisions && typeof savedState.revisions === "object"
        ? savedState.revisions
        : {},
    pendingDeletes: Array.isArray(savedState.pendingDeletes)
      ? savedState.pendingDeletes
      : [],
    lastEntryIds: Array.isArray(savedState.lastEntryIds)
      ? savedState.lastEntryIds
      : [],
    lastEntryTypes:
      savedState.lastEntryTypes && typeof savedState.lastEntryTypes === "object"
        ? savedState.lastEntryTypes
        : {},
    pendingRecordDeletes: Array.isArray(savedState.pendingRecordDeletes)
      ? savedState.pendingRecordDeletes
      : [],
    lastDocumentKeys: Array.isArray(savedState.lastDocumentKeys)
      ? savedState.lastDocumentKeys
      : [],
    deletedHistoricalIds: Array.isArray(savedState.deletedHistoricalIds)
      ? savedState.deletedHistoricalIds
      : [],
  };
  const savedConflicts = readJson(CONFLICT_KEY, []);
  let conflicts = Array.isArray(savedConflicts) ? savedConflicts : [];
  let remoteByKey = new Map();
  let busy = false;
  let refreshRequested = false;
  let applyingRemote = false;
  let debounceTimer = 0;
  let ready = false;
  let lastError = "";

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || "null");
      return value == null ? fallback : value;
    } catch (error) {
      console.error(`Cloud sync could not parse ${key}.`, error);
      return fallback;
    }
  }

  function saveState() {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify(state));
      localStorage.setItem(CONFLICT_KEY, JSON.stringify(conflicts));
      return true;
    } catch (error) {
      lastError = `Browser storage could not save sync state: ${error.message}`;
      setStatus("error", lastError);
      return false;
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

  async function digest(value) {
    const text = stableStringify(value);
    if (window.crypto && crypto.subtle) {
      const bytes = new TextEncoder().encode(text);
      const result = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(result)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    }
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(36);
  }

  function recordKey(type, id) {
    return `${type}:${id}`;
  }

  function setStatus(kind, text) {
    const badge = document.getElementById("cloudSyncBadge");
    const detail = document.getElementById("cloudSyncStatus");
    const exportButton = document.getElementById("cloudConflictExport");
    if (badge) {
      badge.textContent = text;
      badge.dataset.state = kind;
      badge.setAttribute("aria-label", `Cloud sync: ${text}`);
    }
    if (detail) detail.textContent = text;
    if (exportButton) exportButton.hidden = conflicts.length === 0;
    window.dispatchEvent(
      new CustomEvent("dsa:cloud-status", { detail: { kind, text } }),
    );
  }

  function readEntries() {
    const entries = readJson(ENTRY_KEY, []);
    if (!Array.isArray(entries))
      throw new Error("Saved Daily Log data has an invalid format.");
    return entries;
  }

  function readSyncedSettings() {
    const settings = readJson(SETTINGS_KEY, {});
    return {
      rOn: settings.rOn === true,
      rTime: typeof settings.rTime === "string" ? settings.rTime : "20:00",
      goal: Number.isFinite(+settings.goal) ? +settings.goal : 0,
      updatedAt: typeof settings.updatedAt === "string" ? settings.updatedAt : "",
    };
  }

  function localDocuments() {
    const documents = new Map();
    const storedEntries = readEntries();
    const storedById = new Map(
      storedEntries
        .filter((entry) => entry && typeof entry.id === "string")
        .map((entry) => [entry.id, entry]),
    );
    const entries =
      window.DSA_JOURNEY_LOG?.getAllEntries?.() || storedEntries;
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string" || !entry.id) continue;
      const historical =
        entry.src === "file" ||
        storedById.get(entry.id)?.importSource === "december-2026";
      const recordType = historical ? "historical_entry" : "daily_entry";
      const recordId =
        recordType === "historical_entry"
          ? storedById.get(entry.id)?.sourceImportId || entry.id
          : entry.id;
      const payload =
        entry.src === "file" ? entry : storedById.get(entry.id) || entry;
      const entryDoc = {
        record_type: recordType,
        record_id: recordId,
        payload,
        relations: [],
      };
      documents.set(
        recordKey(entryDoc.record_type, recordId),
        entryDoc,
      );

      for (const [index, problem] of (Array.isArray(payload.problems)
        ? payload.problems
        : []
      ).entries()) {
        const id =
          typeof problem.id === "string" && problem.id
            ? problem.id
            : `${recordId}:problem:${index + 1}`;
        const problemPayload = { ...problem, id, entryId: recordId };
        const problemDoc = {
          record_type: "problem",
          record_id: id,
          payload: problemPayload,
          relations: [],
        };
        documents.set(recordKey("problem", id), problemDoc);
        entryDoc.relations.push({
          source_type: recordType,
          source_id: recordId,
          relation_type: "contains_problem",
          target_type: "problem",
          target_id: id,
        });
        if (problemPayload.targetId) {
          problemDoc.relations.push({
            source_type: "problem",
            source_id: id,
            relation_type: "problem_for_target",
            target_type: "target",
            target_id: problemPayload.targetId,
          });
        }
      }

      for (const [index, video] of (Array.isArray(payload.videos)
        ? payload.videos
        : []
      ).entries()) {
        const id =
          typeof video.id === "string" && video.id
            ? video.id
            : `${recordId}:video:${index + 1}`;
        const videoDoc = {
          record_type: "video",
          record_id: id,
          payload: { ...video, id, entryId: recordId },
          relations: [],
        };
        documents.set(recordKey("video", id), videoDoc);
        entryDoc.relations.push({
          source_type: recordType,
          source_id: recordId,
          relation_type: "contains_video",
          target_type: "video",
          target_id: id,
        });
      }
    }

    const targets = window.DSA_TARGET_STORAGE?.getAll?.() || [];
    for (const target of targets) {
      if (!target || typeof target.id !== "string" || !target.id) continue;
      const targetDoc = {
        record_type: "target",
        record_id: target.id,
        payload: target,
        relations: [],
      };
      documents.set(recordKey("target", target.id), targetDoc);
      if (target.logEntryId) {
        const linkedType = documents.has(
          recordKey("daily_entry", target.logEntryId),
        )
          ? "daily_entry"
          : "historical_entry";
        targetDoc.relations.push({
          source_type: "target",
          source_id: target.id,
          relation_type: "completes",
          target_type: linkedType,
          target_id: target.logEntryId,
        });
      }
    }

    for (const doc of documents.values()) {
      doc.relations = doc.relations.filter((relation) =>
        documents.has(recordKey(relation.target_type, relation.target_id)),
      );
    }

    const syncedSettings = window.DSA_JOURNEY_SETTINGS?.getSynced?.() ||
      readSyncedSettings();
    const settingsDoc = {
      record_type: "settings",
      record_id: "shared",
      payload: syncedSettings,
      relations: [],
    };
    documents.set(recordKey("settings", "shared"), settingsDoc);
    return documents;
  }

  async function fetchRemote() {
    async function fetchAll(table, columns) {
      const rows = [];
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await client
          .from(table)
          .select(columns)
          .range(offset, offset + pageSize - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < pageSize) return rows;
      }
    }
    const [rows, relations, archiveResult] = await Promise.all([
      fetchAll(
        "dsa_app_records",
        "record_type,record_id,payload,revision,updated_at,updated_by_client,deleted_at",
      ),
      fetchAll(
        "dsa_app_relations",
        "source_type,source_id,relation_type,target_type,target_id",
      ),
      client
        .from("dsa_legacy_records")
        .select("id", { count: "exact", head: true }),
    ]);
    if (archiveResult.error) throw archiveResult.error;
    remoteByKey = new Map(
      rows.map((row) => [
        recordKey(row.record_type, row.record_id),
        row,
      ]),
    );
    return {
      rows,
      relations,
      legacyCount: archiveResult.count || 0,
    };
  }

  function localTimestamp(doc) {
    const value = doc?.payload?.updatedAt || doc?.payload?.ts || 0;
    if (typeof value === "number") return value;
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  function remoteTimestamp(row) {
    const parsed = Date.parse(row?.updated_at || "");
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  async function rememberConflict(localDoc, remoteRow) {
    const localHash = await digest(localDoc.payload);
    const cloudHash = await digest(remoteRow.payload);
    const signature = `${recordKey(localDoc.record_type, localDoc.record_id)}:${localHash}:${cloudHash}`;
    if (conflicts.some((conflict) => conflict.signature === signature)) return;
    const conflict = {
      id:
        (window.crypto && crypto.randomUUID && crypto.randomUUID()) ||
        `conflict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      signature,
      recordType: localDoc.record_type,
      recordId: localDoc.record_id,
      localPayload: localDoc.payload,
      cloudPayload: remoteRow.payload,
      localUpdatedAt: localTimestamp(localDoc),
      cloudRevision: remoteRow.revision,
      detectedAt: new Date().toISOString(),
    };
    conflicts.push(conflict);
    saveState();
    const { error } = await client.from("dsa_sync_conflicts").insert({
      id: conflict.id,
      record_type: conflict.recordType,
      record_id: conflict.recordId,
      local_payload: conflict.localPayload,
      cloud_payload: conflict.cloudPayload,
      local_updated_at: conflict.localUpdatedAt
        ? new Date(conflict.localUpdatedAt).toISOString()
        : null,
      cloud_revision: conflict.cloudRevision,
    });
    if (error) console.error("Could not archive a cloud sync conflict.", error);
  }

  function targetState(target) {
    const statePatch = {};
    for (const field of TARGET_STATE_FIELDS)
      if (Object.prototype.hasOwnProperty.call(target, field))
        statePatch[field] = target[field];
    return statePatch;
  }

  function mergeTargetState(targetId, patch) {
    return window.DSA_TARGET_STORAGE?.update?.(targetId, patch) || false;
  }

  async function mergeRemoteIntoLocal(rows, localDocs) {
    let localEntries = readEntries();
    const entryById = new Map(
      localEntries
        .filter((entry) => entry && typeof entry.id === "string")
        .map((entry) => [entry.id, entry]),
    );
    const targetsById = new Map(
      (window.DSA_TARGET_STORAGE?.getAll?.() || []).map((target) => [
        target.id,
        target,
      ]),
    );
    let entriesChanged = false;
    let targetsChanged = false;

    for (const row of rows) {
      if (
        !["daily_entry", "historical_entry", "target", "settings"].includes(
          row.record_type,
        )
      )
        continue;
      const key = recordKey(row.record_type, row.record_id);
      const localDoc = localDocs.get(key);
      if (
        state.pendingRecordDeletes.includes(key) ||
        (row.record_type === "daily_entry" &&
          state.pendingDeletes.includes(row.record_id))
      )
        continue;
      const cloudHash = await digest(row.payload);
      const localHash = localDoc ? await digest(localDoc.payload) : "";
      const baseHash = state.baseHashes[key] || "";
      const localChanged = !!localDoc && !!baseHash && localHash !== baseHash;
      const cloudChanged = !!baseHash && cloudHash !== baseHash;

      let useCloud = !localDoc;
      if (localDoc && localHash === cloudHash) {
        useCloud = true;
      } else if (localDoc && localChanged && cloudChanged) {
        await rememberConflict(localDoc, row);
        useCloud = remoteTimestamp(row) > localTimestamp(localDoc);
      } else if (localDoc && localChanged) {
        useCloud = false;
      } else if (localDoc && cloudChanged) {
        useCloud = true;
      } else if (localDoc && !baseHash) {
        await rememberConflict(localDoc, row);
        useCloud = remoteTimestamp(row) > localTimestamp(localDoc);
      } else {
        useCloud = true;
      }

      if (
        row.record_type === "daily_entry" ||
        row.record_type === "historical_entry"
      ) {
        const current = entryById.get(row.record_id);
        if (row.deleted_at) {
          if (current && useCloud) {
            entryById.delete(row.record_id);
            entriesChanged = true;
          }
          if (row.record_type === "historical_entry") {
            if (!state.deletedHistoricalIds.includes(row.record_id))
              state.deletedHistoricalIds.push(row.record_id);
          }
        } else if (useCloud && (!current || localHash !== cloudHash)) {
          entryById.set(row.record_id, row.payload);
          entriesChanged = true;
        }
      } else if (row.record_type === "target") {
        const target = targetsById.get(row.record_id);
        if (target && useCloud && localHash !== cloudHash) {
          if (mergeTargetState(row.record_id, targetState(row.payload)))
            targetsChanged = true;
        }
      } else if (
        row.record_type === "settings" &&
        useCloud &&
        localHash !== cloudHash
      ) {
        window.DSA_JOURNEY_SETTINGS?.applySynced?.(row.payload);
      }

      if (useCloud || localHash === cloudHash) {
        state.baseHashes[key] = cloudHash;
        state.revisions[key] = row.revision;
      }
    }

    if (entriesChanged) {
      applyingRemote = true;
      try {
        localEntries = [...entryById.values()];
        localStorage.setItem(ENTRY_KEY, JSON.stringify(localEntries));
        window.DSA_JOURNEY_LOG?.reloadFromStorage?.();
      } finally {
        applyingRemote = false;
      }
    }
    if (targetsChanged) {
      applyingRemote = true;
      try {
        window.DSA_TARGET_STORAGE?.load?.();
      } finally {
        applyingRemote = false;
      }
    }
    saveState();
  }

  async function writeDocument(doc) {
    const key = recordKey(doc.record_type, doc.record_id);
    const existing = remoteByKey.get(key);
    const payloadHash = await digest(doc.payload);
    if (doc.record_type === "historical_entry" && existing) {
      state.baseHashes[key] = await digest(existing.payload);
      state.revisions[key] = existing.revision;
      return false;
    }
    if (
      existing &&
      !existing.deleted_at &&
      (await digest(existing.payload)) === payloadHash
    ) {
      state.baseHashes[key] = payloadHash;
      state.revisions[key] = existing.revision;
      return false;
    }

    const { data, error } = await client.rpc("dsa_write_app_record", {
      p_record_type: doc.record_type,
      p_record_id: doc.record_id,
      p_payload: doc.payload,
      p_expected_revision: existing ? existing.revision : null,
      p_deleted: false,
      p_client_id: state.clientId,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result || result.outcome !== "saved") {
      const latest = {
        record_type: doc.record_type,
        record_id: doc.record_id,
        payload: result?.current_payload || existing?.payload || {},
        revision: result?.current_revision || existing?.revision || 0,
        updated_at:
          result?.current_updated_at ||
          existing?.updated_at ||
          new Date().toISOString(),
        deleted_at: result?.current_deleted_at || null,
      };
      if (
        latest.payload &&
        !latest.deleted_at &&
        (await digest(latest.payload)) === payloadHash
      ) {
        remoteByKey.set(key, latest);
        state.baseHashes[key] = payloadHash;
        state.revisions[key] = latest.revision;
        return false;
      }
      if (existing || result?.current_payload)
        await rememberConflict(doc, latest);
      remoteByKey.set(key, latest);
      return false;
    }

    const saved = {
      record_type: doc.record_type,
      record_id: doc.record_id,
      payload: result.current_payload || doc.payload,
      revision: result.current_revision,
      updated_at: result.current_updated_at || new Date().toISOString(),
      deleted_at: result.current_deleted_at,
      updated_by_client: state.clientId,
    };
    remoteByKey.set(key, saved);
    state.baseHashes[key] = await digest(saved.payload);
    state.revisions[key] = saved.revision;
    return true;
  }

  function relationKey(relation) {
    return [
      relation.source_type,
      relation.source_id,
      relation.relation_type,
      relation.target_type,
      relation.target_id,
    ].join("|");
  }

  async function syncRelations(documents, remoteRelations) {
    const existing = new Map(
      remoteRelations.map((relation) => [relationKey(relation), relation]),
    );
    const desiredBySource = new Map();
    for (const doc of documents.values()) {
      const sourceKey = recordKey(doc.record_type, doc.record_id);
      for (const relation of doc.relations) {
        if (!desiredBySource.has(sourceKey))
          desiredBySource.set(sourceKey, []);
        desiredBySource.get(sourceKey).push(relation);
      }
    }

    for (const sourceKey of documents.keys()) {
      const separator = sourceKey.indexOf(":");
      const sourceType = sourceKey.slice(0, separator);
      const sourceId = sourceKey.slice(separator + 1);
      const desired = desiredBySource.get(sourceKey) || [];
      const desiredKeys = new Set(desired.map(relationKey));
      const stale = [...existing.entries()]
        .filter(
          ([key, relation]) =>
            relation.source_type === sourceType &&
            relation.source_id === sourceId &&
            !desiredKeys.has(key),
        )
        .map(([, relation]) => relation);
      for (const relation of stale) {
        const { error } = await client
          .from("dsa_app_relations")
          .delete()
          .eq("source_type", relation.source_type)
          .eq("source_id", relation.source_id)
          .eq("relation_type", relation.relation_type)
          .eq("target_type", relation.target_type)
          .eq("target_id", relation.target_id);
        if (error) throw error;
        existing.delete(relationKey(relation));
      }
      const missing = desired.filter(
        (relation) => !existing.has(relationKey(relation)),
      );
      if (missing.length) {
        const { error } = await client
          .from("dsa_app_relations")
          .upsert(missing, {
            onConflict:
              "source_type,source_id,relation_type,target_type,target_id",
            ignoreDuplicates: true,
          });
        if (error) throw error;
        for (const relation of missing)
          existing.set(relationKey(relation), relation);
      }
    }
  }

  async function pushLocal(documents, remoteRelations) {
    for (const [key, doc] of documents) {
      await writeDocument(doc);
    }

    const pending = [
      ...state.pendingDeletes.map((id) => ({
        recordType: "daily_entry",
        recordId: id,
      })),
      ...state.pendingRecordDeletes.map((item) => ({
        recordType: item.recordType,
        recordId: item.recordId,
      })),
    ];
    for (const item of pending) {
      const { recordType, recordId } = item;
      const key = recordKey(recordType, recordId);
      const existing = remoteByKey.get(key);
      if (!existing || existing.deleted_at) {
        state.pendingDeletes = state.pendingDeletes.filter(
          (id) => recordType !== "daily_entry" || id !== recordId,
        );
        state.pendingRecordDeletes = state.pendingRecordDeletes.filter(
          (record) =>
            record.recordType !== recordType || record.recordId !== recordId,
        );
        continue;
      }
      const { data, error } = await client.rpc("dsa_write_app_record", {
        p_record_type: recordType,
        p_record_id: recordId,
        p_payload: { id: recordId, deleted: true },
        p_expected_revision: existing.revision,
        p_deleted: true,
        p_client_id: state.clientId,
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      if (result?.outcome === "saved") {
        remoteByKey.set(key, {
          ...existing,
          payload: { id: recordId, deleted: true },
          revision: result.current_revision,
          deleted_at: result.current_deleted_at || new Date().toISOString(),
          updated_at: result.current_updated_at || new Date().toISOString(),
        });
        state.pendingDeletes = state.pendingDeletes.filter(
          (id) => recordType !== "daily_entry" || id !== recordId,
        );
        state.pendingRecordDeletes = state.pendingRecordDeletes.filter(
          (record) =>
            record.recordType !== recordType || record.recordId !== recordId,
        );
      } else {
        await rememberConflict(
          {
            record_type: recordType,
            record_id: recordId,
            payload: { id: recordId, deleted: true },
          },
          {
            ...existing,
            payload: result?.current_payload || existing.payload,
            revision: result?.current_revision || existing.revision,
            updated_at:
              result?.current_updated_at || existing.updated_at,
          },
        );
      }
    }
    await syncRelations(documents, remoteRelations);
    saveState();
  }

  function noticeRemovedEntries(documents) {
    const currentIds = [...documents.values()]
      .filter((doc) =>
        ["daily_entry", "historical_entry"].includes(doc.record_type),
      )
      .map((doc) => doc.record_id);
    const currentSet = new Set(currentIds);
    for (const id of state.lastEntryIds || []) {
      if (currentSet.has(id)) continue;
      const type = state.lastEntryTypes[id] || "daily_entry";
      if (type === "historical_entry") {
        if (
          !state.pendingRecordDeletes.some(
            (item) =>
              item.recordType === type && item.recordId === id,
          )
        )
          state.pendingRecordDeletes.push({ recordType: type, recordId: id });
      } else if (!state.pendingDeletes.includes(id)) {
        state.pendingDeletes.push(id);
      }
    }
    state.lastEntryIds = currentIds;
    state.lastEntryTypes = Object.fromEntries(
      [...documents.values()]
        .filter((doc) =>
          ["daily_entry", "historical_entry"].includes(doc.record_type),
        )
        .map((doc) => [doc.record_id, doc.record_type]),
    );
    const stored = readEntries();
    for (const marker of stored.filter((entry) => entry?.del && entry.ov)) {
      if (!/^h\d+$/.test(marker.ov)) continue;
      if (
        !state.pendingRecordDeletes.some(
          (item) =>
            item.recordType === "historical_entry" &&
            item.recordId === marker.ov,
        )
      )
        state.pendingRecordDeletes.push({
          recordType: "historical_entry",
          recordId: marker.ov,
        });
      if (!state.deletedHistoricalIds.includes(marker.ov))
        state.deletedHistoricalIds.push(marker.ov);
    }
    const currentKeys = [...documents.keys()];
    const currentKeySet = new Set(currentKeys);
    for (const key of state.lastDocumentKeys || []) {
      if (currentKeySet.has(key)) continue;
      const separator = key.indexOf(":");
      const recordType = key.slice(0, separator);
      const recordId = key.slice(separator + 1);
      if (
        ["problem", "video", "target"].includes(recordType) &&
        !state.pendingRecordDeletes.some(
          (item) =>
            item.recordType === recordType && item.recordId === recordId,
        )
      )
        state.pendingRecordDeletes.push({ recordType, recordId });
    }
    state.lastDocumentKeys = currentKeys;
    for (const id of state.deletedHistoricalIds || [])
      if (!state.pendingRecordDeletes.some(
        (item) =>
          item.recordType === "historical_entry" && item.recordId === id,
      ))
        state.pendingRecordDeletes.push({
          recordType: "historical_entry",
          recordId: id,
        });
  }

  function rememberCurrentDocuments(documents) {
    state.lastEntryIds = [...documents.values()]
      .filter((doc) =>
        ["daily_entry", "historical_entry"].includes(doc.record_type),
      )
      .map((doc) => doc.record_id);
    state.lastEntryTypes = Object.fromEntries(
      [...documents.values()]
        .filter((doc) =>
          ["daily_entry", "historical_entry"].includes(doc.record_type),
        )
        .map((doc) => [doc.record_id, doc.record_type]),
    );
    state.lastDocumentKeys = [...documents.keys()];
  }

  async function unsyncedRecordCount() {
    if (!state.migrationApproved) return localDocuments().size;
    let count = 0;
    for (const [key, doc] of localDocuments()) {
      const remote = remoteByKey.get(key);
      if (
        !remote ||
        remote.deleted_at ||
        (await digest(doc.payload)) !== (await digest(remote.payload))
      )
        count++;
    }
    return count + state.pendingDeletes.length + state.pendingRecordDeletes.length;
  }

  async function refresh({ push = true } = {}) {
    if (!client) {
      setStatus("unconfigured", "Cloud not configured · LocalStorage remains active");
      return;
    }
    if (!navigator.onLine) {
      let queued = 0;
      try {
        queued = await unsyncedRecordCount();
      } catch (error) {
        console.error("Could not count pending offline changes.", error);
      }
      setStatus("offline", "Offline · changes stay in this browser");
      if (queued)
        setStatus(
          "offline",
          `Offline · ${queued} unsynced record${queued === 1 ? "" : "s"}`,
        );
      return;
    }
    if (busy) {
      refreshRequested = true;
      return;
    }
    busy = true;
    try {
      const remote = await fetchRemote();
      let local = localDocuments();
      noticeRemovedEntries(local);
      applyingRemote = true;
      try {
        await mergeRemoteIntoLocal(remote.rows, local);
      } finally {
        applyingRemote = false;
      }
      local = localDocuments();
      rememberCurrentDocuments(local);

      if (push && state.migrationApproved) {
        await pushLocal(local, remote.relations);
        const errors = conflicts.filter((conflict) => !conflict.resolvedAt).length;
        setStatus(
          errors ? "conflict" : "synced",
          errors
            ? `Synced · ${errors} conflict${errors === 1 ? "" : "s"} preserved`
            : `Cloud synced · ${new Date().toLocaleTimeString()}`,
        );
      } else {
        setStatus(
          "ready",
          state.migrationApproved
            ? "Cloud data loaded"
            : "Cloud loaded · preview local migration to start syncing",
        );
      }
      ready = true;
      updatePreview(remote);
      saveState();
    } catch (error) {
      lastError = error.message || "Cloud synchronization failed.";
      console.error("DSA cloud synchronization failed.", error);
      setStatus(
        navigator.onLine ? "error" : "offline",
        navigator.onLine
          ? `Cloud sync error · ${lastError}`
          : "Offline · changes stay in this browser",
      );
    } finally {
      busy = false;
      if (refreshRequested) {
        refreshRequested = false;
        refresh({ push: state.migrationApproved });
      }
    }
  }

  async function updatePreview(remote) {
    const preview = document.getElementById("cloudMigrationPreview");
    const migrate = document.getElementById("cloudMigrateButton");
    if (!preview || !migrate) return;
    try {
      const local = localDocuments();
      let toImport = 0;
      let unchanged = 0;
      let toUpdate = 0;
      let previewConflicts = 0;
      for (const [key, doc] of local) {
        const cloud = remoteByKey.get(key);
        if (!cloud) {
          toImport++;
          continue;
        }
        const [localHash, cloudHash] = await Promise.all([
          digest(doc.payload),
          digest(cloud.payload),
        ]);
        if (cloud.deleted_at || localHash !== cloudHash) {
          toUpdate++;
          const baseHash = state.baseHashes[key] || "";
          if (!baseHash || (localHash !== baseHash && cloudHash !== baseHash))
            previewConflicts++;
        } else {
          unchanged++;
        }
      }
      const remoteOnly = [...remoteByKey.keys()].filter(
        (key) => !local.has(key) && !remoteByKey.get(key).deleted_at,
      );
      const newHistoricalRows = Math.max(
        (window.DSA_DATA || []).length +
          (window.DSA_DECEMBER_IMPORT || []).length,
      );
      preview.textContent = state.migrationApproved
        ? `Migration verified. ${toImport} new local records, ${unchanged} unchanged, ${toUpdate} updated/conflicting, ${remoteOnly.length} cloud-only records merged; ${remote.legacyCount}/${newHistoricalRows} archived historical rows; ${conflicts.length} preserved conflict copies.`
        : `Preview: ${toImport} new local records, ${unchanged} unchanged, ${toUpdate} updated, ${previewConflicts} potential conflicts, and ${remoteOnly.length} cloud-only records to merge. Historical archive: ${remote.legacyCount}/${newHistoricalRows} rows. Local browser data will be retained.`;
      migrate.disabled = state.migrationApproved || !ready;
      migrate.textContent = state.migrationApproved
        ? "Initial sync complete"
        : "Migrate and enable sync";
    } catch (error) {
      preview.textContent = `Migration preview failed: ${error.message}`;
      migrate.disabled = true;
    }
  }

  async function preview() {
    if (!client) {
      setStatus("error", "Set the Supabase URL and publishable key in js/supabase-config.js");
      return;
    }
    try {
      const remote = await fetchRemote();
      ready = true;
      await updatePreview(remote);
      setStatus("ready", "Migration preview ready · no local data uploaded");
    } catch (error) {
      console.error("Migration preview failed.", error);
      setStatus("error", `Migration preview failed · ${error.message}`);
    }
  }

  async function approveMigration() {
    if (!client || !ready) return;
    state.migrationApproved = true;
    if (!saveState()) return;
    const button = document.getElementById("cloudMigrateButton");
    if (button) button.disabled = true;
    await refresh({ push: true });
  }

  function exportConflicts() {
    const blob = new Blob([JSON.stringify(conflicts, null, 2)], {
      type: "application/json",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `DSA_Cloud_Conflicts_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function scheduleSync() {
    if (applyingRemote || !ready) return;
    setStatus(
      state.migrationApproved ? "pending" : "ready",
      state.migrationApproved
        ? "Unsynced local changes · syncing…"
        : "Local changes saved · preview migration to enable cloud sync",
    );
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      refresh({ push: state.migrationApproved });
    }, 900);
  }

  function init() {
    const previewButton = document.getElementById("cloudPreviewButton");
    const migrateButton = document.getElementById("cloudMigrateButton");
    const exportButton = document.getElementById("cloudConflictExport");
    if (previewButton) previewButton.addEventListener("click", preview);
    if (migrateButton)
      migrateButton.addEventListener("click", approveMigration);
    if (exportButton) exportButton.addEventListener("click", exportConflicts);

    if (!client) {
      setStatus(
        "unconfigured",
        db
          ? "Cloud not configured · LocalStorage remains active"
          : "Supabase SDK unavailable · LocalStorage remains active",
      );
      const preview = document.getElementById("cloudMigrationPreview");
      if (preview)
        preview.textContent =
          "Set the project URL and publishable/anon key in js/supabase-config.js, then reload.";
      return;
    }

    window.addEventListener("dsa:local-data-changed", scheduleSync);
    window.addEventListener("dsa:log-changed", scheduleSync);
    window.addEventListener("online", () => refresh({ push: true }));
    window.setInterval(
      () => refresh({ push: state.migrationApproved }),
      20000,
    );
    refresh({ push: state.migrationApproved });
  }

  window.DSA_CLOUD_SYNC = Object.freeze({
    init,
    preview,
    syncNow: () => refresh({ push: true }),
    getDeletedHistoricalIds() {
      return state.deletedHistoricalIds;
    },
    get lastError() {
      return lastError;
    },
  });
})();
