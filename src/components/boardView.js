export function renderBoardView(container, state) {
  container.innerHTML = `
    <div class="flex min-h-screen flex-col bg-slate-100" data-view="board">
      <header class="border-b border-slate-200 bg-white">
        <div class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-6">
          <div class="min-w-0 flex-1">
            <h1 class="text-xl font-semibold text-slate-800">Planner personal</h1>
            <p class="truncate text-sm text-slate-500">Organiza, prioriza y mantén el avance de tus tareas.</p>
          </div>
          <div class="flex shrink-0 items-center gap-3">
            <div class="flex items-center gap-3 rounded-full border border-slate-200 bg-white px-3 py-2 text-sm shadow-sm">
              <img data-role="profile-photo" class="h-9 w-9 rounded-full border-slate-200 object-cover" alt="Avatar" src="${
                state.user?.photoURL ?? ""
              }" referrerpolicy="no-referrer" />
              <span data-role="profile-name" class="font-medium text-slate-700">${
                state.user?.displayName ?? ""
              }</span>
            </div>
            <button data-role="logout" class="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-500">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main class="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        <div class="flex flex-wrap items-center gap-3">
          <button data-role="add-category" class="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-600 transition hover:bg-emerald-100">
            <svg class="-ml-1 h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
            </svg>
            Nueva categoría
          </button>
          <button data-role="export-pdf" class="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM6.293 6.707a1 1 0 010-1.414l3-3a1 1 0 011.414 0l3 3a1 1 0 01-1.414 1.414L11 5.414V13a1 1 0 11-2 0V5.414L7.707 6.707a1 1 0 01-1.414 0z" clip-rule="evenodd" />
            </svg>
            Exportar a PDF
          </button>
          <label class="relative inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-emerald-200 hover:text-emerald-600">
            Importar desde PDF
            <input type="file" accept="application/pdf" data-role="import-pdf" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          </label>
          <button data-role="open-trash" class="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-500 transition hover:bg-red-100">
            Papelera
          </button>
          <div data-role="sync-indicator" class="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs text-emerald-600">
            <span class="h-2 w-2 animate-ping rounded-full bg-emerald-400"></span>
            <span class="sync-dots" aria-hidden="true">
              <span></span><span></span><span></span>
            </span>
            <span class="sr-only">Sincronizando</span>
          </div>
        </div>
        <section id="categories-board" data-role="categories-board" class="grid grid-cols-1 gap-6 pb-16 lg:grid-cols-1"></section>
        <div data-role="empty-state" class="hidden rounded-xl border border-dashed border-slate-300 bg-white px-8 py-16 text-center shadow-sm">
          <h2 class="text-lg font-semibold text-slate-700">Crea tu primera categoría</h2>
          <p class="mt-2 text-sm text-slate-500">Agrupa las tareas por proyectos o áreas para comenzar a trabajar.</p>
        </div>
      </main>
    </div>
  `;
}
