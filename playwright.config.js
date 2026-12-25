// Tests de bout en bout (critères d'acceptation, section 11) : Chromium, format smartphone, serveur local.
import { defineConfig, devices } from '@playwright/test';

var port = 4173;
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    browserName: 'chromium',
    baseURL: 'http://localhost:' + port,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    // Navigateur déjà installé ailleurs (environnement sans téléchargement) : PW_CHROMIUM=/chemin/vers/chromium
    // Carte de couverture : WebGL calculé par le processeur, faute de carte graphique
    launchOptions: {
      args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
    }
  },
  webServer: {
    command: 'node scripts/serve.js',
    env: { PORT: String(port) },
    port: port,
    reuseExistingServer: !process.env.CI
  }
});
