import { stateManager } from './state.js';
import { renderLoginView } from '../components/loginView.js';
import { TASK_COLUMNS, ON_HOLD_KEY, ON_HOLD_LABEL } from '../constants/index.js';
import { createFragmentFromTemplate } from '../utils/dom.js';
import { formatRelativeTime, formatDateTime, formatDate, formatOnHoldTimestamp } from '../utils/date.js';
import { escapeHtml } from '../utils/html.js';

const THEME_STORAGE_KEY = 'planner-theme';

const registry = {
  root: null,
  view: null,
  categoriesBoard: null,
  emptyState: null,
  syncIndicator: null,
  profileName: null,
  profilePhoto: null,
  modalRoot: document.getElementById('modal-root'),
  modalsStack: [],
  categoryMap: new Map(),
  taskMap: new Map(),
  onHoldTaskMap: new Map(),
};

export const uiService = {
  init() {
    registry.root = document.getElementById('app');
    restoreTheme();
    renderLoginView(registry.root);
    registry.view = 'login';
    stateManager.subscribe(handleStateChange);
  },

  renderFatalError(error) {
    if (!registry.root) return;
    const message = escapeHtml(error?.message ?? 'No se pudo inicializar la aplicación.');
    registry.root.innerHTML = `
      <div class="mx-auto max-w-xl py-24 text-center text-slate-200">
        <h1 class="text-2xl font-semibold text-red-400">Error crítico</h1>
        <p class="mt-4 text-sm text-slate-400">${message}</p>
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

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop fade-enter';
    backdrop.dataset.role = 'modal-backdrop';

    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.dataset.role = 'modal';

    modal.appendChild(contentNode);
    backdrop.appendChild(modal);
    registry.modalRoot.appendChild(backdrop);
    registry.modalsStack.push(backdrop);

    requestAnimationFrame(() => backdrop.classList.add('fade-enter-active'));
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
    if (isSyncing) {
      registry.syncIndicator.classList.add('hidden', 'md:flex');
    } else {
      registry.syncIndicator.classList.add('hidden');
      registry.syncIndicator.classList.remove('md:flex');
    }
  },

  render(state) {
    renderCategories(state.categories);
    updateTrashBadge(state.trash.length);
  },

  toggleTheme() {
    const isDark = document.documentElement.classList.toggle('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // localStorage puede no estar disponible
    }
  },
};

function restoreTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    }
  } catch {
    // localStorage puede no estar disponible
  }
}

function handleStateChange(change, currentState) {
  ensureBoardView(currentState);

  switch (change.type) {
    case 'user:set':
      if (!change.payload) {
        resetBoard();
        renderLoginView(registry.root);
        registry.view = 'login';
      }
      break;

    case 'state:hydrate':
    case 'category:reorder':
      renderCategories(currentState.categories);
      updateTrashBadge(currentState.trash.length);
      break;

    case 'category:add':
      renderCategories(
        currentState.categories,
        change.payload?.categoryId ?? null
      );
      updateTrashBadge(currentState.trash.length);
      break;

    case 'category:delete':
      removeCategoryEntry(change.payload.categoryId);
      updateEmptyState(currentState.categories.length === 0);
      break;

    case 'category:toggle:collapse': {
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
    }

    case 'category:update:name':
    case 'category:update:notes': {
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
    }

    case 'task:add':
    case 'task:move':
    case 'task:reorder':
    case 'task:update:title':
    case 'task:update:details':
    case 'task:update:testing': {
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
    }

    case 'task:trash:push':
    case 'task:trash:restore':
      renderCategories(currentState.categories);
      updateTrashBadge(currentState.trash.length);
      break;

    case 'task:trash:delete':
    case 'task:trash:purge':
      updateTrashBadge(currentState.trash.length);
      break;

    case 'loading:set':
      toggleLoadingOverlay(change.payload);
      break;

    case 'syncing:set':
      uiService.updateSyncIndicator(Boolean(change.payload));
      break;

    case 'state:reset':
      resetBoard();
      break;

    default:
      break;
  }
}

function ensureBoardView(state) {
  if (!registry.root) return;

  const firstRender = registry.view !== 'board';

  if (state.user && firstRender) {
    const userName = escapeHtml(state.user?.displayName ?? '');
    const photoURL = escapeHtml(state.user?.photoURL ?? '');

    registry.root.innerHTML = `
    <div class="flex min-h-screen flex-col" data-view="board">      
      <header class="app-header px-4 py-3 md:py-6 md:px-6">
        <div class="mx-auto flex w-full items-center justify-between gap-2 md:gap-4 md:flex-wrap">
          <div>
            <h1 class="text-lg md:text-xl font-semibold text-slate-800 dark:text-slate-100">Planner</h1>
            <p class="hidden text-sm text-slate-500 md:block dark:text-slate-400">Organiza, prioriza y mantén el avance de tus tareas.</p>
          </div>
          <div class="flex items-center gap-2 md:gap-3">
             <button
              data-role="toggle-theme"
              class="theme-toggle rounded-full p-2 md:p-2.5"
              title="Cambiar tema"
            >
              <svg class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z" />
              </svg>
            </button>
            <div class="flex items-center gap-2 md:gap-3 rounded-full border border-slate-200 bg-white p-1.5 md:p-2 text-sm shadow-sm md:px-3 md:py-2 dark:border-slate-700 dark:bg-slate-800">
              <img data-role="profile-photo" class="h-8 w-8 md:h-9 md:w-9 rounded-full border-slate-200 object-cover" alt="Avatar" src="${photoURL}" referrerpolicy="no-referrer" />
              <span data-role="profile-name" class="hidden font-medium text-slate-700 md:inline dark:text-slate-200">${userName}</span>
            </div>
            <button data-role="logout" class="rounded-full border border-slate-200 bg-white p-2 md:p-2.5 text-sm font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-500 md:px-4 md:py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-red-900/30 dark:hover:text-red-400" title="Cerrar sesión">
              <svg class="h-5 w-5 md:hidden" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" /></svg>
              <span class="hidden md:inline">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </header>
      <main class="mx-auto flex w-full flex-1 flex-col gap-4 md:gap-6 px-3 py-3 md:px-6 md:py-8">
        <div class="desktop-actions flex flex-wrap items-center gap-3">
          <button data-role="add-category" class="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-600 transition hover:bg-emerald-100 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400 dark:hover:bg-emerald-900/40">Nueva categoría</button>
          <button data-role="export-pdf" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400">Exportar a PDF</button>
          <label class="relative inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-emerald-400 dark:hover:text-emerald-400">Importar desde PDF<input type="file" accept="application/pdf" data-role="import-pdf" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" /></label>
          <button data-role="open-trash" class="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-100 dark:border-red-900/30 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40">Papelera</button>
          <div data-role="sync-indicator" class="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-600 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400"><span class="h-2 w-2 animate-ping rounded-full bg-emerald-400"></span><span class="sync-dots" aria-hidden="true"><span></span><span></span><span></span></span><span class="sr-only">Sincronizando</span></div>
        </div>
        <section id="categories-board" data-role="categories-board" class="grid grid-cols-1 gap-4 pb-4 md:pb-16"></section>
        <div data-role="empty-state" class="hidden rounded-xl border border-dashed border-slate-300 bg-white px-8 py-16 text-center shadow-sm dark:border-slate-700 dark:bg-slate-800/50"><h2 class="text-lg font-semibold text-slate-700 dark:text-slate-200">Crea tu primera categoría</h2><p class="mt-2 text-sm text-slate-500 dark:text-slate-400">Agrupa las tareas por proyectos o áreas para comenzar a trabajar.</p></div>
      </main>
      <button data-role="global-add-task" class="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:scale-105 hover:bg-emerald-600 focus:outline-none focus:ring-4 focus:ring-emerald-500/30" title="Añadir tarea rápida">
        <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
        </svg>
      </button>
      <nav class="bottom-nav md:hidden" data-role="bottom-nav">
        <button data-role="add-category" class="bottom-nav__item" title="Nueva categoría">
          <svg fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M12 10.5v6m3-3H9m4.06-7.19-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" /></svg>
          <span>Nueva</span>
        </button>
        <button data-role="export-pdf" class="bottom-nav__item" title="Exportar PDF">
          <svg fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
          <span>PDF</span>
        </button>
        <button data-role="open-trash" class="bottom-nav__item" title="Papelera">
          <svg fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
          <span>Papelera</span>
          <span data-role="bottom-nav-trash-badge" class="bottom-nav__badge" style="display:none">0</span>
        </button>
      </nav>
    </div>`;

    cacheBoardReferences();
    registry.view = 'board';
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
    registry.categoriesBoard.innerHTML = '';
  }
  uiService.closeAllModals();
}

function updateProfile(user) {
  if (!registry.profileName || !registry.profilePhoto) return;
  registry.profileName.textContent = user?.displayName ?? '';

  const photoUrl = user?.photoURL ?? '';
  if (photoUrl) {
    registry.profilePhoto.src = photoUrl;
    registry.profilePhoto.referrerPolicy = 'no-referrer';
  } else {
    registry.profilePhoto.removeAttribute('src');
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

  const root = createFragmentFromTemplate('category-template');
  root.dataset.categoryId = category.id;

  const headerColor = root.querySelector('.category__color');
  const titleInput = root.querySelector('.category__title');
  const collapseButton = root.querySelector('.category__collapse');
  titleInput.placeholder = 'Nombre de la categoría';
  const deleteButton = root.querySelector('.category__delete');
  const notesInput = root.querySelector('.category__notes');
  const body = root.querySelector('.category__body');
  const tabsContainer = root.querySelector('[data-role="category-tabs"]');
  const board = root.querySelector('.category__board');
  const addTaskButton = root.querySelector('.category__add-task');

  const columns = new Map();
  const tabs = new Map();

  TASK_COLUMNS.forEach((column, index) => {
    // Generate Column
    const columnNode = document.createElement('div');
    // Hide all columns on mobile except the first one (Pendientes)
    const hiddenOnMobile = index === 0 ? '' : 'hidden md:flex';
    const baseFlex = index === 0 ? 'flex' : 'hidden md:flex';
    columnNode.className =
      `board-column ${baseFlex} flex-col w-full gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 md:p-4 md:w-auto dark:border-slate-700 dark:bg-slate-800`;
    columnNode.dataset.columnKey = column.key;
    columnNode.dataset.categoryId = category.id;

    // Generate Tab
    const tabButton = document.createElement('button');
    tabButton.className = 'whitespace-nowrap rounded-full px-3 py-1.5 text-xs md:text-sm font-medium transition-colors border bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300';
    if (index === 0) {
      tabButton.classList.add('active-tab', 'bg-emerald-50', 'text-emerald-700', 'border-emerald-200', 'dark:bg-emerald-900/20', 'dark:text-emerald-400', 'dark:border-emerald-800');
    }
    tabButton.dataset.role = 'column-tab';
    tabButton.dataset.columnKey = column.key;

    const tabLabel = document.createTextNode(column.label);
    const tabCount = document.createElement('span');
    tabCount.className = 'tab-count';
    tabCount.dataset.role = 'tab-count';
    tabCount.dataset.columnKey = column.key;
    tabCount.textContent = '0';
    tabButton.append(tabLabel, tabCount);

    tabsContainer.appendChild(tabButton);
    tabs.set(column.key, tabButton);

    const columnHeader = document.createElement('div');
    columnHeader.className =
      'flex items-center justify-between gap-2 text-sm font-semibold text-slate-600 dark:text-slate-400';

    const headerLabel = document.createElement('span');
    headerLabel.className = 'inline-flex items-center gap-2';

    const headerBadge = document.createElement('span');
    headerBadge.className = 'h-2.5 w-2.5 rounded-full';
    headerBadge.style.backgroundColor = getColumnAccentColor(column.key);

    const headerText = document.createElement('span');
    headerText.textContent = column.label;

    headerLabel.append(headerBadge, headerText);

    const countBadge = document.createElement('span');
    countBadge.className =
      'rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 shadow-sm dark:bg-slate-700 dark:text-slate-300';
    countBadge.textContent = '0';

    columnHeader.append(headerLabel, countBadge);

    const tasksList = document.createElement('div');
    tasksList.className = 'tasks-list flex flex-col gap-3';
    tasksList.dataset.role = 'tasks-list';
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

  // On Hold section
  const onHoldSection = document.createElement('div');
  onHoldSection.className =
    'on-hold-section relative mt-2 flex flex-col gap-3 rounded-xl border border-slate-200/60 bg-slate-50/60 p-3 md:p-4 dark:border-slate-700/60 dark:bg-slate-800/60';
  onHoldSection.dataset.role = 'onhold-container';
  onHoldSection.dataset.categoryId = category.id;

  const onHoldToggle = document.createElement('button');
  onHoldToggle.type = 'button';
  onHoldToggle.className =
    'on-hold-toggle relative z-10 grid w-full place-items-center rounded-xl border border-transparent bg-transparent px-3 py-3 md:px-4 md:py-5 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400 dark:text-slate-400';
  onHoldToggle.dataset.role = 'onhold-open';
  onHoldToggle.dataset.categoryId = category.id;

  const onHoldTitle = document.createElement('span');
  onHoldTitle.className = 'on-hold-toggle__title';
  onHoldTitle.textContent = ON_HOLD_LABEL;

  const onHoldCount = document.createElement('span');
  onHoldCount.className = 'on-hold-toggle__count';
  onHoldCount.textContent = '0';

  onHoldToggle.append(onHoldTitle, onHoldCount);

  const onHoldList = document.createElement('div');
  onHoldList.className =
    'on-hold-list on-hold-list--collapsed flex min-h-[2.5rem] flex-col gap-2 overflow-hidden';
  onHoldList.dataset.role = 'tasks-list';
  onHoldList.dataset.variant = 'onHold';
  onHoldList.dataset.columnKey = ON_HOLD_KEY;
  onHoldList.dataset.categoryId = category.id;

  onHoldSection.append(onHoldToggle, onHoldList);
  body.insertBefore(onHoldSection, notesInput);

  // Notes toggle button for mobile (collapses notes by default)
  const notesToggle = document.createElement('button');
  notesToggle.type = 'button';
  notesToggle.className = 'notes-toggle';
  notesToggle.dataset.role = 'toggle-notes';
  notesToggle.dataset.categoryId = category.id;
  const notesToggleDot = document.createElement('span');
  notesToggleDot.className = 'notes-toggle__dot';
  const notesToggleLabel = document.createElement('span');
  notesToggleLabel.textContent = '📝 Notas';
  notesToggle.append(notesToggleDot, notesToggleLabel);
  body.insertBefore(notesToggle, notesInput);
  // Collapse notes by default on mobile
  notesInput.classList.add('category__notes--collapsed');
  notesToggle.addEventListener('click', () => {
    const isCollapsed = notesInput.classList.toggle('category__notes--collapsed');
    notesToggleLabel.textContent = isCollapsed ? '📝 Notas' : '📝 Ocultar notas';
  });

  titleInput.dataset.role = 'category-title';
  collapseButton.dataset.role = 'category-collapse';
  deleteButton.dataset.role = 'category-delete';
  notesInput.dataset.role = 'category-notes';
  addTaskButton.dataset.role = 'category-add-task';

  // Event listener for mobile tabs
  tabsContainer.addEventListener('click', (event) => {
    const tabButton = event.target.closest("[data-role='column-tab']");
    if (!tabButton) return;

    const { columnKey } = tabButton.dataset;

    // Update active tab styling
    tabsContainer
      .querySelectorAll("[data-role='column-tab']")
      .forEach((btn) => {
        btn.classList.remove('active-tab', 'bg-emerald-50', 'text-emerald-700', 'border-emerald-200', 'dark:bg-emerald-900/20', 'dark:text-emerald-400', 'dark:border-emerald-800');
        btn.classList.add('bg-white', 'text-slate-600', 'border-slate-200');
      });

    tabButton.classList.remove('bg-white', 'text-slate-600', 'border-slate-200');
    tabButton.classList.add('active-tab', 'bg-emerald-50', 'text-emerald-700', 'border-emerald-200', 'dark:bg-emerald-900/20', 'dark:text-emerald-400', 'dark:border-emerald-800');

    // Toggle column visibility
    board
      .querySelectorAll('.board-column')
      .forEach((col) => {
        if (col.dataset.columnKey === columnKey) {
          col.classList.remove('hidden');
          col.classList.add('flex');
        } else {
          col.classList.remove('flex');
          col.classList.add('hidden');
        }
        col.classList.add('md:flex'); // Ensure all stay flex on desktop
      });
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

  // Evita sobrescribir mientras el usuario escribe
  const isTitleFocused = document.activeElement === entry.titleInput;
  if (!isTitleFocused && entry.titleInput.value !== category.name) {
    entry.titleInput.value = category.name;
  }

  entry.titleInput.dataset.categoryId = category.id;

  const incomingNotes = category.notes ?? '';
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

  entry.body.classList.toggle('hidden', category.isCollapsed);
  entry.root.dataset.collapsed = category.isCollapsed ? 'true' : 'false';
  entry.collapseButton.setAttribute(
    'aria-expanded',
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

    // Update mobile tab count badge
    const tabCountBadge = entry.root.querySelector(
      `[data-role="tab-count"][data-column-key="${column.key}"]`
    );
    if (tabCountBadge) {
      tabCountBadge.textContent = String(tasks.length);
    }
  });

  // Update notes toggle dot indicator
  const notesToggleDot = entry.root.querySelector('.notes-toggle__dot');
  if (notesToggleDot) {
    const hasNotes = (category.notes ?? '').trim().length > 0;
    notesToggleDot.classList.toggle('notes-toggle__dot--visible', hasNotes);
  }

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
    listElement.classList.add('tasks-list--empty');
  } else {
    listElement.classList.remove('tasks-list--empty');
  }
}

function renderOnHoldTasks(categoryId, tasks, onHoldEntry) {
  if (!onHoldEntry) return;

  const { list, wrapper } = onHoldEntry;

  const prefix = `${categoryId}:`;
  Array.from(registry.onHoldTaskMap.keys())
    .filter((key) => key.startsWith(prefix))
    .forEach((key) => registry.onHoldTaskMap.delete(key));

  if (list.childElementCount > 0) {
    list.innerHTML = '';
  }

  const isEmpty = tasks.length === 0;
  list.classList.toggle('on-hold-list--empty', isEmpty);
  wrapper.classList.toggle('on-hold-section--empty', isEmpty);
}

function ensureTaskEntry(categoryId, columnKey, task) {
  const key = getTaskKey(categoryId, task.id);
  let entry = registry.taskMap.get(key);
  if (entry) return entry;

  const element = createFragmentFromTemplate('task-template');

  const titleInput = element.querySelector('.task__title');
  const meta = element.querySelector('.task__meta');
  const detailsButton = element.querySelector('.task__details');
  const actionsWrapper = element.querySelector('.task__actions');
  const actionsButton = element.querySelector('[data-role="task-actions-menu"]');
  const actionsMenu = element.querySelector('.task__actions-dropdown');
  const testingTag = element.querySelector('.task__testing-tag');
  const testingAction = element.querySelector('[data-role="task-action-set-testing"]');

  element.dataset.taskId = task.id;
  element.dataset.categoryId = categoryId;
  element.dataset.columnKey = columnKey;
  element.dataset.columnTheme = columnKey;

  titleInput.dataset.role = 'task-title';
  titleInput.dataset.taskId = task.id;
  titleInput.dataset.categoryId = categoryId;

  detailsButton.dataset.role = 'task-details';
  detailsButton.dataset.taskId = task.id;
  detailsButton.dataset.categoryId = categoryId;

  if (actionsButton) {
    actionsButton.dataset.taskId = task.id;
    actionsButton.dataset.categoryId = categoryId;
    actionsButton.setAttribute('aria-expanded', 'false');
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

  // Minimizar/expandir tarea alternando el chip
  meta.addEventListener('click', () => {
    const isMinimized = entry.element.dataset.minimized === 'true';
    const nextState = !isMinimized;
    entry.element.dataset.minimized = String(nextState);
    refreshTaskMeta(entry);
    entry.titleInput.classList.toggle('hidden', nextState);
    entry.detailsButton.classList.toggle('hidden', nextState);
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

  const shouldShowOnDesktop =
    columnKey === 'inProgress' || columnKey === 'priority';

  if (entry.actionsWrapper) {
    entry.actionsWrapper.classList.toggle('md:hidden', !shouldShowOnDesktop);
    entry.actionsWrapper.classList.remove('hidden'); // Guarantee visibility on mobile

    if (!shouldShowOnDesktop) {
      entry.actionsButton?.setAttribute('aria-expanded', 'false');
      entry.actionsMenu?.classList.add('hidden');
    }
  }

  if (entry.testingTag) {
    const isTesting = task.isTesting === true;
    entry.testingTag.classList.toggle('hidden', !isTesting);
  }

  // No clobber: respeta lo que el usuario está escribiendo
  const isTaskTitleFocused = document.activeElement === entry.titleInput;
  const incomingTitle = task.title ?? '';
  if (!isTaskTitleFocused && entry.titleInput.value !== incomingTitle) {
    entry.titleInput.value = incomingTitle;
  }

  entry.titleInput.setAttribute('aria-label', `Editar tarea: ${task.title}`);

  const createdAt = task.createdAt;
  entry.element.dataset.createdAt = String(createdAt ?? '');

  refreshTaskMeta(entry);

  // Oculta el título y el botón si está minimizada
  const minimized = entry.element.dataset.minimized === 'true';
  entry.titleInput.classList.toggle('hidden', minimized);
  entry.detailsButton.classList.toggle('hidden', minimized);
  if (!minimized) {
    entry.detailsButton.classList.remove('hidden');
  }

  // Colorear el botón de notas si la tarea tiene contenido
  const hasDetails =
    task.details &&
    task.details.trim() !== '' &&
    task.details.trim() !== '<p><br></p>';
  const button = entry.detailsButton;

  button.className =
    'task__details mx-auto mt-1 inline-flex h-8 w-8 items-center justify-center rounded-full transition';

  if (hasDetails) {
    const colorClasses = getColumnColorClasses(columnKey);
    button.classList.add(...colorClasses.split(' '));
    button.title = 'Ver/Editar notas de la tarea';
  } else {
    button.classList.add('bg-white', 'text-slate-600', 'hover:text-emerald-500');
    button.title = 'Añadir notas a la tarea';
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
  registry.emptyState?.classList.toggle('hidden', !isEmpty);
  registry.categoriesBoard?.classList.toggle('hidden', isEmpty);
}

function updateTrashBadge(count) {
  // Desktop trash button badge
  const trashButton = registry.root?.querySelector('.desktop-actions [data-role="open-trash"]');
  if (trashButton) {
    let badge = trashButton.querySelector('[data-role="trash-count"]');
    if (!badge) {
      badge = document.createElement('span');
      badge.dataset.role = 'trash-count';
      badge.className =
        'inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-red-500/20 px-2 text-xs font-semibold text-red-300';
      trashButton.appendChild(badge);
    }
    badge.textContent = String(count);
    badge.classList.toggle('hidden', count === 0);
  }

  // Bottom nav trash badge
  const bottomBadge = registry.root?.querySelector('[data-role="bottom-nav-trash-badge"]');
  if (bottomBadge) {
    bottomBadge.textContent = String(count);
    bottomBadge.style.display = count > 0 ? '' : 'none';
  }
}

function toggleLoadingOverlay(isLoading) {
  if (!registry.root) return;
  let overlay = document.querySelector('[data-role="loading-overlay"]');

  if (isLoading) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.dataset.role = 'loading-overlay';
      overlay.className =
        'fixed inset-0 z-40 grid place-items-center bg-slate-950/70 backdrop-blur-sm';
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
    case 'inProgress':
      return '#f59e0b';
    case 'priority':
      return '#ef4444';
    case 'completed':
      return '#3b82f6';
    case 'pending':
      return '#10b981';
    default:
      return '#64748b';
  }
}

function refreshTaskMeta(entry) {
  const minimized = entry.element.dataset.minimized === 'true';
  if (minimized) {
    const title = (entry.titleInput.value ?? '').replace(/\s+/g, ' ').trim();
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
    case 'inProgress':
      return 'bg-amber-200 text-amber-800 hover:bg-amber-300';
    case 'priority':
      return 'bg-red-200 text-red-800 hover:bg-red-300';
    case 'completed':
      return 'bg-sky-200 text-sky-800 hover:bg-sky-300';
    case 'pending':
    default:
      return 'bg-emerald-200 text-emerald-800 hover:bg-emerald-300';
  }
}

function getTaskKey(categoryId, taskId) {
  return `${categoryId}:${taskId}`;
}

export function autoResizeTextarea(textarea) {
  if (!textarea || !document.body.contains(textarea)) return;
  textarea.style.height = 'auto';
  const computedStyle = getComputedStyle(textarea);
  const borderTop = parseFloat(computedStyle.borderTopWidth);
  const borderBottom = parseFloat(computedStyle.borderBottomWidth);
  const verticalBorders = borderTop + borderBottom;
  const nextHeight = Math.max(textarea.scrollHeight + verticalBorders, 32);
  textarea.style.height = `${nextHeight}px`;
}
