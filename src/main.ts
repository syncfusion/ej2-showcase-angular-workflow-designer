import { provideZoneChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

// The Syncfusion controls and the services update state outside Angular's own events, so zone-based change detection is used.
bootstrapApplication(AppComponent, { providers: [provideZoneChangeDetection({ eventCoalescing: true }), provideRouter(routes, withHashLocation())] })
  .catch((error: unknown) => console.error(error));
