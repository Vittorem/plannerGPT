import { stateManager } from "./state.js";
import { renderLoginView } from "../components/loginView.js";
import { TASK_COLUMNS, ON_HOLD_KEY, ON_HOLD_LABEL } from "../constants/index.js";

import { createFragmentFromTemplate } from "../utils/dom.js";

import { formatRelativeTime, formatDateTime, formatDate } from "../utils/date.js";

const ON_HOLD_MONTH_LABELS = [
  "ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC",
];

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

  onHoldTaskMap: new Map(),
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

        <p class="mt-4 text-sm text-slate-400">${error?.message ?? "No se pudo inicializar la aplicaciÃ³n."
      }</p>

      </div>

    `;
  },

  getCategoryElement(categoryId) {
    return registry.categoryMap.get(categoryId)?.root ?? null;
  },

  getTasksListElement(categoryId, columnKey) {
    const entry = registry.categoryMap.get(categoryId);
    if (!entry) return null;
    if (columnKey === ON_HOLD_KEY) {
      return entry.onHold?.list ?? null;
    }
    return entry.columns.get(columnKey)?.list ?? null;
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

  render(state) {
    renderCategories(state.categories);
    updateTrashBadge(state.trash.length);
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
    case "task:update:testing":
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
    // La lógica de renderBoardView se mueve aquí para simplificar y evitar inconsistencias.
    registry.root.innerHTML = `
    <div class="flex min-h-screen flex-col" data-view="board">      
      <header class="app-header p-4 md:py-6 md:px-6">
        <div class="mx-auto flex w-full flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-semibold text-slate-800 dark:text-slate-100">Planner personal</h1>
            <p class="hidden text-sm text-slate-500 md:block dark:text-slate-400">Organiza, prioriza y mantén el avance de tus tareas.</p>
          </div>
          <div class="flex items-center gap-3">
             <button
              onclick="document.documentElement.classList.toggle('dark')"
              class="theme-toggle rounded-full p-2.5"
              title="Cambiar tema"
            >
              <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" />
              </svg>
            </button>
            <div class="flex items-center gap-3 rounded-full border border-slate-200 bg-white p-2 text-sm shadow-sm md:px-3 md:py-2 dark:border-slate-700 dark:bg-slate-800">
              <img data-role="profile-photo" class="h-9 w-9 rounded-full border-slate-200 object-cover" alt="Avatar" src="${state.user?.photoURL ?? ""
      }" referrerpolicy="no-referrer" />
              <span data-role="profile-name" class="hidden font-medium text-slate-700 md:inline dark:text-slate-200">${state.user?.displayName ?? ""
      }</span>
            </div>
            <button data-role="logout" class="rounded-full border border-slate-200 bg-white p-2.5 text-sm font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-500 md:px-4 md:py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-red-900/30 dark:hover:text-red-400">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main class="mx-auto flex w-full flex-1 flex-col gap-6 px-6 py-8">
        <div class="flex flex-wrap items-center gap-3">
          <button data-role="add-category" class="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-600 transition hover:bg-emerald-100 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400 dark:hover:bg-emerald-900/40">Nueva categoría</button>
          <button data-role="export-pdf" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400">Exportar a PDF</button>
          <label class="relative inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400">Importar desde PDF<input type="file" accept="application/pdf" data-role="import-pdf" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
          <button data-role="open-trash" class="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-100 dark:border-red-900/30 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40">Papelera</button>
          <div data-role="sync-indicator" class="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-600 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400"><span class="h-2 w-2 animate-ping rounded-full bg-emerald-400"></span><span class="sync-dots" aria-hidden="true"><span></span><span></span><span></span></span><span class="sr-only">Sincronizando</span></div>
        </div>
        <section id="categories-board" data-role="categories-board" class="grid grid-cols-1 gap-4 pb-16"></section>
        <div data-role="empty-state" class="hidden rounded-xl border border-dashed border-slate-300 bg-white px-8 py-16 text-center shadow-sm dark:border-slate-700 dark:bg-slate-800/50"><h2 class="text-lg font-semibold text-slate-700 dark:text-slate-200">Crea tu primera categoría</h2><p class="mt-2 text-sm text-slate-500 dark:text-slate-400">Agrupa las tareas por proyectos o áreas para comenzar a trabajar.</p></div>
      </main>
    </div>`;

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
      "board-column flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800";

    columnNode.dataset.columnKey = column.key;

    columnNode.dataset.categoryId = category.id;

    const columnHeader = document.createElement("div");

    columnHeader.className =
      "flex items-center justify-between gap-2 text-sm font-semibold text-slate-600 dark:text-slate-400";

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
      "rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 shadow-sm dark:bg-slate-700 dark:text-slate-300";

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

  const onHoldSection = document.createElement("div");
  onHoldSection.className =
    "on-hold-section relative mt-2 flex flex-col gap-3 rounded-xl border border-slate-200/60 bg-slate-50/60 p-4 dark:border-slate-700/60 dark:bg-slate-800/60";
  onHoldSection.dataset.role = "onhold-container";
  onHoldSection.dataset.categoryId = category.id;

  const onHoldToggle = document.createElement("button");
  onHoldToggle.type = "button";
  onHoldToggle.className =
    "on-hold-toggle relative z-10 grid w-full place-items-center rounded-xl border border-transparent bg-transparent px-4 py-5 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 dark:text-slate-400";
  onHoldToggle.dataset.role = "onhold-open";
  onHoldToggle.dataset.categoryId = category.id;

  const onHoldTitle = document.createElement("span");
  onHoldTitle.className = "on-hold-toggle__title";
  onHoldTitle.textContent = ON_HOLD_LABEL;

  const onHoldCount = document.createElement("span");
  onHoldCount.className = "on-hold-toggle__count";
  onHoldCount.textContent = "0";

  onHoldToggle.append(onHoldTitle, onHoldCount);

  const onHoldList = document.createElement("div");
  onHoldList.className =
    "on-hold-list on-hold-list--collapsed flex min-h-[2.5rem] flex-col gap-2 overflow-hidden";
  onHoldList.dataset.role = "tasks-list";
  onHoldList.dataset.variant = "onHold";
  onHoldList.dataset.columnKey = ON_HOLD_KEY;
  onHoldList.dataset.categoryId = category.id;

  onHoldSection.append(onHoldToggle, onHoldList);

  body.insertBefore(onHoldSection, notesInput);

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

    onHold: {
      wrapper: onHoldSection,
      toggle: onHoldToggle,
      countBadge: onHoldCount,
      list: onHoldList,
    },
  };

  registry.categoryMap.set(category.id, entry);

  registry.categoriesBoard.appendChild(root);

  return entry;
}

function updateCategoryEntry(entry, category, autoFocus = false) {
  entry.root.dataset.categoryId = category.id;

  entry.headerColor.style.background = category.color;

  // Evita sobrescribir mientras el usuario escribe y sólo actualiza si cambia
  const isTitleFocused = document.activeElement === entry.titleInput;
  if (!isTitleFocused && entry.titleInput.value !== category.name) {
    entry.titleInput.value = category.name;
  }

  entry.titleInput.dataset.categoryId = category.id;

  const incomingNotes = category.notes ?? "";
  const isNotesFocused = document.activeElement === entry.notesInput;
  if (!isNotesFocused && entry.notesInput.value !== incomingNotes) {
    entry.notesInput.value = incomingNotes;
  }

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

  const onHoldTasks = Array.isArray(category.tasks?.[ON_HOLD_KEY])
    ? category.tasks[ON_HOLD_KEY]
    : [];

  if (entry.onHold) {
    entry.onHold.countBadge.textContent = String(onHoldTasks.length);
    if (entry.onHold.toggle) {
      entry.onHold.toggle.dataset.categoryId = category.id;
    }
    renderOnHoldTasks(category.id, onHoldTasks, entry.onHold);
  }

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

function formatOnHoldTimestamp(timestamp) {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, '0');
  const month = ON_HOLD_MONTH_LABELS[date.getMonth()] ?? "";
  const year = date.getFullYear();
  return month ? `${day}/${month}/${year}` : `${day}/${year}`;
}

function renderOnHoldTasks(categoryId, tasks, onHoldEntry) {
  if (!onHoldEntry) return;

  const { list, wrapper } = onHoldEntry;

  const prefix = `${categoryId}:`;
  Array.from(registry.onHoldTaskMap.keys())
    .filter((key) => key.startsWith(prefix))
    .forEach((key) => registry.onHoldTaskMap.delete(key));

  if (list.childElementCount > 0) {
    list.innerHTML = "";
  }

  const isEmpty = tasks.length === 0;
  list.classList.toggle("on-hold-list--empty", isEmpty);
  wrapper.classList.toggle("on-hold-section--empty", isEmpty);
}

function ensureOnHoldTaskEntry(categoryId, task) {
  const key = getTaskKey(categoryId, task.id);
  let entry = registry.onHoldTaskMap.get(key);
  if (entry) return entry;

  const element = document.createElement("div");
  element.className =
    "on-hold-task group flex items-center justify-between gap-3 rounded-lg border border-slate-300/40 bg-white/50 px-3 py-2 text-sm text-slate-600 transition hover:border-slate-400 hover:bg-white dark:bg-slate-700/50 dark:text-slate-300 dark:border-slate-600/40 dark:hover:bg-slate-700 dark:hover:border-slate-500";
  element.dataset.role = "onhold-task";
  element.dataset.taskId = task.id;
  element.dataset.categoryId = categoryId;
  element.dataset.columnKey = ON_HOLD_KEY;
  element.tabIndex = 0;
  element.setAttribute("role", "button");

  const info = document.createElement("div");
  info.className = "flex flex-1 flex-col gap-1";
  element.appendChild(info);

  const dateLabel = document.createElement("span");
  dateLabel.className = "on-hold-task__date text-[11px] font-semibold uppercase tracking-[0.25em] text-slate-400/80 dark:text-slate-500";
  info.appendChild(dateLabel);

  const title = document.createElement("span");
  title.className = "on-hold-task__title truncate text-slate-600 dark:text-slate-300";
  info.appendChild(title);

  const detailsButton = document.createElement("button");
  detailsButton.type = "button";
  detailsButton.className =
    "on-hold-task__notes inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-300/60 bg-slate-200/70 text-slate-500 transition hover:border-slate-400 hover:text-slate-700 dark:bg-slate-600/70 dark:text-slate-400 dark:border-slate-500/60 dark:hover:text-slate-300";
  detailsButton.dataset.role = "task-details";
  detailsButton.dataset.taskId = task.id;
  detailsButton.dataset.categoryId = categoryId;
  detailsButton.setAttribute("aria-label", "Ver notas de la tarea");
  detailsButton.innerHTML =
    '<svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
    '<path d="M5.5 7a1.5 1.5 0 0 1 3 0v.5h-3V7ZM9 7a3 3 0 1 0-6 0v6a3 3 0 1 0 6 0V7Z" />' +
    '<path d="M12 5a1 1 0 0 0-1 1v8a4 4 0 0 0 8 0V6a1 1 0 1 0-2 0v8a2 2 0 1 1-4 0V6a1 1 0 0 0-1-1Z" />' +
    '</svg>';
  detailsButton.addEventListener("click", (event) => {
    event.stopPropagation();
  });
  element.appendChild(detailsButton);

  entry = { element, title, detailsButton, dateLabel };
  registry.onHoldTaskMap.set(key, entry);
  return entry;
}

function updateOnHoldTaskEntry(entry, task, categoryId) {
  entry.element.dataset.taskId = task.id;
  entry.element.dataset.categoryId = categoryId;

  const incomingTitle = (task.title ?? "").trim();
  entry.title.textContent = incomingTitle;
  entry.title.title = incomingTitle || "Tarea sin titulo";
  entry.element.setAttribute("aria-label",
    incomingTitle
      ? `Regresar "${incomingTitle}" a pendientes`
      : "Regresar tarea a pendientes"
  );

  const onHoldEnteredAt = Number(task.onHoldEnteredAt) || null;
  if (onHoldEnteredAt) {
    entry.dateLabel.textContent = formatOnHoldTimestamp(onHoldEnteredAt);
    entry.dateLabel.classList.remove("hidden");
  } else {
    entry.dateLabel.textContent = "";
    entry.dateLabel.classList.add("hidden");
  }

  entry.detailsButton.dataset.taskId = task.id;
  entry.detailsButton.dataset.categoryId = categoryId;

  const hasDetails = Boolean(
    task.details &&
    task.details.trim() !== "" &&
    task.details.trim() !== "<p><br></p>"
  );

  entry.detailsButton.classList.toggle("on-hold-task__notes--active", hasDetails);
}

function ensureTaskEntry(categoryId, columnKey, task) {
  const key = getTaskKey(categoryId, task.id);

  let entry = registry.taskMap.get(key);

  if (entry) return entry;

  const element = createFragmentFromTemplate("task-template");

  const titleInput = element.querySelector(".task__title");

  const meta = element.querySelector(".task__meta");

  const detailsButton = element.querySelector(".task__details");

  const actionsWrapper = element.querySelector(".task__actions");

  const actionsButton = element.querySelector(
    '[data-role="task-actions-menu"]'
  );

  const actionsMenu = element.querySelector(".task__actions-dropdown");

  const testingTag = element.querySelector(".task__testing-tag");

  const testingAction = element.querySelector(
    '[data-role="task-action-set-testing"]'
  );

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

  if (actionsButton) {
    actionsButton.dataset.taskId = task.id;
    actionsButton.dataset.categoryId = categoryId;
    actionsButton.setAttribute("aria-expanded", "false");
  }

  if (testingAction) {
    testingAction.dataset.taskId = task.id;
    testingAction.dataset.categoryId = categoryId;
  }

  entry = {
    element,
    titleInput,
    meta,
    detailsButton,
    actionsWrapper,
    actionsButton,
    actionsMenu,
    testingTag,
    testingAction,
  };

  registry.taskMap.set(key, entry);

  // Permite minimizar/expandir una tarea alternando el contenido del chip
  meta.addEventListener("click", () => {
    const isMinimized = entry.element.dataset.minimized === "true";
    const nextState = !isMinimized;
    entry.element.dataset.minimized = String(nextState);
    refreshTaskMeta(entry);
    // Oculta o muestra el área de título y el botón de notas
    entry.titleInput.classList.toggle("hidden", nextState);
    entry.detailsButton.classList.toggle("hidden", nextState);
  });

  return entry;
}

function updateTaskEntry(entry, task, categoryId, columnKey) {
  entry.element.dataset.columnKey = columnKey;

  entry.element.dataset.columnTheme = columnKey;

  if (entry.actionsButton) {
    entry.actionsButton.dataset.taskId = task.id;
    entry.actionsButton.dataset.categoryId = categoryId;
  }

  if (entry.testingAction) {
    entry.testingAction.dataset.taskId = task.id;
    entry.testingAction.dataset.categoryId = categoryId;
  }

  const shouldShowActions =
    columnKey === "inProgress" || columnKey === "priority";

  if (entry.actionsWrapper) {
    entry.actionsWrapper.classList.toggle("hidden", !shouldShowActions);
    if (!shouldShowActions) {
      entry.actionsButton?.setAttribute("aria-expanded", "false");
      entry.actionsMenu?.classList.add("hidden");
    }
  }

  if (entry.testingTag) {
    const isTesting = task.isTesting === true;
    entry.testingTag.classList.toggle("hidden", !isTesting);
  }
  // No clobber: respeta lo que el usuario está escribiendo
  const isTaskTitleFocused = document.activeElement === entry.titleInput;
  const incomingTitle = task.title ?? "";
  if (!isTaskTitleFocused && entry.titleInput.value !== incomingTitle) {
    entry.titleInput.value = incomingTitle;
  }

  entry.titleInput.setAttribute("aria-label", `Editar tarea: ${task.title}`);

  const createdAt = task.createdAt;
  entry.element.dataset.createdAt = String(createdAt ?? "");

  // Actualiza el chip con fecha o título según estado
  refreshTaskMeta(entry);

  // Oculta el título y el botón si está minimizada
  const minimized = entry.element.dataset.minimized === "true";
  entry.titleInput.classList.toggle("hidden", minimized);
  entry.detailsButton.classList.toggle("hidden", minimized);
  if (!minimized) {
    entry.detailsButton.classList.remove("hidden");
  }

  // Lógica para colorear el botón de notas si la tarea tiene contenido
  const hasDetails =
    task.details &&
    task.details.trim() !== "" &&
    task.details.trim() !== "<p><br></p>";
  const button = entry.detailsButton;

  // Limpia clases de color anteriores para evitar conflictos
  button.className =
    "task__details mx-auto mt-1 inline-flex h-8 w-8 items-center justify-center rounded-full transition";

  if (hasDetails) {
    const colorClasses = getColumnColorClasses(columnKey);
    button.classList.add(...colorClasses.split(" "));
    button.title = "Ver/Editar notas de la tarea";
  } else {
    // Restaura clases por defecto si no hay notas
    button.classList.add("bg-white", "text-slate-600", "hover:text-emerald-500");
    button.title = "Añadir notas a la tarea";
  }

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

  Array.from(registry.onHoldTaskMap.keys())

    .filter((key) => key.startsWith(`${categoryId}:`))

    .forEach((taskKey) => registry.onHoldTaskMap.delete(taskKey));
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
      // En curso -> Naranja (amber)
      return "#f59e0b";

    case "priority":
      // Prioritario -> Rojo
      return "#ef4444";

    case "completed":
      // Terminados -> Azul (sky/blue)
      return "#3b82f6";

    case "pending":
      // Pendientes -> Verde (emerald)
      return "#10b981";

    default:
      return "#64748b";
  }
}

function refreshTaskMeta(entry) {
  const minimized = entry.element.dataset.minimized === "true";
  if (minimized) {
    const title = (entry.titleInput.value ?? "").replace(/\s+/g, " ").trim();
    entry.meta.textContent = title;
    entry.meta.title = `Título: ${title}`;
  } else {
    const createdAt = Number(entry.element.dataset.createdAt) || Date.now();
    entry.meta.textContent = formatDate(createdAt);
    entry.meta.title = `Creada: ${formatDateTime(createdAt)}`;
  }
}

function getColumnColorClasses(columnKey) {
  switch (columnKey) {
    case "inProgress":
      // En curso -> Naranja (un poco más saturado, sin borde)
      return "bg-amber-200 text-amber-800 hover:bg-amber-300";
    case "priority":
      // Prioritario -> Rojo (un poco más saturado, sin borde)
      return "bg-red-200 text-red-800 hover:bg-red-300";
    case "completed":
      // Terminados -> Azul (un poco más saturado, sin borde)
      return "bg-sky-200 text-sky-800 hover:bg-sky-300";
    case "pending":
    default:
      // Pendientes -> Verde (un poco más saturado, sin borde)
      return "bg-emerald-200 text-emerald-800 hover:bg-emerald-300";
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





