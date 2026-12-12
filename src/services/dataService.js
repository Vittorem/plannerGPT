import { stateManager } from './state.js';
import { CATEGORY_COLORS, TASK_COLUMNS, ON_HOLD_KEY } from '../constants/index.js';

const COLUMN_KEYS = TASK_COLUMNS.map((column) => column.key);
const TASK_BUCKET_KEYS = [...COLUMN_KEYS, ON_HOLD_KEY];
const DEFAULT_TASK_TITLE = 'Nueva tarea';
const DEFAULT_CATEGORY_NAME = 'Nueva categoría';

function uuid() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Math.random().toString(16).slice(2)}-${Date.now()}`;
}

function createEmptyColumns() {
  return TASK_BUCKET_KEYS.reduce((acc, key) => {
    acc[key] = [];
    return acc;
  }, {});
}

function ensureTaskBuckets(category) {
  if (!category.tasks || typeof category.tasks !== 'object') {
    category.tasks = {};
  }
  TASK_BUCKET_KEYS.forEach((key) => {
    if (!Array.isArray(category.tasks[key])) {
      category.tasks[key] = [];
    }
  });
}

function getCategoryTuple(draft, categoryId) {
  const index = draft.categories.findIndex((category) => category.id === categoryId);
  if (index === -1) {
    throw new Error('Categoría no encontrada');
  }
  const category = draft.categories[index];
  ensureTaskBuckets(category);
  return [category, index];
}

function ensureColumnKey(columnKey) {
  if (!COLUMN_KEYS.includes(columnKey)) {
    throw new Error(`Columna ${columnKey} inválida`);
  }
}

function ensureBucketKey(bucketKey) {
  if (!TASK_BUCKET_KEYS.includes(bucketKey)) {
    throw new Error(`Contenedor ${bucketKey} invalido`);
  }
}

function findTaskLocation(category, taskId) {
  for (const columnKey of TASK_BUCKET_KEYS) {
    const tasks = category.tasks[columnKey];
    const index = tasks.findIndex((task) => task.id === taskId);
    if (index !== -1) {
      return { columnKey, index, task: tasks[index] };
    }
  }
  throw new Error('Tarea no encontrada');
}

function sanitizeText(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function normalizeTaskTitle(value) {
  const sanitized = sanitizeText(value, DEFAULT_TASK_TITLE);
  const baseTitle = sanitized || DEFAULT_TASK_TITLE;
  return baseTitle.toUpperCase();
}

export const dataService = {
  hydrate(remoteState) {
    stateManager.setStateFromRemote(remoteState);
  },
  clear() {
    stateManager.reset();
  },
  addCategory(name = DEFAULT_CATEGORY_NAME) {
    let createdCategory = null;
    const payload = {};

    stateManager.commit('category:add', payload, (draft) => {
      const palette = CATEGORY_COLORS;
      const { paletteIndex } = draft.metadata;
      const color = palette[paletteIndex % palette.length];
      draft.metadata.paletteIndex = (paletteIndex + 1) % palette.length;

      createdCategory = {
        id: uuid(),
        name: sanitizeText(name, DEFAULT_CATEGORY_NAME) || DEFAULT_CATEGORY_NAME,
        color,
        notes: '',
        isCollapsed: false,
        position: draft.categories.length,
        tasks: createEmptyColumns()
      };

      draft.categories.push(createdCategory);
      payload.categoryId = createdCategory.id;
    });

    return createdCategory;
  },
  updateCategoryName(categoryId, name) {
    const payload = { categoryId };

    stateManager.commit('category:update:name', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const nextName = sanitizeText(name, DEFAULT_CATEGORY_NAME).trim();
      category.name = nextName || DEFAULT_CATEGORY_NAME;
      payload.name = category.name;
    });
  },
  updateCategoryNotes(categoryId, notes) {
    const payload = { categoryId };
    stateManager.commit('category:update:notes', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      category.notes = sanitizeText(notes);
      payload.notes = category.notes;
    });
  },
  toggleCategoryCollapse(categoryId) {
    const payload = { categoryId };
    stateManager.commit('category:toggle:collapse', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      category.isCollapsed = !category.isCollapsed;
      payload.isCollapsed = category.isCollapsed;
    });
  },
  reorderCategories(categoryIdsInOrder) {
    const payload = { order: [...categoryIdsInOrder] };

    stateManager.commit('category:reorder', payload, (draft) => {
      const nextCategories = categoryIdsInOrder
        .map((id) => draft.categories.find((category) => category.id === id))
        .filter(Boolean);

      if (nextCategories.length !== draft.categories.length) {
        throw new Error('Los identificadores de categorías no son válidos.');
      }

      nextCategories.forEach((category, index) => {
        category.position = index;
      });

      draft.categories = nextCategories;
    });
  },
  deleteCategory(categoryId) {
    const payload = { categoryId };

    stateManager.commit('category:delete', payload, (draft) => {
      const index = draft.categories.findIndex((category) => category.id === categoryId);
      if (index === -1) return;

      const [removed] = draft.categories.splice(index, 1);
      draft.categories.forEach((category, idx) => {
        category.position = idx;
      });

      draft.trash = draft.trash.map((entry) => {
        if (entry.categoryId === removed.id) {
          return { ...entry, isRestoreAllowed: false };
        }
        return entry;
      });

      payload.removed = {
        id: removed.id,
        taskCount: TASK_BUCKET_KEYS.reduce((total, key) => total + removed.tasks[key].length, 0)
      };
    });
  },
  addTask(categoryId, title = DEFAULT_TASK_TITLE, columnKey = 'pending') {
    let createdTask = null;
    const payload = { categoryId };

    stateManager.commit('task:add', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      createdTask = {
        id: uuid(),
        title: normalizeTaskTitle(title),
        details: '',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        isTesting: false
      };
      const targetColumn = COLUMN_KEYS.includes(columnKey) ? columnKey : 'pending';
      if (!Array.isArray(category.tasks[targetColumn])) {
        category.tasks[targetColumn] = [];
      }
      category.tasks[targetColumn].unshift(createdTask);
      payload.task = { id: createdTask.id, columnKey: targetColumn };
    });

    return createdTask;
  },
  updateTaskTitle(categoryId, taskId, title) {
    const payload = { categoryId, taskId };

    stateManager.commit('task:update:title', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const { task } = findTaskLocation(category, taskId);
      task.title = normalizeTaskTitle(title);
      task.updatedAt = Date.now();
      payload.title = task.title;
    });
  },
  updateTaskDetails(categoryId, taskId, details) {
    const payload = { categoryId, taskId };

    stateManager.commit('task:update:details', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const { task } = findTaskLocation(category, taskId);
      task.details = sanitizeText(details);
      task.updatedAt = Date.now();
    });
  },
  setTaskTestingState(categoryId, taskId, isTesting) {
    const payload = {
      categoryId,
      taskId,
      isTesting: Boolean(isTesting),
    };

    stateManager.commit('task:update:testing', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const { task } = findTaskLocation(category, taskId);

      if (payload.isTesting) {
        task.isTesting = true;
      } else {
        delete task.isTesting;
      }

      task.updatedAt = Date.now();
    });
  },
  moveTask(categoryId, taskId, targetColumnKey, targetIndex) {
    ensureBucketKey(targetColumnKey);
    const payload = { categoryId, taskId, targetColumnKey, targetIndex };

    stateManager.commit('task:move', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const { columnKey: currentColumnKey, index, task } = findTaskLocation(category, taskId);

      category.tasks[currentColumnKey].splice(index, 1);
      const destination = category.tasks[targetColumnKey];
      const safeIndex = Math.max(0, Math.min(destination.length, targetIndex));

      if (targetColumnKey === ON_HOLD_KEY && currentColumnKey !== ON_HOLD_KEY) {
        task.onHoldEnteredAt = Date.now();
      } else if (currentColumnKey === ON_HOLD_KEY && targetColumnKey !== ON_HOLD_KEY) {
        delete task.onHoldEnteredAt;
      }

      destination.splice(safeIndex, 0, task);
      task.updatedAt = Date.now();

      payload.fromColumnKey = currentColumnKey;
    });
  },
  reorderTasks(categoryId, columnKey, taskIdsInOrder) {
    ensureColumnKey(columnKey);
    const payload = { categoryId, columnKey, order: [...taskIdsInOrder] };

    stateManager.commit('task:reorder', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const currentTasks = category.tasks[columnKey];
      const nextTasks = taskIdsInOrder
        .map((id) => currentTasks.find((task) => task.id === id))
        .filter(Boolean);
      if (nextTasks.length !== currentTasks.length) {
        throw new Error('Los identificadores de tareas no corresponden con la columna.');
      }
      category.tasks[columnKey] = nextTasks;
    });
  },
  sendTaskToTrash(categoryId, taskId) {
    const payload = { categoryId, taskId };

    stateManager.commit('task:trash:push', payload, (draft) => {
      const [category] = getCategoryTuple(draft, categoryId);
      const { columnKey, index, task } = findTaskLocation(category, taskId);
      if (columnKey !== 'completed') {
        throw new Error('Solo se pueden enviar a la papelera las tareas terminadas.');
      }
      category.tasks[columnKey].splice(index, 1);
      const entry = {
        id: uuid(),
        categoryId,
        categoryName: category.name,
        task: structuredClone(task),
        trashedAt: Date.now(),
        isRestoreAllowed: true
      };
      draft.trash.unshift(entry);
      payload.trashId = entry.id;
    });
  },
  restoreTaskFromTrash(trashId) {
    const payload = { trashId };

    stateManager.commit('task:trash:restore', payload, (draft) => {
      const index = draft.trash.findIndex((item) => item.id === trashId);
      if (index === -1) return;

      const [entry] = draft.trash.splice(index, 1);
      if (!entry.isRestoreAllowed) {
        draft.trash.splice(index, 0, entry);
        throw new Error('La categoría original ya no existe.');
      }
      const category = draft.categories.find((categoryItem) => categoryItem.id === entry.categoryId);
      if (!category) {
        entry.isRestoreAllowed = false;
        draft.trash.splice(index, 0, entry);
        throw new Error('La categoría original no está disponible.');
      }
      const task = {
        ...entry.task,
        updatedAt: Date.now()
      };
      delete task.onHoldEnteredAt;
      category.tasks.completed.unshift(task);
      payload.categoryId = category.id;
      payload.taskId = task.id;
    });
  },
  deleteTrashItem(trashId) {
    const payload = { trashId };
    stateManager.commit('task:trash:delete', payload, (draft) => {
      const index = draft.trash.findIndex((item) => item.id === trashId);
      if (index !== -1) {
        draft.trash.splice(index, 1);
      }
    });
  },
  purgeTrash() {
    const payload = { count: 0 };
    stateManager.commit('task:trash:purge', payload, (draft) => {
      payload.count = draft.trash.length;
      draft.trash = [];
    });
  },
  getSerializableState() {
    const { loading, syncing, ...rest } = stateManager.getState();
    return rest;
  }
};
