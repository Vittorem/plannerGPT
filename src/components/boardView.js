export function renderBoardView(container, state) {
  container.innerHTML = `
    <div class="flex min-h-screen flex-col" data-view="board">
      <header class="border-b border-slate-800/80 bg-slate-950/70">
        <div class="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-5">
          <div>
            <h1 class="text-xl font-semibold text-slate-100">Planner personal</h1>
            <p class="text-sm text-slate-500">Mantén tus proyectos sincronizados en todos tus dispositivos</p>
          </div>
          <div class="flex items-center gap-3">
            <div class="flex items-center gap-3 rounded-full border border-slate-800/80 bg-slate-900/70 px-3 py-2 text-sm">
              <img data-role="profile-photo" class="h-9 w-9 rounded-full border border-slate-700/50 object-cover" alt="Avatar" src="${state.user?.photoURL ?? ''}" referrerpolicy="no-referrer" />
              <span data-role="profile-name" class="font-medium text-slate-200">${state.user?.displayName ?? ''}</span>
            </div>
            <button data-role="logout" class="rounded-full border border-slate-700/70 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-red-400 hover:text-red-400">
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main class="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        <div class="flex flex-wrap items-center gap-3">
          <button data-role="add-category" class="inline-flex items-center gap-2 rounded-full border border-planner-accent/40 bg-planner-accent/10 px-4 py-2 text-sm font-medium text-planner-accent transition hover:bg-planner-accent/20">
            <span class="h-5 w-5 rounded-full bg-planner-accent text-slate-900">+</span>
            Nueva categoría
          </button>
          <button data-role="export-pdf" class="inline-flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/50 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-400">
            Exportar a PDF
          </button>
          <label class="relative inline-flex items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/50 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-400">
            Importar desde PDF
            <input type="file" accept="application/pdf" data-role="import-pdf" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
          </label>
          <button data-role="open-trash" class="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-4 py-2 text-sm font-medium text-red-300 transition hover:bg-red-500/20">
            Papelera
          </button>
          <div data-role="sync-indicator" class="hidden items-center gap-2 rounded-full border border-slate-700/60 bg-slate-900/50 px-3 py-1 text-xs text-slate-400">
            <span class="h-2 w-2 animate-pulse rounded-full bg-planner-accent"></span>
            Sincronizando...
          </div>
        </div>
        <section id="categories-board" data-role="categories-board" class="grid grid-cols-1 gap-4 pb-16"></section>
        <div data-role="empty-state" class="hidden rounded-2xl border border-dashed border-slate-700/60 bg-slate-900/50 px-8 py-16 text-center">
          <h2 class="text-lg font-semibold text-slate-200">Crea tu primera categoría</h2>
          <p class="mt-2 text-sm text-slate-500">Organiza tus tareas por proyectos, áreas o metas personales.</p>
        </div>
      </main>
    </div>
  `;
}
