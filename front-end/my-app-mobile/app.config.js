// Dynamic config on top of app.json. Native identifiers and the Google Sign-In URL scheme come from the
// environment so no OAuth client ID is committed. Only needed for development/release builds; Expo Go
// ignores them. See README.md, "Đăng nhập Google".
module.exports = ({ config }) => {
  const iosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME;
  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier: process.env.MYLOG_IOS_BUNDLE_ID ?? config.ios?.bundleIdentifier },
    android: { ...config.android, package: process.env.MYLOG_ANDROID_PACKAGE ?? config.android?.package },
    plugins: [
      ...(config.plugins ?? []),
      // Without Firebase the plugin needs the reversed iOS client ID; Android needs no plugin options.
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }]] : []),
    ],
  };
};
