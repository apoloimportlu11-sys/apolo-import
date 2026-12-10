import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.apolo.repartidor',
  appName: 'Apolo Repartidor',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
}

export default config
