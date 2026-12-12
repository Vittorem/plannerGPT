const initialState = Object.freeze({
  schemaVersion: 1,
  loading: false,
  syncing: false,
  user: null,
  categories: [],
  trash: [],
  metadata: {
    paletteIndex: 0,
    lastChangeAt: null,
    lastSyncedAt: null,
    needsPersist: false
  }
});

let state = structuredClone(initialState);
const listeners = new Set();

function getSnapshot() {
  return structuredClone(state);
}

function emit(change) {
  const snapshot = getSnapshot();
  for (const listener of listeners) {
    try {
      listener(change, snapshot);
    } catch (error) {
      console.error('Error en listener de estado', error);
    }
  }
}

function commit(type, payload, mutator, options = {}) {
  const draft = getSnapshot();
  mutator(draft);
  
  Object.assign(state, draft);

  state.metadata.lastChangeAt = Date.now();
  if (!options.skipPersistFlag) {
    state.metadata.needsPersist = true;
  }
  
  emit({ type, payload: payload ?? null });
}

export const stateManager = {
  getState: getSnapshot,
  commit,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  setLoading(value) {
    state.loading = value;
    emit({ type: 'loading:set', payload: value });
  },
  setSyncing(value) {
    state.syncing = value;
    emit({ type: 'syncing:set', payload: value });
  },
  reset(payload = {}) {
    const next = structuredClone(initialState);
    Object.assign(state, next, payload);
    emit({ type: 'state:reset', payload: getSnapshot() });
  },
  setUser(user) {
    state.user = user;
    emit({ type: 'user:set', payload: user });
  },
  setPaletteIndex(index) {
    state.metadata.paletteIndex = index % 1000;
  },
  setStateFromRemote(remoteState) {
    const currentUser = state.user;
    const next = structuredClone(initialState);
    Object.assign(state, next, structuredClone(remoteState));
    state.user = currentUser;
    state.metadata.needsPersist = false;
    emit({ type: 'state:hydrate', payload: getSnapshot() });
  },
  markPersisted(timestamp = Date.now()) {
    state.metadata.needsPersist = false;
    state.metadata.lastSyncedAt = timestamp;
    emit({ type: 'state:persisted', payload: timestamp });
  }
};