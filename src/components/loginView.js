export function renderLoginView(container) {
  container.innerHTML = `
    <div class="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 px-6 text-center" data-view="login">
      <div class="space-y-4">
        <p class="text-sm uppercase tracking-[0.35em] text-slate-500">Planner personal</p>
        <h1 class="text-4xl font-semibold text-slate-800 md:text-5xl">Organiza tu vida con claridad</h1>
        <p class="text-base text-slate-500 md:text-lg">
          Inicia sesión con Google para sincronizar tus tareas y notas en la nube.          
        </p>
      </div>
      <button data-role="login" class="inline-flex items-center gap-3 rounded-full bg-white px-6 py-3 text-base font-medium text-slate-900 shadow-lg shadow-slate-950/30 transition hover:scale-105 hover:shadow-xl">
        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" class="h-5 w-5" />
        Continuar con Google
      </button>
    </div>
  `;
}
