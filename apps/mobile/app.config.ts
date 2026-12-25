import { dark } from '@broto/tokens'
import type { ExpoConfig } from 'expo/config'

const config: ExpoConfig = {
  name: 'broto',
  slug: 'broto-chat',
  version: '0.1.0',
  scheme: 'broto',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'chat.broto.app',
    supportsTablet: true,
    infoPlist: {
      NSCameraUsageDescription: 'The camera reads the QR code in Settings to sign in to your broto.',
    },
  },
  android: {
    package: 'chat.broto.app',
    adaptiveIcon: {
      foregroundImage: './assets/front-icon.png',
      backgroundImage: './assets/background-icon.png',
      backgroundColor: dark.moldura,
    },
    permissions: ['android.permission.CAMERA'],
  },
  web: { output: 'single' },
  plugins: [
    'expo-router',
    'expo-secure-store',
    [
      'expo-camera',
      { cameraPermission: 'The camera reads the QR code in Settings to sign in to your broto.' },
    ],
    [
      'expo-splash-screen',
      { image: './assets/opening.png', imageWidth: 160, backgroundColor: dark.moldura },
    ],
  ],
  experiments: { typedRoutes: true },
}

export default config
