export const CATEGORY_COLORS = [
  '#38bdf8',
  '#a855f7',
  '#f97316',
  '#22c55e',
  '#facc15',
  '#f472b6',
  '#0ea5e9',
  '#ec4899'
];

export const TASK_COLUMNS = [
  { key: 'pending', label: 'Pendientes', color: 'status-pending' },
  { key: 'inProgress', label: 'En curso', color: 'status-progress' },
  { key: 'priority', label: 'Prioritario', color: 'status-priority' },
  { key: 'blocked', label: 'Bloqueado', color: 'status-blocked' },
  { key: 'completed', label: 'Terminados', color: 'status-done' }
];

export const ON_HOLD_KEY = 'onHold';
export const ON_HOLD_LABEL = 'On Hold';

/** Todas las claves de columna visibles del tablero */
export const COLUMN_KEYS = TASK_COLUMNS.map((column) => column.key);

/** Todas las claves donde se almacenan tareas (columnas visibles + On Hold) */
export const TASK_BUCKET_KEYS = [...COLUMN_KEYS, ON_HOLD_KEY];

/** Título por defecto para tareas nuevas */
export const DEFAULT_TASK_TITLE = 'Nueva tarea';

/** Nombre por defecto para categorías nuevas */
export const DEFAULT_CATEGORY_NAME = 'Nueva categoría';
