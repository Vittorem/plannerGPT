# PlannerGPT

Aplicación web tipo kanban con autenticación de Google, sincronización en Firestore y exportación/importación en PDF.

## Configuración rápida

1. Duplica el contenido de `src/config/firebaseConfig.js` con las credenciales de tu proyecto Firebase.
2. Habilita Google Sign-In y Cloud Firestore en Firebase.
3. Sirve la carpeta `public` con tu servidor estático favorito (por ejemplo `npx serve public`).

## Flujo general

- Inicio de sesión con Google y carga en tiempo real desde Firestore.
- Gestión completa de categorías, notas y tareas con drag & drop (SortableJS).
- Papelera global con restauración y vaciado.
- Exporta un respaldo completo a PDF con copia de seguridad oculta (Base64).
- Importa un PDF exportado previamente para restaurar el estado.

## Estructura

- `public/index.html` carga Tailwind y los módulos ES.
- `src/services/` contiene el estado, sincronización, UI y controladores.
- `src/components/` almacena vistas base para login y tablero.
- `src/utils/` utilidades comunes (DOM y fechas).

## Notas

- El proyecto está pensado para ejecutarse sin bundler, usando ES Modules en el navegador.
- Las credenciales de Firebase **no** deben versionarse; solo úsalas en local o con variables de entorno si publicas.
