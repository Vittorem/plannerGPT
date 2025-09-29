import { stateManager } from "./state.js";

import { renderLoginView } from "../components/loginView.js";

import { renderBoardView } from "../components/boardView.js";

import { TASK_COLUMNS } from "../constants/index.js";

import { createFragmentFromTemplate } from "../utils/dom.js";

import { formatRelativeTime, formatDateTime } from "../utils/date.js";

const registry = {
  root: null,

  view: null,

  categoriesBoard: null,

  emptyState: null,

  syncIndicator: null,

  profileName: null,

  profilePhoto: null,

  modalRoot: document.getElementById("modal-root"),

  modalsStack: [],

  categoryMap: new Map(),

  taskMap: new Map(),
};

export const uiService = {
  init() {
    registry.root = document.getElementById("app");

    renderLoginView(registry.root);

    registry.view = "login";

    stateManager.subscribe(handleStateChange);
  },

  renderFatalError(error) {
    if (!registry.root) return;

    registry.root.innerHTML = `

      <div class="mx-auto max-w-xl py-24 text-center text-slate-200">

        <h1 class="text-2xl font-semibold text-red-400">Error crÃ­tico</h1>

        <p class="mt-4 text-sm text-slate-400">${
          error?.message ?? "No se pudo inicializar la aplicaciÃ³n."
        }</p>

      </div>

    `;
  },

  getCategoryElement(categoryId) {
    return registry.categoryMap.get(categoryId)?.root ?? null;
  },

  getTasksListElement(categoryId, columnKey) {
    return (
      registry.categoryMap.get(categoryId)?.columns.get(columnKey)?.list ?? null
    );
  },

  getModalRoot() {
    return registry.modalRoot;
  },

  openModal(contentNode) {
    if (!registry.modalRoot) return;

    const backdrop = document.createElement("div");

    backdrop.className = "modal-backdrop fade-enter";

    backdrop.dataset.role = "modal-backdrop";

    const modal = document.createElement("div");

    modal.className = "modal";

    modal.dataset.role = "modal";

    modal.appendChild(contentNode);

    backdrop.appendChild(modal);

    registry.modalRoot.appendChild(backdrop);

    registry.modalsStack.push(backdrop);

    requestAnimationFrame(() => backdrop.classList.add("fade-enter-active"));

    return backdrop;
  },

  closeTopModal() {
    const backdrop = registry.modalsStack.pop();

    backdrop?.remove();
  },

  closeAllModals() {
    registry.modalsStack.forEach((backdrop) => backdrop.remove());

    registry.modalsStack = [];
  },

  updateSyncIndicator(isSyncing) {
    if (!registry.syncIndicator) return;

    registry.syncIndicator.classList.toggle("hidden", !isSyncing);
  },
};

function handleStateChange(change, currentState) {
  ensureBoardView(currentState);

  switch (change.type) {
    case "user:set":
      if (!change.payload) {
        resetBoard();
        renderLoginView(registry.root);
        registry.view = "login";
      }
      break;

    case "state:hydrate":
    case "category:reorder":
      renderCategories(currentState.categories);
      updateTrashBadge(currentState.trash.length);
      break;

    case "category:add":
      renderCategories(
        currentState.categories,
        change.payload?.categoryId ?? null
      );
      updateTrashBadge(currentState.trash.length);
      break;

    case "category:delete":
      removeCategoryEntry(change.payload.categoryId);
      updateEmptyState(currentState.categories.length === 0);
      break;

    case "category:toggle:collapse":
      const categoryEntry = registry.categoryMap.get(change.payload.categoryId);
      if (categoryEntry) {
        const categoryState = currentState.categories.find(
          (c) => c.id === change.payload.categoryId
        );
        if (categoryState) {
          updateCategoryEntry(categoryEntry, categoryState);
        }
      }
      break;

    case "category:update:name":
    case "category:update:notes":
      const catEntry = registry.categoryMap.get(change.payload.categoryId);
      if (catEntry) {
        const catState = currentState.categories.find(
          (c) => c.id === change.payload.categoryId
        );
        if (catState) {
          updateCategoryEntry(catEntry, catState);
        }
      }
      break;

    case "task:add":
    case "task:move":
    case "task:reorder":
    case "task:update:title":
    case "task:update:details":
      const taskCatEntry = registry.categoryMap.get(change.payload.categoryId);
      if (taskCatEntry) {
        const taskCatState = currentState.categories.find(
          (c) => c.id === change.payload.categoryId
        );
        if (taskCatState) {
          updateCategoryEntry(taskCatEntry, taskCatState);
        }
      }
      break;

    case "task:trash:push":
    case "task:trash:restore":
      renderCategories(currentState.categories);
      updateTrashBadge(currentState.trash.length);
      break;

    case "task:trash:delete":
    case "task:trash:purge":
      updateTrashBadge(currentState.trash.length);
      break;

    case "loading:set":
      toggleLoadingOverlay(change.payload);
      break;

    case "syncing:set":
      uiService.updateSyncIndicator(Boolean(change.payload));
      break;

    case "state:reset":
      resetBoard();
      break;

    default:
      break;
  }
}

function ensureBoardView(state) {
  if (!registry.root) return;

  const firstRender = registry.view !== "board";

  if (state.user && firstRender) {
    renderBoardView(registry.root, state);

    cacheBoardReferences();

    registry.view = "board";
  }

  updateProfile(state.user);

  if (firstRender) {
    renderCategories(state.categories);

    updateTrashBadge(state.trash.length);
  }
}

function cacheBoardReferences() {
  registry.categoriesBoard = registry.root.querySelector(
    '[data-role="categories-board"]'
  );

  registry.emptyState = registry.root.querySelector(
    '[data-role="empty-state"]'
  );

  registry.syncIndicator = registry.root.querySelector(
    '[data-role="sync-indicator"]'
  );

  registry.profileName = registry.root.querySelector(
    '[data-role="profile-name"]'
  );

  registry.profilePhoto = registry.root.querySelector(
    '[data-role="profile-photo"]'
  );
}

function resetBoard() {
  registry.categoryMap.forEach((entry) => entry.root.remove());

  registry.taskMap.clear();

  registry.categoryMap.clear();

  if (registry.categoriesBoard) {
    registry.categoriesBoard.innerHTML = "";
  }

  uiService.closeAllModals();
}

function updateProfile(user) {
  if (!registry.profileName || !registry.profilePhoto) return;

  registry.profileName.textContent = user?.displayName ?? "";

  const photoUrl = user?.photoURL ?? "";

  if (photoUrl) {
    registry.profilePhoto.src = photoUrl;

    registry.profilePhoto.referrerPolicy = "no-referrer";
  } else {
    registry.profilePhoto.removeAttribute("src");
  }
}

function renderCategories(categories, focusCategoryId = null) {
  if (!registry.categoriesBoard) return;

  const presentIds = new Set();

  categories

    .slice()

    .sort((a, b) => a.position - b.position)

    .forEach((category, index) => {
      presentIds.add(category.id);

      const entry = ensureCategoryEntry(category);

      updateCategoryEntry(entry, category, focusCategoryId === category.id);

      const expectedNode = registry.categoriesBoard.children[index];

      if (expectedNode !== entry.root) {
        registry.categoriesBoard.insertBefore(entry.root, expectedNode ?? null);
      }
    });

  Array.from(registry.categoryMap.keys())

    .filter((categoryId) => !presentIds.has(categoryId))

    .forEach((categoryId) => removeCategoryEntry(categoryId));

  updateEmptyState(categories.length === 0);
}

function ensureCategoryEntry(category) {
  let entry = registry.categoryMap.get(category.id);

  if (entry) return entry;

  const root = createFragmentFromTemplate("category-template");

  root.dataset.categoryId = category.id;

  const headerColor = root.querySelector(".category__color");

  const titleInput = root.querySelector(".category__title");

  const collapseButton = root.querySelector(".category__collapse");

  titleInput.placeholder = "Nombre de la categoría";

  const deleteButton = root.querySelector(".category__delete");

  const notesInput = root.querySelector(".category__notes");

  const body = root.querySelector(".category__body");

  const board = root.querySelector(".category__board");

  const addTaskButton = root.querySelector(".category__add-task");

  const columns = new Map();

  TASK_COLUMNS.forEach((column) => {
    const columnNode = document.createElement("div");

    columnNode.className =
      "board-column flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4";

    columnNode.dataset.columnKey = column.key;

    columnNode.dataset.categoryId = category.id;

    const columnHeader = document.createElement("div");

    columnHeader.className =
      "flex items-center justify-between gap-2 text-sm font-semibold text-slate-600";

    const headerLabel = document.createElement("span");

    headerLabel.className = "inline-flex items-center gap-2";

    const headerBadge = document.createElement("span");

    headerBadge.className = "h-2.5 w-2.5 rounded-full";

    headerBadge.style.backgroundColor = getColumnAccentColor(column.key);

    const headerText = document.createElement("span");

    headerText.textContent = column.label;

    headerLabel.append(headerBadge, headerText);

    const countBadge = document.createElement("span");

    countBadge.className =
      "rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 shadow-sm";

    countBadge.textContent = "0";

    columnHeader.append(headerLabel, countBadge);

    const tasksList = document.createElement("div");

    tasksList.className = "tasks-list flex flex-col gap-3";

    tasksList.dataset.role = "tasks-list";

    tasksList.dataset.columnKey = column.key;

    tasksList.dataset.categoryId = category.id;

    columnNode.append(columnHeader, tasksList);

    board.appendChild(columnNode);

    columns.set(column.key, {
      root: columnNode,

      header: columnHeader,

      label: headerText,

      countBadge,

      list: tasksList,
    });
  });

  titleInput.dataset.role = "category-title";

  collapseButton.dataset.role = "category-collapse";

  deleteButton.dataset.role = "category-delete";

  notesInput.dataset.role = "category-notes";

  addTaskButton.dataset.role = "category-add-task";

  // Event listener para las pestañas en móvil
  board.addEventListener("click", (event) => {
    const tabButton = event.target.closest("[data-role='column-tab']");
    if (!tabButton) return;

    const { columnKey } = tabButton.dataset;
    board
      .querySelectorAll("[data-role='column-tab']")
      .forEach((btn) => btn.classList.remove("active"));
    tabButton.classList.add("active");

    board
      .querySelectorAll(".board-column")
      .forEach((col) =>
        col.classList.toggle("hidden", col.dataset.columnKey !== columnKey)
      );
  });

  entry = {
    id: category.id,

    root,

    headerColor,

    titleInput,

    collapseButton,

    deleteButton,

    notesInput,

    body,

    board,

    addTaskButton,

    columns,
  };

  registry.categoryMap.set(category.id, entry);

  registry.categoriesBoard.appendChild(root);

  return entry;
}

function updateCategoryEntry(entry, category, autoFocus = false) {
  entry.root.dataset.categoryId = category.id;

  entry.headerColor.style.background = category.color;

  entry.titleInput.value = category.name;

  entry.titleInput.dataset.categoryId = category.id;

  entry.notesInput.value = category.notes ?? "";

  entry.notesInput.dataset.categoryId = category.id;

  entry.collapseButton.dataset.categoryId = category.id;

  entry.deleteButton.dataset.categoryId = category.id;

  entry.addTaskButton.dataset.categoryId = category.id;

  entry.root.style.borderColor = `${category.color}33`;

  entry.root.style.boxShadow = `0 0 0 1px ${category.color}1a`;

  entry.body.classList.toggle("hidden", category.isCollapsed);

  entry.root.dataset.collapsed = category.isCollapsed ? "true" : "false";

  entry.collapseButton.setAttribute(
    "aria-expanded",
    (!category.isCollapsed).toString()
  );

  TASK_COLUMNS.forEach((column) => {
    const columnEntry = entry.columns.get(column.key);

    if (!columnEntry) return;

    const tasks = Array.isArray(category.tasks?.[column.key])
      ? category.tasks[column.key]
      : [];

    columnEntry.countBadge.textContent = String(tasks.length);

    renderTasksForColumn(category.id, column.key, tasks, columnEntry.list);
  });

  if (autoFocus) {
    entry.titleInput.focus();

    entry.titleInput.select?.();
  }
}
function createMobileTabs(board, categoryId) {
  const tabsContainer = document.createElement("div");
  tabsContainer.className = "category__tabs"; // Usado para ocultar en desktop
  TASK_COLUMNS.forEach((column, index) => {
    const tabButton = document.createElement("button");
    tabButton.className = "category__tab";
    if (index === 0) tabButton.classList.add("active");
    tabButton.dataset.role = "column-tab";
    tabButton.dataset.columnKey = column.key;
    tabButton.textContent = column.label;
    tabsContainer.appendChild(tabButton);
  });
  board.before(tabsContainer);
}

function renderTasksForColumn(categoryId, columnKey, tasks, listElement) {
  const seenIds = new Set();

  tasks.forEach((task, index) => {
    const taskEntry = ensureTaskEntry(categoryId, columnKey, task);

    seenIds.add(task.id);

    if (listElement.children[index] !== taskEntry.element) {
      listElement.insertBefore(
        taskEntry.element,
        listElement.children[index] ?? null
      );
    }

    updateTaskEntry(taskEntry, task, categoryId, columnKey);
  });

  Array.from(listElement.children).forEach((child) => {
    const { taskId } = child.dataset;

    if (!seenIds.has(taskId)) {
      listElement.removeChild(child);

      registry.taskMap.delete(getTaskKey(categoryId, taskId));
    }
  });

  if (!listElement.children.length) {
    listElement.classList.add("tasks-list--empty");
  } else {
    listElement.classList.remove("tasks-list--empty");
  }
}

function ensureTaskEntry(categoryId, columnKey, task) {
  const key = getTaskKey(categoryId, task.id);

  let entry = registry.taskMap.get(key);

  if (entry) return entry;

  const element = createFragmentFromTemplate("task-template");

  const titleInput = element.querySelector(".task__title");

  const meta = element.querySelector(".task__meta");

  const detailsButton = element.querySelector(".task__details");

  element.dataset.taskId = task.id;

  element.dataset.categoryId = categoryId;

  element.dataset.columnKey = columnKey;

  element.dataset.columnTheme = columnKey;

  titleInput.dataset.role = "task-title";

  titleInput.dataset.taskId = task.id;

  titleInput.dataset.categoryId = categoryId;

  detailsButton.dataset.role = "task-details";

  detailsButton.dataset.taskId = task.id;

  detailsButton.dataset.categoryId = categoryId;

  entry = { element, titleInput, meta, detailsButton };

  registry.taskMap.set(key, entry);

  return entry;
}

function updateTaskEntry(entry, task, categoryId, columnKey) {
  entry.element.dataset.columnKey = columnKey;

  entry.element.dataset.columnTheme = columnKey;

  entry.titleInput.value = task.title ?? "";

  entry.titleInput.setAttribute("aria-label", `Editar tarea: ${task.title}`);

  const lastUpdate = task.updatedAt ?? task.createdAt;

  entry.meta.textContent = formatDateTime(lastUpdate);

  entry.meta.title = `Actualizado ${formatRelativeTime(
    lastUpdate
  )}\nCreada: ${formatDateTime(task.createdAt)}`;

  entry.detailsButton.classList.remove("hidden");

  requestAnimationFrame(() => {
    autoResizeTextarea(entry.titleInput);
  });
}

function removeCategoryEntry(categoryId) {
  const entry = registry.categoryMap.get(categoryId);

  if (!entry) return;

  entry.root.remove();

  registry.categoryMap.delete(categoryId);

  Array.from(registry.taskMap.keys())

    .filter((key) => key.startsWith(`${categoryId}:`))

    .forEach((taskKey) => registry.taskMap.delete(taskKey));
}

function updateEmptyState(isEmpty) {
  registry.emptyState?.classList.toggle("hidden", !isEmpty);

  registry.categoriesBoard?.classList.toggle("hidden", isEmpty);
}

function updateTrashBadge(count) {
  const trashButton = registry.root?.querySelector('[data-role="open-trash"]');

  if (!trashButton) return;

  let badge = trashButton.querySelector('[data-role="trash-count"]');

  if (!badge) {
    badge = document.createElement("span");

    badge.dataset.role = "trash-count";

    badge.className =
      "inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-red-500/20 px-2 text-xs font-semibold text-red-300";

    trashButton.appendChild(badge);
  }

  badge.textContent = String(count);

  badge.classList.toggle("hidden", count === 0);
}

function toggleLoadingOverlay(isLoading) {
  if (!registry.root) return;

  let overlay = document.querySelector('[data-role="loading-overlay"]');

  if (isLoading) {
    if (!overlay) {
      overlay = document.createElement("div");

      overlay.dataset.role = "loading-overlay";

      overlay.className =
        "fixed inset-0 z-40 grid place-items-center bg-slate-950/70 backdrop-blur-sm";

      overlay.innerHTML = `

        <div class="flex flex-col items-center gap-4 text-slate-200">

          <span class="h-10 w-10 animate-spin rounded-full border-2 border-planner-accent/40 border-t-planner-accent"></span>

          <p class="text-sm text-slate-400">Cargando tus datos...</p>

        </div>

      `;

      document.body.appendChild(overlay);
    }
  } else if (overlay) {
    overlay.remove();
  }
}

function getColumnAccentColor(columnKey) {
  switch (columnKey) {
    case "inProgress":
      return "#38bdf8";

    case "priority":
      return "#f97316";

    case "completed":
      return "#22c55e";

    default:
      return "#64748b";
  }
}

function getTaskKey(categoryId, taskId) {
  return `${categoryId}:${taskId}`;
}

function autoResizeTextarea(textarea) {
  if (!textarea || !document.body.contains(textarea)) return;
  textarea.style.height = "auto";
  const computedStyle = getComputedStyle(textarea);
  const borderTop = parseFloat(computedStyle.borderTopWidth);
  const borderBottom = parseFloat(computedStyle.borderBottomWidth);
  const verticalBorders = borderTop + borderBottom;
  const nextHeight = Math.max(textarea.scrollHeight + verticalBorders, 32);
  textarea.style.height = `${nextHeight}px`;
}
