import { dataService } from "./dataService.js";
import { stateManager } from "./state.js";
import {
  initFirebase,
  loginWithGoogle,
  logout as firebaseLogout,
  subscribeToAuthChanges,
  loadUserSnapshot,
  bootstrapUserDocument,
  subscribeToUserState,
  saveUserState,
} from "./firebaseService.js";
const SAVE_DEBOUNCE_MS = 700;

let currentUser = null;
let unsubscribeAuth = null;
let unsubscribeRemote = null;
let saveTimer = null;
let isApplyingRemote = false;
let skipNextRemoteEmission = false;

export const syncService = {
  async init() {
    await initFirebase();
    if (unsubscribeAuth) return;
    unsubscribeAuth = subscribeToAuthChanges(handleAuthChange);
    stateManager.subscribe(handleStateMutation);
  },
  async login() {
    return loginWithGoogle();
  },
  async logout() {
    await firebaseLogout();
  },
  dispose() {
    unsubscribeAuth?.();
    unsubscribeRemote?.();
    unsubscribeAuth = null;
    unsubscribeRemote = null;
    currentUser = null;
  },
};

async function handleAuthChange(user) {
  clearRemoteSubscription();
  cancelPendingSave();

  if (!user) {
    currentUser = null;
    dataService.clear();
    stateManager.setUser(null);
    stateManager.setLoading(false);
    return;
  }

  currentUser = user;
  stateManager.setUser({
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  });

  stateManager.setLoading(true);
  try {
    let remoteState = await loadUserSnapshot(user.uid);
    if (!remoteState) {
      const defaultState = dataService.getSerializableState();
      remoteState = await bootstrapUserDocument(user.uid, defaultState);
    }
    isApplyingRemote = true;
    dataService.hydrate(remoteState);
    stateManager.markPersisted(
      remoteState.metadata?.lastSyncedAt ?? Date.now()
    );
    isApplyingRemote = false;
  } catch (error) {
    console.error("Error cargando datos del usuario", error);
    isApplyingRemote = false;
  } finally {
    stateManager.setLoading(false);
  }

  subscribeToRemoteState(user.uid);
}

let inFlightSaveTimestamp = 0;

function subscribeToRemoteState(uid) {
  skipNextRemoteEmission = true;
  unsubscribeRemote = subscribeToUserState(uid, (remoteState) => {
    if (!remoteState) return;
    if (skipNextRemoteEmission) {
      skipNextRemoteEmission = false;
      return;
    }
    if (isApplyingRemote) return;
    const currentState = stateManager.getState();
    if (currentState.metadata?.needsPersist) {
      return;
    }
    const localChangeAt = currentState.metadata?.lastChangeAt ?? 0;
    const remoteSyncedAt = remoteState.metadata?.lastSyncedAt ?? 0;
    if (localChangeAt > remoteSyncedAt) {
      return;
    }
    try {
      isApplyingRemote = true;
      dataService.hydrate(remoteState);
      stateManager.markPersisted(
        remoteState.metadata?.lastSyncedAt ?? Date.now()
      );
    } finally {
      isApplyingRemote = false;
    }
  });
}

function handleStateMutation(change, stateSnapshot) {
  if (!currentUser) return;
  if (isApplyingRemote) return;
  const shouldPersist = Boolean(stateSnapshot.metadata?.needsPersist);
  if (!shouldPersist) return;
  scheduleSave();
}

function scheduleSave() {
  cancelPendingSave();
  saveTimer = setTimeout(executeSave, SAVE_DEBOUNCE_MS);
}

async function executeSave() {
  if (!currentUser) return;
  const stateSnapshot = stateManager.getState();
  const changeTimestamp = stateSnapshot.metadata?.lastChangeAt ?? Date.now();
  inFlightSaveTimestamp = changeTimestamp;
  const snapshot = dataService.getSerializableState();
  try {
    stateManager.setSyncing(true);
    await saveUserState(currentUser.uid, snapshot);
    
    const currentState = stateManager.getState();
    const latestChange = currentState.metadata?.lastChangeAt ?? 0;
    
    if (latestChange <= inFlightSaveTimestamp) {
      stateManager.markPersisted(Date.now());
    } else {
      scheduleSave();
    }
  } catch (error) {
    console.error("Error guardando cambios en Firestore", error);
    scheduleSave();
  } finally {
    stateManager.setSyncing(false);
    saveTimer = null;
  }
}

function cancelPendingSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function clearRemoteSubscription() {
  unsubscribeRemote?.();
  unsubscribeRemote = null;
}
