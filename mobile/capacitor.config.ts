import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.apolo.vendedor',
  appName: 'Apolo Vendedor',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    // Necesario para que el GPS en segundo plano no se detenga a los 5 minutos.
    useLegacyBridge: true,
  },
}

export default config
