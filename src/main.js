import './styles/main.css';
import { syncService } from './services/syncService.js';
import { uiService } from './services/uiService.js';
import { eventController } from './services/eventController.js';

async function bootstrap() {
  await syncService.init();
  uiService.init();
  eventController.init();
}

bootstrap().catch((error) => {
  console.error('Error inicializando la aplicacion', error);
  uiService.renderFatalError(error);
});
