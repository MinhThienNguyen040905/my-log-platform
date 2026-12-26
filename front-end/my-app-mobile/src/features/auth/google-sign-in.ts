import { Platform, TurboModuleRegistry } from 'react-native';
import { apiRequest, jsonBody, saveSession, type AuthTokens } from '@/lib/api/client';

type GoogleSigninModule = typeof import('@react-native-google-signin/google-signin');

/** Web OAuth client ID of the backend; native sign-in uses it so the ID token's audience matches (spec UC-02). */
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
let loaded: GoogleSigninModule | null | undefined;

/**
 * Loads the native Google Sign-In module only where it exists. Expo Go and the Expo web build do not ship
 * `RNGoogleSignin`, and the library looks it up with `getEnforcing` on import, which would crash the app.
 */
function googleSignin(): GoogleSigninModule | null {
  if (loaded !== undefined) return loaded;
  loaded = null;
  if (Platform.OS === 'web' || !WEB_CLIENT_ID || !TurboModuleRegistry.get('RNGoogleSignin')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const module = require('@react-native-google-signin/google-signin') as GoogleSigninModule;
  module.GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  loaded = module;
  return module;
}

/** True on a development or release build that has Google Sign-In and a configured client ID. */
export function isGoogleSignInAvailable(): boolean {
  return googleSignin() !== null;
}

/**
 * Picks a Google account, sends its ID token to `POST /auth/google` and stores the mylog session.
 * Returns null when the user closes the account picker (no error to show).
 */
export async function signInWithGoogle(): Promise<AuthTokens | null> {
  const module = googleSignin();
  if (!module) throw new Error('Bản ứng dụng này chưa hỗ trợ đăng nhập Google.');
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = module;
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    const idToken = response.data.idToken;
    if (!idToken) throw new Error('Google chưa trả về thông tin đăng nhập. Vui lòng thử lại.');
    const result = await apiRequest('/auth/google', { method: 'POST', ...jsonBody({
      idToken,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh',
      locale: 'vi',
      deviceName: 'MyLog Mobile',
    }) }, false);
    const tokens = await result.json() as AuthTokens;
    await saveSession(tokens);
    return tokens;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Thiết bị cần Google Play Services để đăng nhập bằng Google.');
      }
      throw new Error('Không thể đăng nhập bằng Google. Vui lòng thử lại.');
    }
    throw error;
  } finally {
    // mylog keeps its own session; dropping Google's lets the account picker show again next time.
    await GoogleSignin.signOut().catch(() => null);
  }
}
