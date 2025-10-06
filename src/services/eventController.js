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

    stateManager.subscribe(queueSortableSetup);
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
  if (!actionNode) return;
  const { role } = actionNode.dataset;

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
      case "add-category":
        createCategory();
        break;
      case "category-collapse":
        toggleCategoryCollapse(actionNode.dataset.categoryId);
        break;
      case "category-delete":
        promptDeleteCategory(actionNode.dataset.categoryId);
        break;
      case "category-add-task":
        addTask(actionNode.dataset.categoryId);
        break;
      case "task-actions-menu":
        toggleTaskActionsMenu(actionNode);
        break;
      case "task-details":
        openTaskDetails(
          actionNode.dataset.categoryId,
          actionNode.dataset.taskId
        );
        break;
      case "export-pdf":
        exportToPdf();
        break;
      case "open-trash":
        openTrashModal();
        break;
      case "onhold-task": {
        const { categoryId, taskId } = actionNode.dataset;
        if (!categoryId || !taskId) break;
        dataService.moveTask(categoryId, taskId, 'pending', 0);
        notificationService.show('Tarea regresada a pendientes.', {
          type: 'success',
        });
        break;
      }
      default:
        break;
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
  const role = event.target.dataset.role;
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

  if (role === "task-title" && event.key === "Enter") {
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
    // Destruye todas las instancias de Sortable si estamos en vista móvil
    if (isMobileView()) {
      destroyAllSortables();
      sortableState.pendingSetup = false;
      // Forzamos un re-render de la UI para que muestre los botones de acciones en móvil.
      uiService.render(stateManager.getState()); // Llamada corregida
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
    handle: ".category__header",
    draggable: ".category",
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
