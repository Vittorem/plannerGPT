# PlannerGPT

Planner personal para organizar, priorizar y mantener el avance de tus tareas.

## ✨ Funcionalidades

- **Categorías** — Agrupa tus tareas por proyecto o área de trabajo
- **Tablero Kanban** — 5 columnas: Pendientes, En curso, Prioritario, Bloqueado, Terminados
- **On Hold** — Sección especial para tareas en espera
- **Drag & Drop** — Reordena categorías y mueve tareas entre columnas (desktop)
- **Papelera** — Envía tareas terminadas a la papelera y restáuralas si es necesario
- **Notas enriquecidas** — Editor Quill para notas detalladas por tarea
- **Modo oscuro** — Toggle persistente en localStorage
- **Exportar/Importar PDF** — Respaldo completo del planner
- **Sincronización en la nube** — Firebase Auth (Google) + Firestore en tiempo real

## 🛠 Stack

| Tecnología | Uso |
|---|---|
| **Vite** | Bundler y dev server |
| **Tailwind CSS v4** | Utilidades de estilo |
| **Firebase v12** | Auth (Google Sign-In) + Firestore |
| **SortableJS** | Drag & Drop |
| **Quill** | Editor de texto enriquecido |

## 📂 Estructura del proyecto

```
src/
├── components/
│   └── loginView.js          # Vista de login
├── config/
│   └── firebaseConfig.js     # Credenciales Firebase (vía env vars)
├── constants/
│   └── index.js              # Colores, columnas, constantes compartidas
├── services/
│   ├── dataService.js        # Lógica de negocio (CRUD categorías/tareas)
│   ├── eventController.js    # Manejador central de eventos + SortableJS
│   ├── firebaseService.js    # Inicialización y operaciones Firebase
│   ├── notificationService.js # Sistema de notificaciones toast
│   ├── pdfService.js         # Exportar/Importar PDF
│   ├── state.js              # State manager con pub-sub
│   ├── stateManager.js       # Factory del state manager
│   ├── syncService.js        # Sincronización local ↔ Firebase
│   └── uiService.js          # Renderizado del UI
├── styles/
│   └── main.css              # Estilos base + variables de tema
├── utils/
│   ├── date.js               # Formateo de fechas
│   ├── dom.js                # Helpers DOM (qs, qsa, templates)
│   ├── html.js               # Sanitización HTML (XSS prevention)
│   └── id.js                 # Generador UUID compartido
└── main.js                   # Entry point
```

## 🚀 Desarrollo local

```bash
# Instalar dependencias
npm install

# Servidor de desarrollo
npm run dev

# Servidor con entorno sandbox
npm run dev:sandbox

# Build de producción
npm run build

# Preview del build
npm run preview
```

### Variables de entorno

Crea un archivo `.env` en la raíz con las credenciales de Firebase:

```env
VITE_API_KEY=...
VITE_AUTH_DOMAIN=...
VITE_PROJECT_ID=...
VITE_STORAGE_BUCKET=...
VITE_MESSAGING_SENDER_ID=...
VITE_APP_ID=...
```

## 🔒 Seguridad

- Reglas de Firestore que restringen acceso solo al usuario autenticado
- Sanitización HTML con `escapeHtml()` para prevenir XSS
- Variables sensibles en `.env` (no versionadas)

## 📦 Deploy

```bash
npm run build
firebase deploy
```

El hosting está configurado para servir desde `dist/`.
