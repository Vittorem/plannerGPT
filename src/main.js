import './styles/main.css';
import { syncService } from './services/syncService.js';
import { uiService } from './services/uiService.js';
import { eventController } from './services/eventController.js';

async function bootstrap() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('Service worker registration failed:', err);
      });
    });
  }
  await syncService.init();
  uiService.init();
  eventController.init();
}

bootstrap().catch((error) => {
  console.error('Error inicializando la aplicacion', error);
  uiService.renderFatalError(error);
});
