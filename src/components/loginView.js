export function renderLoginView(container) {
  container.innerHTML = `
    <div class="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 px-6 text-center" data-view="login">
      <div class="space-y-4">
        <p class="text-sm uppercase tracking-[0.35em] text-emerald-400 font-semibold">Planner personal</p>
        <h1 class="text-4xl font-semibold text-slate-100 md:text-5xl">Organiza tu vida con claridad</h1>
        <p class="text-base text-slate-400 md:text-lg">
          Inicia sesión con Google para sincronizar tus tareas y notas en la nube.          
        </p>
      </div>
      <button data-role="login" class="inline-flex items-center gap-3 rounded-full bg-emerald-500 px-6 py-3 text-base font-medium text-white shadow-lg shadow-emerald-950/40 transition hover:scale-105 hover:bg-emerald-400 hover:shadow-xl cursor-pointer">
        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" class="h-5 w-5 bg-white rounded-full p-0.5" />
        Continuar con Google
      </button>
    </div>
  `;
}
