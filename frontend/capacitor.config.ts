import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.campusflow.portal',
  appName: 'Canara Flow',
  webDir: 'dist',
  server: {
    url: 'https://canara-flow.vercel.app',
    androidScheme: 'https',
    cleartext: true,
    allowNavigation: [
      'canara-flow.vercel.app',
      '*.vercel.app',
      'canaraflow.onrender.com',
      '*.razorpay.com',
      'checkout.razorpay.com',
      'api.razorpay.com',
    ],
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
