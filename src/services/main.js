import { syncService } from "./services/syncService.js";
import { uiService } from "./services/uiService.js";
import { eventController } from "./services/eventController.js";

async function main() {
  // Inicializa los servicios principales
  syncService.init();
  uiService.init();
  eventController.init();

  // Registra el Service Worker para la PWA
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      console.log("Service Worker registrado con éxito:", registration);
    } catch (error) {
      console.error("Error al registrar el Service Worker:", error);
    }
  }
}

main().catch((error) => {
  console.error("Error inicializando la aplicación", error);
  uiService.renderFatalError(error);
});
