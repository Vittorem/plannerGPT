import { firebaseConfig } from '../config/firebaseConfig.js';
import { TASK_COLUMNS, ON_HOLD_KEY } from '../constants/index.js';

const FIREBASE_VERSION = '10.12.2';
const COLLECTION_NAME = 'users';
const SCHEMA_VERSION = 1;
const COLUMN_KEYS = TASK_COLUMNS.map((column) => column.key);
const TASK_BUCKET_KEYS = [...COLUMN_KEYS, ON_HOLD_KEY];
const DEFAULT_TASK_TITLE = 'Nueva tarea';

let firebaseCore = null;

function uuid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Math.random().toString(16).slice(2)}-${Date.now()}`;
}

function normalizeTaskTitleValue(value) {
  const sanitized = typeof value === 'string' ? value : DEFAULT_TASK_TITLE;
  const baseTitle = sanitized || DEFAULT_TASK_TITLE;
  return baseTitle.toUpperCase();
}

async function loadFirebaseModules() {
  const [appModule, authModule, firestoreModule] = await Promise.all([
    import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-app.js`),
    import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-auth.js`),
    import(/* @vite-ignore */ `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}/firebase-firestore.js`)
  ]);

  return { appModule, authModule, firestoreModule };
}

export async function initFirebase() {
  if (firebaseCore) return firebaseCore;

  const { appModule, authModule, firestoreModule } = await loadFirebaseModules();
  const { initializeApp } = appModule;
  const {
    getAuth,
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    setPersistence,
    browserLocalPersistence
  } = authModule;
  const {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    onSnapshot,
    serverTimestamp
  } = firestoreModule;

  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  auth.useDeviceLanguage?.();
  await setPersistence(auth, browserLocalPersistence);

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const db = getFirestore(app);

  firebaseCore = {
    app,
    auth,
    provider,
    db,
    onAuthStateChanged,
    signInWithPopup,
    signOut,
    setDoc,
    getDoc,
    doc,
    onSnapshot,
    serverTimestamp
  };

  return firebaseCore;
}

function ensureInitialized() {
  if (!firebaseCore) {
    throw new Error('Firebase aún no está inicializado.');
  }
  return firebaseCore;
}

function userDocRef(uid) {
  const { db, doc } = ensureInitialized();
  return doc(db, COLLECTION_NAME, uid);
}

function normalizeTask(rawTask) {
  if (!rawTask) {
    return null;
  }
  const id = typeof rawTask.id === 'string' ? rawTask.id : uuid();
  const onHoldEnteredAt =
    typeof rawTask.onHoldEnteredAt === 'number' ? rawTask.onHoldEnteredAt : null;
  const isTesting = rawTask.isTesting === true;
  return {
    id,
    title: normalizeTaskTitleValue(rawTask.title),
    details: typeof rawTask.details === 'string' ? rawTask.details : '',
    createdAt: typeof rawTask.createdAt === 'number' ? rawTask.createdAt : Date.now(),
    updatedAt: typeof rawTask.updatedAt === 'number' ? rawTask.updatedAt : Date.now(),
    ...(onHoldEnteredAt !== null ? { onHoldEnteredAt } : {}),
    ...(isTesting ? { isTesting: true } : {})
  };
}

function normalizeCategory(rawCategory, index) {
  if (!rawCategory) {
    return null;
  }
  const tasks = TASK_BUCKET_KEYS.reduce((acc, key) => {
    const items = Array.isArray(rawCategory.tasks?.[key]) ? rawCategory.tasks[key] : [];
    acc[key] = items
      .map((task) => normalizeTask(task))
      .filter(Boolean);
    return acc;
  }, {});

  return {
    id: typeof rawCategory.id === 'string' ? rawCategory.id : uuid(),
    name: typeof rawCategory.name === 'string' && rawCategory.name.trim()
      ? rawCategory.name.trim()
      : `Categoría ${index + 1}`,
    color: typeof rawCategory.color === 'string' ? rawCategory.color : '#38bdf8',
    notes: typeof rawCategory.notes === 'string' ? rawCategory.notes : '',
    isCollapsed: Boolean(rawCategory.isCollapsed),
    position: typeof rawCategory.position === 'number' ? rawCategory.position : index,
    tasks
  };
}

function normalizeTrashEntry(entry) {
  if (!entry) return null;
  return {
    id: typeof entry.id === 'string' ? entry.id : uuid(),
    categoryId: entry.categoryId,
    categoryName: entry.categoryName ?? 'Categoría eliminada',
    task: normalizeTask(entry.task),
    trashedAt: typeof entry.trashedAt === 'number' ? entry.trashedAt : Date.now(),
    isRestoreAllowed: Boolean(entry.isRestoreAllowed)
  };
}

function normalizeRemoteState(snapshot) {
  if (!snapshot) {
    return {
      schemaVersion: SCHEMA_VERSION,
      categories: [],
      trash: [],
      metadata: {
        paletteIndex: 0,
        lastSyncedAt: Date.now(),
        needsPersist: false
      }
    };
  }
  const data = { ...snapshot };

  const categories = Array.isArray(data.categories)
    ? data.categories
        .map((category, index) => normalizeCategory(category, index))
        .filter(Boolean)
        .sort((a, b) => a.position - b.position)
    : [];

  const trash = Array.isArray(data.trash)
    ? data.trash
        .map((item) => normalizeTrashEntry(item))
        .filter((item) => item?.task)
    : [];

  const metadata = {
    paletteIndex: Number(data.metadata?.paletteIndex ?? 0),
    lastSyncedAt: data.metadata?.lastSyncedAt instanceof Date
      ? data.metadata.lastSyncedAt.getTime()
      : typeof data.metadata?.lastSyncedAt === 'number'
        ? data.metadata.lastSyncedAt
        : Date.now(),
    needsPersist: false
  };

  return {
    schemaVersion: data.schemaVersion ?? SCHEMA_VERSION,
    categories,
    trash,
    metadata
  };
}

export async function loginWithGoogle() {
  const { auth, provider, signInWithPopup } = await initFirebase();
  return signInWithPopup(auth, provider);
}

export async function logout() {
  const { auth, signOut } = ensureInitialized();
  return signOut(auth);
}

export function subscribeToAuthChanges(callback) {
  const { auth, onAuthStateChanged } = ensureInitialized();
  return onAuthStateChanged(auth, callback);
}

export async function loadUserSnapshot(uid) {
  const { getDoc } = ensureInitialized();
  const ref = userDocRef(uid);
  const docSnap = await getDoc(ref);
  if (!docSnap.exists()) {
    return null;
  }
  const data = docSnap.data();
  return normalizeRemoteState({
    ...data,
    metadata: {
      ...data.metadata,
      lastSyncedAt: data.metadata?.lastSyncedAt?.toMillis
        ? data.metadata.lastSyncedAt.toMillis()
        : data.metadata?.lastSyncedAt
    }
  });
}

export async function bootstrapUserDocument(uid, defaultState) {
  const { setDoc, serverTimestamp } = ensureInitialized();
  const ref = userDocRef(uid);
  const payload = {
    ...defaultState,
    schemaVersion: SCHEMA_VERSION,
    metadata: {
      ...defaultState.metadata,
      lastSyncedAt: serverTimestamp()
    }
  };
  await setDoc(ref, payload, { merge: true });
  return normalizeRemoteState({
    ...payload,
    metadata: {
      ...payload.metadata,
      lastSyncedAt: Date.now()
    }
  });
}

export async function saveUserState(uid, state) {
  const { setDoc, serverTimestamp } = ensureInitialized();
  const ref = userDocRef(uid);
  const payload = {
    schemaVersion: SCHEMA_VERSION,
    categories: state.categories ?? [],
    trash: state.trash ?? [],
    metadata: {
      ...state.metadata,
      lastSyncedAt: serverTimestamp()
    }
  };
  await setDoc(ref, payload, { merge: true });
}

export function subscribeToUserState(uid, callback) {
  const { onSnapshot } = ensureInitialized();
  const ref = userDocRef(uid);
  return onSnapshot(ref, (snapshot) => {
    if (!snapshot.exists()) {
      callback(null);
      return;
    }
    // Ignora eventos generados localmente por la propia escritura del cliente
    if (snapshot.metadata.hasPendingWrites) {
      return;
    }
    const data = snapshot.data();
    callback(
      normalizeRemoteState({
        ...data,
        metadata: {
          ...data.metadata,
          lastSyncedAt: data.metadata?.lastSyncedAt?.toMillis
            ? data.metadata.lastSyncedAt.toMillis()
            : data.metadata?.lastSyncedAt
        }
      })
    );
  });
}
