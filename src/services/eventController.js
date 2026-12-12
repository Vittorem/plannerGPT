import Sortable from "https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/modular/sortable.esm.js";

import { dataService } from "./dataService.js";
import { stateManager } from "./state.js";
import { uiService } from "./uiService.js";
import { syncService } from "./syncService.js";
import { notificationService } from "./notificationService.js";
import { TASK_COLUMNS, ON_HOLD_KEY } from "../constants/index.js";
import { exportPlannerState, importPlannerState } from "./pdfService.js";

const notesDebounce = new Map();
const NOTES_DEBOUNCE_MS = 600;
const ON_HOLD_MONTH_LABELS = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
];

const sortableState = {
  categories: null,
  taskLists: new Map(),
  pendingSetup: false,
};

// Helper para detectar la vista móvil. Usamos 768px como punto de quiebre.
const isMobileView = () => window.innerWidth < 768;

export const eventController = {
  init() {
    document.addEventListener("click", handleClick);
    document.addEventListener("input", handleInput);
    document.addEventListener("change", handleChange);
    document.addEventListener("blur", handleBlur, true);
    document.addEventListener("keydown", handleKeydown);
    // Escucha cambios en el tamaño de la ventana para activar/desactivar SortableJS
    window.addEventListener("resize", () => queueSortableSetup());

    stateManager.subscribe((change) => {
      const type = change?.type;
      if (
        !type ||
        type === "state:hydrate" ||
        type === "state:reset" ||
        type === "category:add" ||
        type === "category:delete" ||
        type === "category:reorder"
      ) {
        queueSortableSetup();
      }
    });
    syncService.init().catch((error) => {
      console.error("No se pudo iniciar la sincronización", error);
      notificationService.show(
        "No se pudo iniciar la sincronización en la nube.",
        { type: "error" }
      );
    });
  },
};

function handleClick(event) {
  const actionNode = event.target.closest("[data-role]");
  if (!actionNode) {
    closeAllTaskActionMenus();
    return;
  }
  const { role } = actionNode.dataset;
  const categoryId =
    actionNode.dataset.categoryId ||
    actionNode.closest("[data-category-id]")?.dataset.categoryId ||
    actionNode.closest(".category")?.dataset.categoryId;
  const taskId =
    actionNode.dataset.taskId ||
    actionNode.closest("[data-task-id]")?.dataset.taskId ||
    actionNode.closest(".task")?.dataset.taskId;
  const columnKey =
    actionNode.dataset.columnKey ||
    actionNode.closest("[data-column-key]")?.dataset.columnKey;

  try {
    switch (role) {
      case "login":
        syncService.login().catch((error) => {
          console.error("Error al iniciar sesión", error);
          notificationService.show(
            "No se pudo iniciar sesión. Inténtalo de nuevo.",
            { type: "error" }
          );
        });
        break;
      case "logout":
        syncService.logout().catch((error) => {
          console.error("Error al cerrar sesión", error);
          notificationService.show("No se pudo cerrar sesión.", {
            type: "error",
          });
        });
        break;
      case "theme-toggle": {
        const nextTheme = uiService.toggleTheme();
        notificationService.show(
          nextTheme === "dark" ? "Modo oscuro activado." : "Modo claro activado.",
          { type: "info" }
        );
        break;
      }
      case "add-category":
        createCategory();
        break;
      case "mobile-column-tab": {
        if (categoryId && columnKey) {
          uiService.setActiveMobileColumn(categoryId, columnKey);
        }
        break;
      }
      case "category-collapse":
        if (categoryId) toggleCategoryCollapse(categoryId);
        break;
      case "category-delete":
        if (categoryId) promptDeleteCategory(categoryId);
        break;
      case "category-add-task":
        if (categoryId) addTask(categoryId);
        break;
      case "column-add-task": {
        if (!categoryId) break;
        const task = dataService.addTask(categoryId, undefined, columnKey || "pending");
        notificationService.show("Tarea añadida.", { type: "success" });
        requestAnimationFrame(() => {
          const list = uiService.getTasksListElement(categoryId, columnKey || "pending");
          const node = list?.querySelector(`[data-task-id="${task.id}"] textarea`);
          node?.focus();
          node?.select?.();
        });
        break;
      }
      case "task-actions-menu":
        toggleTaskActionsMenu(actionNode);
        break;
      case "task-action-set-testing": {
        if (!categoryId || !taskId) {
          closeAllTaskActionMenus();
          break;
        }

        const state = stateManager.getState();
        const category = state.categories?.find(
          (item) => item.id === categoryId
        );

        let targetTask = null;
        if (category?.tasks && typeof category.tasks === "object") {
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
          notificationService.show("La tarea ya está marcada como testing.", {
            type: "info",
          });
          closeAllTaskActionMenus();
          break;
        }

        dataService.setTaskTestingState(categoryId, taskId, true);
        notificationService.show("Tarea marcada como testing.", {
          type: "success",
        });
        closeAllTaskActionMenus();
        break;
      }
      case "task-details":
        if (categoryId && taskId) {
          openTaskDetails(categoryId, taskId);
        }
        break;
      case "export-pdf":
        exportToPdf();
        break;
      case "open-trash":
        openTrashModal();
        break;
      case "onhold-open": {
        if (!categoryId) break;
        openOnHoldModal(categoryId);
        break;
      }
      case "onhold-task": {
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

    if (role !== "task-actions-menu") {
      const insideActions = actionNode.closest(".task__actions");
      if (!insideActions) {
        closeAllTaskActionMenus();
      }
    }
  } catch (error) {
    console.error("Error gestionando acción", role, error);
    notificationService.show("Ocurrió un error al procesar la acción.", {
      type: "error",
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

  if (role === "category-notes") {
    const categoryId = event.target.dataset.categoryId;
    scheduleNotesUpdate(categoryId, event.target.value);
  }

  if (role === "task-title") {
    autoResizeTextarea(event.target);
  }
}

function handleChange(event) {
  const role = event.target.dataset?.role;
  if (!role) return;
  if (role === "import-pdf") {
    const file = event.target.files?.[0];
    if (file) {
      importFromPdf(file);
      event.target.value = "";
    }
  }
}

function handleBlur(event) {
  const { role } = event.target.dataset ?? {};
  if (!role) return;
  const categoryId = event.target.dataset.categoryId;

  switch (role) {
    case "category-title":
      dataService.updateCategoryName(categoryId, event.target.value);
      break;
    case "category-notes":
      applyNotesUpdate(categoryId, event.target.value);
      break;
    case "task-title":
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
  if (event.key === "Escape") {
    closeAllTaskActionMenus();
    uiService.closeTopModal();
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    return;
  }

  const role = event.target.dataset?.role;
  if (!role) return;

  if (role === "category-title" && event.key === "Enter") {
    event.preventDefault();
    event.target.blur();
    notificationService.show("Categoría actualizada.", { type: "success" });
  }

  if (role === "onhold-task" && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    const { categoryId, taskId } = event.target.dataset;
    if (!categoryId || !taskId) return;
    dataService.moveTask(categoryId, taskId, 'pending', 0);
    notificationService.show('Tarea regresada a pendientes.', {
      type: 'success',
    });
  }

  if (role === "task-title" && event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    event.target.blur();
    notificationService.show("Tarea actualizada.", { type: "success" });
  }
}

function createCategory() {
  const category = dataService.addCategory();
  notificationService.show("Categoría creada.", { type: "success" });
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
    "esta categoría";

  uiService.openModal(
    buildConfirmModal({
      title: "Eliminar categoría",
      description: `¿Seguro que deseas eliminar "${categoryName}"? Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar",
      confirmVariant: "danger",
      onConfirm: () => {
        dataService.deleteCategory(categoryId);
        notificationService.show("Categoría eliminada.", { type: "success" });
        uiService.closeTopModal();
      },
    })
  );
}

function addTask(categoryId) {
  if (!categoryId) return;
  const task = dataService.addTask(categoryId);
  notificationService.show("Tarea añadida.", { type: "success" });
  requestAnimationFrame(() => {
    const list = uiService.getTasksListElement(categoryId, "pending");
    const node = list?.querySelector(`[data-task-id="${task.id}"] textarea`);
    node?.focus();
    node?.select?.();
  });
}

function openTaskDetails(categoryId, taskId) {
  const state = stateManager.getState();
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return;
  let locatedTask = null;
  let locatedColumn = "pending";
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
      notificationService.show("Notas de la tarea actualizadas.", {
        type: "success",
      });
    },
    onSendToTrash: () => {
      try {
        dataService.sendTaskToTrash(categoryId, taskId);
        notificationService.show("Tarea movida a la papelera.", {
          type: "success",
        });
        uiService.closeTopModal();
      } catch (error) {
        notificationService.show(error.message, { type: "error" });
      }
    },
  });
}

function toggleTaskActionsMenu(button, forceState) {
  const isExpanded = button.getAttribute("aria-expanded") === "true";
  const shouldOpen = forceState === undefined ? !isExpanded : forceState;

  if (shouldOpen) {
    // Cierra otros menús antes de abrir uno nuevo.
    closeAllTaskActionMenus(button);
  }

  button.setAttribute("aria-expanded", shouldOpen);
  const menu = button.nextElementSibling;
  if (menu) {
    menu.classList.toggle("hidden", !shouldOpen);
  }
}

function moveTaskFromMenu(categoryId, taskId, targetColumn) {
  if (!categoryId || !taskId || !targetColumn) return;
  // Mueve la tarea al inicio (índice 0) de la columna de destino.
  dataService.moveTask(categoryId, taskId, targetColumn, 0);
  notificationService.show("Tarea movida.", { type: "success" });
  // Cierra todos los menús después de la acción.
  closeAllTaskActionMenus();
}

async function exportToPdf() {
  try {
    const state = dataService.getSerializableState();
    const user = stateManager.getState().user;
    await exportPlannerState({ state, user });
    notificationService.show("PDF generado correctamente.", {
      type: "success",
    });
  } catch (error) {
    console.error("Error exportando PDF", error);
    notificationService.show("No se pudo generar el PDF.", { type: "error" });
  }
}

async function importFromPdf(file) {
  try {
    const payload = await importPlannerState(file);
    const categoriesCount = payload.state?.categories?.length ?? 0;
    const exportedAt = payload.exportedAt
      ? new Date(payload.exportedAt).toLocaleString("es-MX")
      : "fecha desconocida";
    uiService.openModal(
      buildConfirmModal({
        title: "Restaurar respaldo",
        description: `Se reemplazará el estado actual por un respaldo con ${categoriesCount} categorías (generado el ${exportedAt}).`,
        confirmLabel: "Restaurar",
        onConfirm: () => {
          dataService.hydrate(payload.state);
          notificationService.show("Respaldo importado correctamente.", {
            type: "success",
          });
          uiService.closeTopModal();
        },
      })
    );
  } catch (error) {
    console.error("Error importando PDF", error);
    notificationService.show(error.message ?? "No se pudo importar el PDF.", {
      type: "error",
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
          notificationService.show("Tarea restaurada.", { type: "success" });
        } catch (error) {
          notificationService.show(error.message, { type: "error" });
        }
      },
      onDelete: (trashId) => {
        dataService.deleteTrashItem(trashId);
        notificationService.show("Tarea eliminada de la papelera.", {
          type: "success",
        });
      },
      onEmpty: () => {
        dataService.purgeTrash();
        notificationService.show("Papelera vaciada.", { type: "success" });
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
    sortableState.pendingSetup = false;
    initCategorySortable();
    initTaskSortables();
  });
}

function initCategorySortable() {
  const board = document.querySelector('[data-role="categories-board"]');
  if (!board) return;

  if (sortableState.categories) return;

  sortableState.categories = Sortable.create(board, {
    animation: 250,
    handle: ".category__header",
    draggable: ".category",
    delay: 150,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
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
    const key = list.dataset.categoryId + ":" + list.dataset.columnKey;
    if (sortableState.taskLists.has(key)) return;

    const categoryId = list.dataset.categoryId;
    const columnKey = list.dataset.columnKey;

    const sortable = Sortable.create(list, {
      group: `category-${categoryId}`,
      animation: 200,
      draggable: ".task",
      delay: 150,
      delayOnTouchOnly: true,
      touchStartThreshold: 5,
      onStart: () => {
        if (typeof navigator !== "undefined" && navigator.vibrate) {
          navigator.vibrate(30);
        }
      },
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
  for (const [key, sortable] of sortableState.taskLists.entries()) {
    if (sortable) {
      sortable.destroy();
    }
    sortableState.taskLists.delete(key);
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
  }
}

function buildConfirmModal({
  title,
  description,
  confirmLabel,
  onConfirm,
  confirmVariant = "primary",
}) {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div class="modal__header">
      <h2 class="text-lg font-semibold text-slate-100">${title}</h2>
    </div>
    <div class="modal__body text-sm text-slate-400">
      <p>${description}</p>
    </div>
    <div class="modal__footer flex justify-end gap-2">
      <button data-role="modal-cancel" class="rounded-lg border border-slate-700/60 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-500">Cancelar</button>
      <button data-role="modal-confirm" class="rounded-lg px-4 py-2 text-sm font-semibold text-white transition ${
        confirmVariant === "danger"
          ? "bg-red-500 hover:bg-red-600"
          : "bg-planner-accent hover:bg-sky-400"
      }">${confirmLabel}</button>
    </div>
  `;

  wrapper
    .querySelector('[data-role="modal-cancel"]')
    .addEventListener("click", () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="modal-confirm"]')
    .addEventListener("click", () => {
      onConfirm?.();
    });

  return wrapper;
}

function buildTaskModal({ category, task, columnKey, onSave, onSendToTrash }) {
  const wrapper = document.createElement("div");
  const isCompleted = columnKey === "completed";
  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between gap-3">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-slate-500">${category.name}</p>
        <h2 class="mt-1 text-lg font-semibold text-slate-900">"${task.title}"</h2>
      </div>
      <button data-role="modal-close" class="rounded-full border border-slate-700/60 p-2 text-slate-400 transition hover:text-slate-100">&times;</button>
    </div>
    <div class="modal__body space-y-4">
      <div>
        <label class="block text-xs font-semibold uppercase tracking-widest text-slate-500">Notas de la tarea</label>
        <div data-role="quill-editor-container" class="mt-2">
          <div id="quill-editor"></div>
        </div>
      </div>
    </div>
    <div class="modal__footer flex flex-wrap items-center justify-between gap-3 pt-2">
      <button data-role="task-send-trash" class="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/20">
        Enviar a la papelera
      </button>
      <div class="flex items-center gap-2">
        <button data-role="modal-cancel" class="rounded-full border border-slate-700/60 px-4 py-2 text-sm font-medium text-slate-400 transition hover:border-slate-500 hover:text-slate-200">Cerrar</button>
        <button data-role="task-save" class="rounded-full bg-planner-accent px-4 py-2 text-sm font-semibold text-slate-900 transition hover:bg-sky-300">Guardar</button>
      </div>
    </div>
  `;

  const sendTrashButton = wrapper.querySelector(
    '[data-role="task-send-trash"]'
  );
  if (!isCompleted) {
    sendTrashButton.disabled = true;
    sendTrashButton.title =
      "Solo se pueden enviar a la papelera las tareas terminadas.";
  }

  // Se abre el modal ANTES de inicializar Quill
  uiService.openModal(wrapper);

  // Ahora que el modal está en el DOM, podemos inicializar Quill
  const quill = new Quill("#quill-editor", {
    modules: {
      toolbar: [
        [{ header: [1, 2, false] }],
        ["bold", "italic", "underline"],
        [{ list: "ordered" }, { list: "bullet" }],
        [{ color: [] }, { background: [] }],
        ["clean"],
      ],
    },
    placeholder: "Describe el avance, pasos o información adicional...",
    theme: "snow",
  });

  // Carga el contenido existente en el editor
  quill.root.innerHTML = task.details ?? "";

  wrapper
    .querySelector('[data-role="modal-close"]')
    .addEventListener("click", () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="modal-cancel"]')
    .addEventListener("click", () => uiService.closeTopModal());
  wrapper
    .querySelector('[data-role="task-save"]')
    .addEventListener("click", () => {
      // Guarda el contenido como HTML
      onSave?.(quill.root.innerHTML);
      uiService.closeTopModal();
    });
  sendTrashButton.addEventListener("click", () => onSendToTrash?.());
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
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between gap-3">
      <div>
        <p class="text-xs uppercase tracking-[0.3em] text-slate-500">${category.name}</p>
        <h2 class="mt-1 text-lg font-semibold text-slate-900">Tareas en espera (${tasks.length})</h2>
      </div>
      <button data-role="modal-close" class="rounded-full border border-slate-700/60 p-2 text-slate-400 transition hover:text-slate-100">&times;</button>
    </div>
    <div class="modal__body">
      <div data-role="onhold-modal-list" class="flex flex-col gap-3"></div>
    </div>
    <div class="modal__footer flex justify-end">
      <button data-role="modal-cancel" class="rounded-full border border-slate-700/60 px-4 py-2 text-sm font-medium text-slate-400 transition hover:border-slate-500 hover:text-slate-200">Cerrar</button>
    </div>
  `;

  const closeButton = wrapper.querySelector('[data-role="modal-close"]');
  closeButton?.addEventListener("click", () => uiService.closeTopModal());

  const cancelButton = wrapper.querySelector('[data-role="modal-cancel"]');
  cancelButton?.addEventListener("click", () => uiService.closeTopModal());

  const list = wrapper.querySelector('[data-role="onhold-modal-list"]');

  tasks.forEach((task) => {
    list.appendChild(createOnHoldModalTask(category.id, task));
  });

  ensureOnHoldModalEmptyState(list);

  return wrapper;
}

function createOnHoldModalTask(categoryId, task) {
  const element = document.createElement("div");
  element.className =
    "on-hold-task group flex items-center justify-between gap-3 rounded-lg border border-slate-300/40 bg-white/50 px-3 py-2 text-sm text-slate-600 transition hover:border-slate-400 hover:bg-white";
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
  dateLabel.className =
    "on-hold-task__date text-[11px] font-semibold uppercase tracking-[0.25em] text-slate-400/80";
  dateLabel.textContent = formatOnHoldDateLabel(task.onHoldEnteredAt);
  info.appendChild(dateLabel);

  const title = document.createElement("span");
  title.className = "on-hold-task__title truncate text-slate-600";
  const incomingTitle = (task.title ?? "").trim();
  title.textContent = incomingTitle;
  title.title = incomingTitle || "Tarea sin titulo";
  info.appendChild(title);

  const detailsButton = document.createElement("button");
  detailsButton.type = "button";
  detailsButton.className =
    "on-hold-task__notes inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-300/60 bg-slate-200/70 text-slate-500 transition hover:border-slate-400 hover:text-slate-700";
  detailsButton.dataset.role = "task-details";
  detailsButton.dataset.taskId = task.id;
  detailsButton.dataset.categoryId = categoryId;
  detailsButton.setAttribute("aria-label", "Ver notas de la tarea");
  detailsButton.innerHTML =
    '<svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">' +
    '<path d="M5.5 7a1.5 1.5 0 0 1 3 0v.5h-3V7ZM9 7a3 3 0 1 0-6 0v6a3 3 0 1 0 6 0V7Z" />' +
    '<path d="M12 5a1 1 0 0 0-1 1v8a4 4 0 0 0 8 0V6a1 1 0 1 0-2 0v8a2 2 0 1 1-4 0V6a1 1 0 0 0-1-1Z" />' +
    "</svg>";
  const hasDetails =
    task.details &&
    task.details.trim() !== "" &&
    task.details.trim() !== "<p><br></p>";
  detailsButton.classList.toggle("on-hold-task__notes--active", Boolean(hasDetails));
  detailsButton.addEventListener("click", (event) => {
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
    emptyState = document.createElement("p");
    emptyState.dataset.role = "onhold-empty";
    emptyState.className =
      "rounded-lg border border-dashed border-slate-700/60 bg-slate-900/40 px-4 py-6 text-center text-sm text-slate-400";
    emptyState.textContent = "No hay tareas en espera.";
  }

  list.appendChild(emptyState);
}

function formatOnHoldDateLabel(timestamp) {
  if (!timestamp) return "";
  const date = new Date(Number(timestamp));
  if (Number.isNaN(date.getTime())) return "";
  const day = String(date.getDate()).padStart(2, "0");
  const month = ON_HOLD_MONTH_LABELS[date.getMonth()] ?? "";
  const year = date.getFullYear();
  return month ? `${day}/${month}/${year}` : `${day}/${year}`;
}

function buildTrashModal({ trash, onRestore, onDelete, onEmpty }) {
  const wrapper = document.createElement("div");
  const itemsMarkup = trash.length
    ? trash
        .map(
          (entry) => `
          <article class="flex items-start justify-between gap-4 rounded-xl border border-slate-800/60 bg-slate-900/60 p-4">
            <div>
              <h3 class="text-sm font-semibold text-slate-100">${
                entry.task.title
              }</h3>
              <p class="mt-1 text-xs text-slate-500">${entry.categoryName}</p>
            </div>
            <div class="flex items-center gap-2">
              <button data-role="trash-restore" data-trash-id="${
                entry.id
              }" class="rounded-full border border-planner-accent/40 px-3 py-1 text-xs font-medium text-planner-accent transition hover:bg-planner-accent/10 disabled:opacity-50" ${
            entry.isRestoreAllowed ? "" : "disabled"
          } title="${
            entry.isRestoreAllowed
              ? "Restaurar tarea a la categoría original"
              : "No es posible restaurar porque la categoría original ya no existe"
          }">Restaurar</button>
              <button data-role="trash-delete" data-trash-id="${
                entry.id
              }" class="rounded-full border border-red-500/40 px-3 py-1 text-xs font-medium text-red-300 transition hover:bg-red-500/20">Eliminar</button>
            </div>
          </article>
        `
        )
        .join("")
    : '<p class="rounded-xl border border-dashed border-slate-700/60 bg-slate-900/60 p-6 text-center text-sm text-slate-500">No hay tareas en la papelera.</p>';

  wrapper.innerHTML = `
    <div class="modal__header flex items-center justify-between">
      <h2 class="text-lg font-semibold text-slate-100">Papelera</h2>
      <button data-role="modal-close" class="grid h-8 w-8 place-items-center rounded-full border border-slate-700/60 text-slate-400 transition hover:text-slate-100">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="h-5 w-5">
          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
        </svg>
      </button>
    </div>
    <div class="modal__body max-h-[60vh] space-y-3 overflow-y-auto">
      ${itemsMarkup}
    </div>
    <div class="modal__footer flex items-center justify-between gap-3">
      <button data-role="trash-empty" class="rounded-full border border-red-500/40 px-4 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/20" ${
        trash.length ? "" : "disabled"
      }>Vaciar papelera</button>
      <button data-role="modal-cancel" class="rounded-full border border-slate-700/60 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-500">Cerrar</button>
    </div>
  `;

  wrapper.addEventListener("click", (event) => {
    const target = event.target.closest("[data-role]");
    if (!target) return;
    const { role, trashId } = target.dataset;
    switch (role) {
      case "modal-close":
      case "modal-cancel":
        uiService.closeTopModal();
        break;
      case "trash-restore":
        onRestore?.(trashId);
        target.closest("article")?.remove();
        break;
      case "trash-delete":
        onDelete?.(trashId);
        target.closest("article")?.remove();
        break;
      case "trash-empty":
        onEmpty?.();
        wrapper.querySelector(".modal__body").innerHTML =
          '<p class="rounded-xl border border-dashed border-slate-700/60 bg-slate-900/60 p-6 text-center text-sm text-slate-500">No hay tareas en la papelera.</p>';
        target.setAttribute("disabled", "true");
        break;
      default:
        break;
    }

    if (!wrapper.querySelector('[data-role="trash-restore"]')) {
      wrapper
        .querySelector('[data-role="trash-empty"]')
        ?.setAttribute("disabled", "true");
    }
  });

  return wrapper;
}

function autoResizeTextarea(textarea) {
  // Esta función se ha movido a uiService.js para centralizarla.
  // uiService se encarga ahora de llamar a su propia versión.
}

