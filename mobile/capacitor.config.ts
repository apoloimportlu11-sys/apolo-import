import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.apolo.vendedor',
  appName: 'Apolo Vendedor',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
}

export default config
