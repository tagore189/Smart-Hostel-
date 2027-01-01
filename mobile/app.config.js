// Keep private FCM credentials in EAS. The Android client uses only the Google client configuration.
module.exports = ({ config }) => {
  const env = process.env;
  const projectId = env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  const release = ['preview', 'production'].includes(env.EAS_BUILD_PROFILE);
  if (release && !/^https:\/\/[a-z0-9.-]+\/api$/i.test(env.EXPO_PUBLIC_API_URL || ''))
    throw new Error('Set the HTTPS service URL ending in /api before building an APK.');
  if (env.EAS_BUILD_PROFILE === 'production' && !projectId)
    throw new Error('Link the Expo project and set EAS_PROJECT_ID first.');
  if (projectId) config.extra = {...config.extra, eas:{projectId}};
  if (env.GOOGLE_SERVICES_JSON) config.android.googleServicesFile = env.GOOGLE_SERVICES_JSON;
  config.extra.pushConfigured = !!(projectId && env.GOOGLE_SERVICES_JSON);
  return config;
};
