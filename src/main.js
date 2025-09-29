import './styles/main.css';
import { uiService } from './services/uiService.js';
import { eventController } from './services/eventController.js';

async function bootstrap() {
  uiService.init();
  eventController.init();
}

bootstrap().catch((error) => {
  console.error('Error inicializando la aplicacion', error);
  uiService.renderFatalError(error);
});
