import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideAppInitializer,
  provideZoneChangeDetection,
  isDevMode,
} from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideNgxMask } from 'ngx-mask';

import { routes } from './app.routes';
import { provideServiceWorker } from '@angular/service-worker';
import { ErroGlobalHandler } from './core/logs/erro-global.handler';
import { iniciarRegistroErros } from './core/logs/registro-erros';
import { TemaService } from './core/tema/tema.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    // Ao abrir uma tela nova, começa do topo; ao voltar (botão voltar), restaura a posição.
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
    provideNgxMask(),
    // Log de erros: guarda erros não tratados e envia o que ficou pendente.
    { provide: ErrorHandler, useClass: ErroGlobalHandler },
    provideAppInitializer(() => iniciarRegistroErros()),
    // Cores das áreas escolhidas no Perfil (salvas no aparelho).
    provideAppInitializer(() => inject(TemaService).iniciar()),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
