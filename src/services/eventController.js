import Sortable from 'sortablejs';

import { dataService } from './dataService.js';
import { stateManager } from './state.js';
import { uiService, autoResizeTextarea } from './uiService.js';
import { syncService } from './syncService.js';
import { notificationService } from './notificationService.js';
import { TASK_COLUMNS, ON_HOLD_KEY } from '../constants/index.js';
import { exportPlannerState, importPlannerState } from './pdfService.js';
import { formatOnHoldTimestamp } from '../utils/date.js';
import { escapeHtml } from '../utils/html.js';

const notesDebounce = new Map();
const NOTES_DEBOUNCE_MS = 600;

const sortableState = {
  categories: null,
  taskLists: new Map(),
  pendingSetup: false,
};

// Helper para detectar la vista móvil. Usamos 768px como punto de quiebre.
const isMobileView = () => window.innerWidth < 768;

export const eventController = {
  init() {
    document.addEventListener('click', handleClick);
    document.addEventListener('input', handleInput);
    document.addEventListener('change', handleChange);
    document.addEventListener('blur', handleBlur, true);
    document.addEventListener('keydown', handleKeydown);
    // Escucha cambios en el tamaño de la ventana para activar/desactivar SortableJS
    window.addEventListener('resize', () => queueSortableSetup());

    // Swipe gestures for mobile column navigation
    initSwipeGestures();

    stateManager.subscribe(queueSortableSetup);
    syncService.init().catch((error) => {
      console.error('No se pudo iniciar la sincronización', error);
      notificationService.show(
        'No se pudo iniciar la sincronización en la nube.',
        { type: 'error' }
      );
    });
  },
};

function handleClick(event) {
  const actionNode = event.target.closest('[data-role]');
  if (!actionNode) {
    closeAllTaskActionMenus();
    return;
  }
  const { role } = actionNode.dataset;

  try {
    switch (role) {
      case 'login':
        syncService.login().catch((error) => {
          console.error('Error al iniciar sesión', error);
          notificationService.show(
            'No se pudo iniciar sesión. Inténtalo de nuevo.',
            { type: 'error' }
          );
        });
        break;
      case 'logout':
        syncService.logout().catch((error) => {
          console.error('Error al cerrar sesión', error);
          notificationService.show('No se pudo cerrar sesión.', {
            type: 'error',
          });
        });
        break;
      case 'toggle-theme':
        uiService.toggleTheme();
        break;
      case 'add-category':
        createCategory();
        break;
      case 'category-collapse':
        toggleCategoryCollapse(actionNode.dataset.categoryId);
        break;
      case 'category-delete':
        promptDeleteCategory(actionNode.dataset.categoryId);
        break;
      case 'category-add-task':
        addTask(actionNode.dataset.categoryId);
        break;
      case 'global-add-task':
        addGlobalTask();
        break;
      case 'task-actions-menu':
        toggleTaskActionsMenu(actionNode);
        break;
      case 'task-action-set-testing': {
        const { categoryId, taskId } = actionNode.dataset;
        if (!categoryId || !taskId) {
          closeAllTaskActionMenus();
          break;
        }

        const state = stateManager.getState();
        const category = state.categories?.find(
          (item) => item.id === categoryId
        );

        let targetTask = null;
        if (category?.tasks && typeof category.tasks === 'object') {
          for (const bucketKey of Object.keys(category.tasks)) {
            const bucket = category.tasks[bucketKey];
            if (!Array.isArray(bucket)) continue;
            const found = bucket.find((task) => task.id === taskId);
            if (found) {
              targetTask = found;
              break;
            }
          }
        }

        if (!targetTask) {
          closeAllTaskActionMenus();
          break;
        }

        if (targetTask.isTesting) {
          notificationService.show('La tarea ya está marcada como testing.', {
            type: 'info',
          });
          closeAllTaskActionMenus();
          break;
        }

        dataService.setTaskTestingState(categoryId, taskId, true);
        notificationService.show('Tarea marcada como testing.', {
          type: 'success',
        });
        closeAllTaskActionMenus();
        break;
      }
      case 'task-action-move': {
        const { categoryId, taskId } = actionNode.closest('.task').dataset;
        const targetColumn = actionNode.dataset.target;
        if (categoryId && taskId && targetColumn) {
          const state = stateManager.getState();
          const category = state.categories.find(c => c.id === categoryId);
          const isAlreadyCompleted = category?.tasks?.completed?.some(t => t.id === taskId);

          dataService.moveTask(categoryId, taskId, targetColumn, 0);
          notificationService.show('Tarea movida.', { type: 'success' });

          if (targetColumn === 'completed' && !isAlreadyCompleted) {
            triggerSensoryFeedback();
          }
        }
        closeAllTaskActionMenus();
        break;
      }
      case 'task-details':
        openTaskDetails(
          actionNode.dataset.categoryId,
          actionNode.dataset.taskId
        );
        break;
      case 'export-pdf':
        exportToPdf();
        break;
      case 'open-trash':
        openTrashModal();
        break;
      case 'onhold-open': {
        const { categoryId } = actionNode.dataset;
        if (!categoryId) break;
        openOnHoldModal(categoryId);
        break;
      }
      case 'onhold-task': {
        const { categoryId, taskId } = actionNode.dataset;
        if (!categoryId || !taskId) break;

        const modalList = actionNode.closest('[data-role="onhold-modal-list"]');
        if (modalList) {
          actionNode.remove();
          ensureOnHoldModalEmptyState(modalList);
        }

        dataService.moveTask(categoryId, taskId, 'pending', 0);
        notificationService.show('Tarea regresada a pendientes.', {
          type: 'success',
        });
        break;
      }
      default:
        break;
    }

    if (role !== 'task-actions-menu') {
      const insideActions = actionNode.closest('.task__actions');
      if (!insideActions) {
        closeAllTaskActionMenus();
      }
    }
  } catch (error) {
    console.error('Error gestionando acción', role, error);
    notificationService.show('Ocurrió un error al procesar la acción.', {
      type: 'error',
    });
  }
}

// Cierra los menús de acciones de tareas si se hace clic fuera de ellos.
function closeAllTaskActionMenus(exceptNode) {
  document
    .querySelectorAll('[data-role="task-actions-menu"][aria-expanded="true"]')
    .forEach((button) => {
      if (button !== exceptNode) toggleTaskActionsMenu(button, false);
    });
}

function handleInput(event) {
  const role = event.target.dataset.role;
  if (!role) return;

  if (role === 'category-notes') {
    const categoryId = event.target.dataset.categoryId;
    scheduleNotesUpdate(categoryId, event.target.value);
  }

  if (role === 'task-title') {
    autoResizeTextarea(event.target);
  }
}

function handleChange(event) {
  const role = event.target.dataset?.role;
  if (!role) return;
  if (role === 'import-pdf') {
    const file = event.target.files?.[0];
    if (file) {
      importFromPdf(file);
      event.target.value = '';
    }
  }
}

function handleBlur(event) {
  const { role } = event.target.dataset ?? {};
  if (!role) return;
  const categoryId = event.target.dataset.categoryId;

  switch (role) {
    case 'category-title':
      dataService.updateCategoryName(categoryId, event.target.value);
      break;
    case 'category-notes':
      applyNotesUpdate(categoryId, event.target.value);
      break;
    case 'task-title':
      dataService.updateTaskTitle(
        categoryId,
        event.target.dataset.taskId,
        event.target.value
      );
      break;
    default:
      break;
  }
}

function handleKeydown(event) {
  const role = event.target.dataset.role;
  if (!role) return;

  if (role === 'category-title' && event.key === 'Enter') {
    event.preventDefault();
    event.target.blur();
    notificationService.show('Categoría actualizada.', { type: 'success' });
  }

  if (role === 'onhold-task' && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    const { categoryId, taskId } = event.target.dataset;
    if (!categoryId || !taskId) return;
    dataService.moveTask(categoryId, taskId, 'pending', 0);
    notificationService.show('Tarea regresada a pendientes.', {
      type: 'success',
    });
  }

  if (role === 'task-title' && event.key === 'Enter') {
    event.preventDefault();
    event.target.blur();
    notificationService.show('Tarea actualizada.', { type: 'success' });
  }
}

// ─── Swipe Gestures ────────────────────────────────────────────────────

function initSwipeGestures() {
  const SWIPE_THRESHOLD = 50;
  let touchStartX = 0;
  let touchStartY = 0;

  document.addEventListener('touchstart', (e) => {
    if (!isMobileView()) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!isMobileView()) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    const deltaY = e.changedTouches[0].clientY - touchStartY;

    // Only consider horizontal swipes (not vertical scrolling)
    if (Math.abs(deltaX) < SWIPE_THRESHOLD || Math.abs(deltaY) > Math.abs(deltaX)) return;

    // Find the closest category to the touch
    const category = e.target.closest('.category');
    if (!category) return;

    const tabsContainer = category.querySelector('[data-role="category-tabs"]');
    if (!tabsContainer) return;

    const tabs = Array.from(tabsContainer.querySelectorAll('[data-role="column-tab"]'));
    const activeIndex = tabs.findIndex(t => t.classList.contains('active-tab'));
    if (activeIndex === -1) return;

    const direction = deltaX < 0 ? 1 : -1; // swipe left = go right (+1)
    const nextIndex = activeIndex + direction;

    if (nextIndex < 0 || nextIndex >= tabs.length) return;

    // Trigger the tab click
    tabs[nextIndex].click();

    // Add directional animation to the newly visible column
    const board = category.querySelector('.category__board');
    if (board) {
      const visibleColumn = board.querySelector('.board-column:not(.hidden)');
      if (visibleColumn) {
        const animClass = direction > 0 ? 'swipe-enter-left' : 'swipe-enter-right';
        visibleColumn.classList.add(animClass);
        visibleColumn.addEventListener('animationend', () => {
          visibleColumn.classList.remove(animClass);
        }, { once: true });
      }
    }
  }, { passive: true });
}

function createCategory() {
  const category = dataService.addCategory();
  notificationService.show('Categoría creada.', { type: 'success' });
  requestAnimationFrame(() => {
    const entry = uiService.getCategoryElement(category.id);
    const input = entry?.querySelector('[data-role="category-title"]');
    input?.focus();
    input?.select?.();
  });
}

function toggleCategoryCollapse(categoryId) {
  if (!categoryId) return;
  dataService.toggleCategoryCollapse(categoryId);
}

function promptDeleteCategory(categoryId) {
  if (!categoryId) return;
  const entry = uiService.getCategoryElement(categoryId);
  const categoryName =
    entry?.querySelector('[data-role="category-title"]').value ??
    'esta categoría';

  uiService.openModal(
    buildConfirmModal({
      title: 'Eliminar categoría',
      description: `¿Seguro que deseas eliminar "${escapeHtml(categoryName)}"? Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      confirmVariant: 'danger',
      onConfirm: () => {
        dataService.deleteCategory(categoryId);
        notificationService.show('Categoría eliminada.', { type: 'success' });
        uiService.closeTopModal();
      },
    })
  );
}

function addTask(categoryId) {
  if (!categoryId) return;
  const task = dataService.addTask(categoryId);
  notificationService.show('Tarea añadida.', { type: 'success' });
  requestAnimationFrame(() => {
    const list = uiService.getTasksListElement(categoryId, 'pending');
    const node = list?.querySelector(`[data-task-id="${task.id}"] textarea`);
    node?.focus();
    node?.select?.();
  });
}

function addGlobalTask() {
  const state = stateManager.getState();
  if (!state.categories || state.categories.length === 0) {
    notificationService.show('Crea un proyecto o categoría primero.', { type: 'info' });
    return;
  }

  // Utilizar la primera categoría disponible
  const categoryId = state.categories[0].id;
  const task = dataService.addTask(categoryId);
  notificationService.show('Tarea rápida añadida a ' + state.categories[0].name, { type: 'success' });

  requestAnimationFrame(() => {
    const list = uiService.getTasksListElement(categoryId, 'pending');
    if (list) {
      const node = list.querySelector(`[data-task-id="${task.id}"] textarea`);
      node?.focus();
      node?.select?.();
    }
  });
}

function openTaskDetails(categoryId, taskId) {
  const state = stateManager.getState();
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return;
  let locatedTask = null;
  let locatedColumn = 'pending';
  for (const column of TASK_COLUMNS) {
    const match = category.tasks[column.key]?.find(
      (item) => item.id === taskId
    );
    if (match) {
      locatedTask = match;
      locatedColumn = column.key;
      break;
    }
  }

  if (!locatedTask) {
    const onHoldMatch = category.tasks?.[ON_HOLD_KEY]?.find(
      (item) => item.id === taskId
    );
    if (onHoldMatch) {
      locatedTask = onHoldMatch;
      locatedColumn = ON_HOLD_KEY;
    }
  }

  if (!locatedTask) return;

  buildTaskModal({
    category,
    task: locatedTask,
    columnKey: locatedColumn,
    onSave: (details) => {
      dataService.updateTaskDetails(categoryId, taskId, details);
      notificationService.show('Notas de la tarea actualizadas.', {
        type: 'success',
      });
    },
    onSendToTrash: () => {
      try {
        dataService.sendTaskToTrash(categoryId, taskId);
        notificationService.show('Tarea movida a la papelera.', {
          type: 'success',
        });
        uiService.closeTopModal();
      } catch (error) {
        notificationService.show(error.message, { type: 'error' });
      }
    },
  });
}

function toggleTaskActionsMenu(button, forceState) {
  const isExpanded = button.getAttribute('aria-expanded') === 'true';
  const shouldOpen = forceState === undefined ? !isExpanded : forceState;

  if (shouldOpen) {
    // Cierra otros menús antes de abrir uno nuevo.
    closeAllTaskActionMenus(button);
  }

  button.setAttribute('aria-expanded', shouldOpen);
  const menu = button.nextElementSibling;
  if (menu) {
    menu.classList.toggle('hidden', !shouldOpen);
  }
}

async function exportToPdf() {
  try {
    const state = dataService.getSerializableState();
    const user = stateManager.getState().user;
    await exportPlannerState({ state, user });
    notificationService.show('PDF generado correctamente.', {
      type: 'success',
    });
  } catch (error) {
    console.error('Error exportando PDF', error);
    notificationService.show('No se pudo generar el PDF.', { type: 'error' });
  }
}

async function importFromPdf(file) {
  try {
    const payload = await importPlannerState(file);
    const categoriesCount = payload.state?.categories?.length ?? 0;
    const exportedAt = payload.exportedAt
      ? new Date(payload.exportedAt).toLocaleString('es-MX')
      : 'fecha desconocida';
    uiService.openModal(
      buildConfirmModal({
        title: 'Restaurar respaldo',
        description: `Se reemplazará el estado actual por un respaldo con ${categoriesCount} categorías (generado el ${escapeHtml(exportedAt)}).`,
        confirmLabel: 'Restaurar',
        onConfirm: () => {
          dataService.hydrate(payload.state);
          notificationService.show('Respaldo importado correctamente.', {
            type: 'success',
          });
          uiService.closeTopModal();
        },
      })
    );
  } catch (error) {
    console.error('Error importando PDF', error);
    notificationService.show(error.message ?? 'No se pudo importar el PDF.', {
      type: 'error',
    });
  }
}

function openTrashModal() {
  const state = stateManager.getState();
  uiService.openModal(
    buildTrashModal({
      trash: state.trash,
      onRestore: (trashId) => {
        try {
          dataService.restoreTaskFromTrash(trashId);
          notificationService.show('Tarea restaurada.', { type: 'success' });
        } catch (error) {
          notificationService.show(error.message, { type: 'error' });
        }
      },
      onDelete: (trashId) => {
        dataService.deleteTrashItem(trashId);
        notificationService.show('Tarea eliminada de la papelera.', {
          type: 'success',
        });
      },
      onEmpty: () => {
        dataService.purgeTrash();
        notificationService.show('Papelera vaciada.', { type: 'success' });
      },
    })
  );
}

function scheduleNotesUpdate(categoryId, value) {
  if (!categoryId) return;
  window.clearTimeout(notesDebounce.get(categoryId));
  const timer = setTimeout(() => {
    applyNotesUpdate(categoryId, value);
    notesDebounce.delete(categoryId);
  }, NOTES_DEBOUNCE_MS);
  notesDebounce.set(categoryId, timer);
}

function applyNotesUpdate(categoryId, value) {
  if (!categoryId) return;
  if (notesDebounce.has(categoryId)) {
    clearTimeout(notesDebounce.get(categoryId));
    notesDebounce.delete(categoryId);
  }
  dataService.updateCategoryNotes(categoryId, value);
}

function queueSortableSetup() {
  if (sortableState.pendingSetup) return;
  sortableState.pendingSetup = true;
  requestAnimationFrame(() => {
    // Destruye todas las instancias de Sortable si estamos en vista móvil
    if (isMobileView()) {
      destroyAllSortables();
      sortableState.pendingSetup = false;
      // Forzamos un re-render de la UI para que muestre los botones de acciones en móvil.
      uiService.render(stateManager.getState());
      return;
    }
    sortableState.pendingSetup = false;
    initCategorySortable();
    initTaskSortables();
  });
}

function initCategorySortable() {
  const board = document.querySelector('[data-role="categories-board"]');
  if (!board) return;

  // Si ya existe o estamos en móvil, no hacemos nada.
  if (sortableState.categories) return;

  sortableState.categories = Sortable.create(board, {
    animation: 250,
    handle: '.category__header',
    draggable: '.category',
    onEnd: () => {
      const ids = Array.from(board.children).map(
        (node) => node.dataset.categoryId
      );
      dataService.reorderCategories(ids);
    },
  });
}

function initTaskSortables() {
  document.querySelectorAll('[data-role="tasks-list"]').forEach((list) => {
    const key = list.dataset.categoryId + ':' + list.dataset.columnKey;
    if (sortableState.taskLists.has(key)) return;

    const categoryId = list.dataset.categoryId;
    const columnKey = list.dataset.columnKey;

    const sortable = Sortable.create(list, {
      group: `category-${categoryId}`,
      animation: 200,
      draggable: '.task',
      onEnd: (event) => handleTaskSort(event, categoryId, columnKey),
    });

    sortableState.taskLists.set(key, sortable);
  });
}

function destroyAllSortables() {
  if (sortableState.categories) {
    sortableState.categories.destroy();
    sortableState.categories = null;
  }
  for (const [, sortable] of sortableState.taskLists.entries()) {
    if (sortable) {
      sortable.destroy();
    }
  }
  // Limpia el mapa por completo
  sortableState.taskLists.clear();
}

function handleTaskSort(event, categoryId, columnKey) {
  const taskId = event.item.dataset.taskId;
  const originColumn = event.from.dataset.columnKey;
  const targetColumn = event.to.dataset.columnKey ?? columnKey;
  const targetIndex = event.newIndex;

  if (!taskId) return;

  const isTargetOnHold = targetColumn === ON_HOLD_KEY;

  if (originColumn === targetColumn && !isTargetOnHold) {
    const ids = Array.from(event.to.children).map(
      (node) => node.dataset.taskId
    );
    dataService.reorderTasks(categoryId, targetColumn, ids);
  } else {
    dataService.moveTask(categoryId, taskId, targetColumn, targetIndex);
    if (targetColumn === 'completed' && originColumn !== 'completed') {
      triggerSensoryFeedback();
    }
  }
}

function triggerSensoryFeedback() {
  if (navigator.vibrate) {
    // Patrón corto de vibración
    navigator.vibrate(50);
  }

  if (typeof confetti === 'function') {
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#10b981', '#34d399', '#fcc419', '#3b82f6'],
      disableForReducedMotion: true,
      zIndex: 100
    });
  }
}

// ─── Modal Builders ────────────────────────────────────────────────────

function buildConfirmModal({
  title,
  description,
  confirmLabel,
  onConfirm,
  confirmVariant = 'primary',
}) {
  const wrapper = document.createElement('div');
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);

  wrapper.innerHTML = `
    <div class="modal__header">
      <h2 class="text-lg font-semibold text-slate-800 dark:text-slate-100">${safeTitle}</h2>
    </div>
    <div class="modal__body text-sm text-slate-600 dark:text-slate-400">
      <p>${safeDescription}</p>
    </div>
    <div class="modal__footer flex justify-end gap-2">
      <button data-role="modal-cancel" class="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-400 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500">Cancelar</button>
      <button data-role="modal-confirm" class="rounded-lg px-4 py-2 text-sm font-semibold text-white transition ${confirmVariant === 'danger'
      ? 'bg-red-500 hover:bg-red-600'
      : 'bg-emerald-500 hover:bg-emerald-600'
    }">${escapeHtml(confirmLabel)}</button>
    </div>
  `;

  wrapper
    .querySelector('[data-role="modal-cancel"]')
    .addEventListener('click', () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="modal-confirm"]')
    .addEventListener('click', () => {
      onConfirm?.();
    });

  return wrapper;
}

function buildTaskModal({ category, task, columnKey, onSave, onSendToTrash }) {
  const wrapper = document.createElement('div');
  const isCompleted = columnKey === 'completed';
  const safeCategoryName = escapeHtml(category.name);
  const safeTaskTitle = escapeHtml(task.title);

  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between gap-3">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">${safeCategoryName}</p>
        <h2 class="mt-1 text-lg font-semibold text-slate-800 dark:text-slate-100">"${safeTaskTitle}"</h2>
      </div>
      <button data-role="modal-close" class="rounded-full border border-slate-300 p-2 text-slate-500 transition hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-100">&times;</button>
    </div>
    <div class="modal__body space-y-4">
      <div>
        <label class="block text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">Notas de la tarea</label>
        <div data-role="quill-editor-container" class="mt-2">
          <div id="quill-editor"></div>
        </div>
      </div>
    </div>
    <div class="modal__footer flex flex-wrap items-center justify-between gap-3 pt-2">
      <button data-role="task-send-trash" class="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-500/20 dark:text-red-300">
        Enviar a la papelera
      </button>
      <div class="flex items-center gap-2">
        <button data-role="modal-cancel" class="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-400 dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-500 dark:hover:text-slate-200">Cerrar</button>
        <button data-role="task-save" class="rounded-full bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-600">Guardar</button>
      </div>
    </div>
  `;

  const sendTrashButton = wrapper.querySelector(
    '[data-role="task-send-trash"]'
  );
  if (!isCompleted) {
    sendTrashButton.disabled = true;
    sendTrashButton.title =
      'Solo se pueden enviar a la papelera las tareas terminadas.';
  }

  // Se abre el modal ANTES de inicializar Quill
  uiService.openModal(wrapper);

  // Ahora que el modal está en el DOM, podemos inicializar Quill
  const quill = new Quill('#quill-editor', {
    modules: {
      toolbar: [
        [{ header: [1, 2, false] }],
        ['bold', 'italic', 'underline'],
        [{ list: 'ordered' }, { list: 'bullet' }],
        [{ color: [] }, { background: [] }],
        ['clean'],
      ],
    },
    placeholder: 'Describe el avance, pasos o información adicional...',
    theme: 'snow',
  });

  // Carga el contenido existente en el editor
  quill.root.innerHTML = task.details ?? '';

  wrapper
    .querySelector('[data-role="modal-close"]')
    .addEventListener('click', () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="modal-cancel"]')
    .addEventListener('click', () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="task-save"]')
    .addEventListener('click', () => {
      // Guarda el contenido como HTML
      onSave?.(quill.root.innerHTML);
      uiService.closeTopModal();
    });
  sendTrashButton.addEventListener('click', () => onSendToTrash?.());
}

function openOnHoldModal(categoryId) {
  const state = stateManager.getState();
  const category = state.categories?.find((item) => item.id === categoryId);
  if (!category) return;

  const tasks = Array.isArray(category.tasks?.[ON_HOLD_KEY])
    ? category.tasks[ON_HOLD_KEY]
    : [];

  const modal = buildOnHoldModal({ category, tasks });
  uiService.openModal(modal);
}

function buildOnHoldModal({ category, tasks }) {
  const wrapper = document.createElement('div');
  const safeName = escapeHtml(category.name);

  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between gap-3">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">${safeName}</p>
        <h2 class="mt-1 text-lg font-semibold text-slate-800 dark:text-slate-100">Tareas en espera (${tasks.length})</h2>
      </div>
      <button data-role="modal-close" class="rounded-full border border-slate-300 p-2 text-slate-500 transition hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-100">&times;</button>
    </div>
    <div class="modal__body">
      <div data-role="onhold-modal-list" class="flex flex-col gap-3"></div>
    </div>
    <div class="modal__footer flex justify-end">
      <button data-role="modal-cancel" class="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-400 dark:border-slate-700 dark:text-slate-400 dark:hover:border-slate-500 dark:hover:text-slate-200">Cerrar</button>
    </div>
  `;

  const closeButton = wrapper.querySelector('[data-role="modal-close"]');
  closeButton?.addEventListener('click', () => uiService.closeTopModal());

  const cancelButton = wrapper.querySelector('[data-role="modal-cancel"]');
  cancelButton?.addEventListener('click', () => uiService.closeTopModal());

  const list = wrapper.querySelector('[data-role="onhold-modal-list"]');

  tasks.forEach((task) => {
    list.appendChild(createOnHoldModalTask(category.id, task));
  });

  ensureOnHoldModalEmptyState(list);

  return wrapper;
}

function createOnHoldModalTask(categoryId, task) {
  const element = document.createElement('div');
  element.className =
    'on-hold-task group flex items-center justify-between gap-3 rounded-lg border border-slate-300/40 bg-white/50 px-3 py-2 text-sm text-slate-600 transition hover:border-slate-400 hover:bg-white dark:border-slate-700/40 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800';
  element.dataset.role = 'onhold-task';
  element.dataset.taskId = task.id;
  element.dataset.categoryId = categoryId;
  element.dataset.columnKey = ON_HOLD_KEY;
  element.tabIndex = 0;
  element.setAttribute('role', 'button');

  const info = document.createElement('div');
  info.className = 'flex flex-1 flex-col gap-1';
  element.appendChild(info);

  const dateLabel = document.createElement('span');
  dateLabel.className =
    'on-hold-task__date text-[11px] font-semibold uppercase tracking-[0.25em] text-slate-400/80';
  dateLabel.textContent = formatOnHoldTimestamp(task.onHoldEnteredAt);
  info.appendChild(dateLabel);

  const title = document.createElement('span');
  title.className = 'on-hold-task__title truncate text-slate-600 dark:text-slate-200';
  const incomingTitle = (task.title ?? '').trim();
  title.textContent = incomingTitle;
  title.title = incomingTitle || 'Tarea sin titulo';
  info.appendChild(title);

  const detailsButton = document.createElement('button');
  detailsButton.type = 'button';
  detailsButton.className =
    'on-hold-task__notes inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-300/60 bg-slate-200/70 text-slate-500 transition hover:border-slate-400 hover:text-slate-700 dark:border-slate-700/60 dark:bg-slate-700/70 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200';
  detailsButton.dataset.role = 'task-details';
  detailsButton.dataset.taskId = task.id;
  detailsButton.dataset.categoryId = categoryId;
  detailsButton.setAttribute('aria-label', 'Ver notas de la tarea');
  detailsButton.innerHTML =
    '<svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
    '<path d="M5.5 7a1.5 1.5 0 0 1 3 0v.5h-3V7ZM9 7a3 3 0 1 0-6 0v6a3 3 0 1 0 6 0V7Z" />' +
    '<path d="M12 5a1 1 0 0 0-1 1v8a4 4 0 0 0 8 0V6a1 1 0 1 0-2 0v8a2 2 0 1 1-4 0V6a1 1 0 0 0-1-1Z" />' +
    '</svg>';
  const hasDetails =
    task.details &&
    task.details.trim() !== '' &&
    task.details.trim() !== '<p><br></p>';
  detailsButton.classList.toggle('on-hold-task__notes--active', Boolean(hasDetails));
  detailsButton.addEventListener('click', (event) => {
    event.stopPropagation();
  });
  element.appendChild(detailsButton);

  return element;
}

function ensureOnHoldModalEmptyState(list) {
  if (!list) return;
  const hasTasks = list.querySelector('[data-role="onhold-task"]');
  let emptyState = list.querySelector('[data-role="onhold-empty"]');

  if (hasTasks) {
    emptyState?.remove();
    return;
  }

  if (!emptyState) {
    emptyState = document.createElement('p');
    emptyState.dataset.role = 'onhold-empty';
    emptyState.className =
      'rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400';
    emptyState.textContent = 'No hay tareas en espera.';
  }

  list.appendChild(emptyState);
}

function buildTrashModal({ trash, onRestore, onDelete, onEmpty }) {
  const wrapper = document.createElement('div');
  const itemsMarkup = trash.length
    ? trash
      .map(
        (entry) => `
          <article class="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800/60 dark:bg-slate-900/60">
            <div>
              <h3 class="text-sm font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(entry.task.title)}</h3>
              <p class="mt-1 text-xs text-slate-500">${escapeHtml(entry.categoryName)}</p>
            </div>
            <div class="flex items-center gap-2">
              <button data-role="trash-restore" data-trash-id="${entry.id}" class="rounded-full border border-emerald-400/40 px-3 py-1 text-xs font-medium text-emerald-500 transition hover:bg-emerald-500/10 disabled:opacity-50 dark:text-emerald-400" ${entry.isRestoreAllowed ? '' : 'disabled'
          } title="${entry.isRestoreAllowed
            ? 'Restaurar tarea a la categoría original'
            : 'No es posible restaurar porque la categoría original ya no existe'
          }">Restaurar</button>
              <button data-role="trash-delete" data-trash-id="${entry.id}" class="rounded-full border border-red-500/40 px-3 py-1 text-xs font-medium text-red-500 transition hover:bg-red-500/20 dark:text-red-300">Eliminar</button>
            </div>
          </article>
        `
      )
      .join('')
    : '<p class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">No hay tareas en la papelera.</p>';

  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between">
      <h2 class="text-lg font-semibold text-slate-800 dark:text-slate-100">Papelera</h2>
      <button data-role="modal-close" class="grid h-8 w-8 place-items-center rounded-full border border-slate-300 text-slate-500 transition hover:text-slate-800 dark:border-slate-700 dark:text-slate-400 dark:hover:text-slate-100">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="h-5 w-5">
          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
        </svg>
      </button>
    </div>
    <div class="modal__body max-h-[60vh] space-y-3 overflow-y-auto">
      ${itemsMarkup}
    </div>
    <div class="modal__footer flex items-center justify-between gap-3">
      <button data-role="trash-empty" class="rounded-full border border-red-500/40 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-500/20 dark:text-red-300" ${trash.length ? '' : 'disabled'
    }>Vaciar papelera</button>
      <button data-role="modal-cancel" class="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-slate-400 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-500">Cerrar</button>
    </div>
  `;

  wrapper.addEventListener('click', (event) => {
    const target = event.target.closest('[data-role]');
    if (!target) return;
    const { role, trashId } = target.dataset;
    switch (role) {
      case 'modal-close':
      case 'modal-cancel':
        uiService.closeTopModal();
        break;
      case 'trash-restore':
        onRestore?.(trashId);
        target.closest('article')?.remove();
        break;
      case 'trash-delete':
        onDelete?.(trashId);
        target.closest('article')?.remove();
        break;
      case 'trash-empty':
        onEmpty?.();
        wrapper.querySelector('.modal__body').innerHTML =
          '<p class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400">No hay tareas en la papelera.</p>';
        target.setAttribute('disabled', 'true');
        break;
      default:
        break;
    }

    if (!wrapper.querySelector('[data-role="trash-restore"]')) {
      wrapper
        .querySelector('[data-role="trash-empty"]')
        ?.setAttribute('disabled', 'true');
    }
  });

  return wrapper;
}
