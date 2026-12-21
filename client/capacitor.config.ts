import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kaam.app',
  appName: 'KAAM',
  webDir: 'dist',
  android: {
    backgroundColor: '#faf8f5',
  },
  plugins: {
    StatusBar: {
      style: 'DEFAULT',
    },
  },
};

export default config;
