export type Locale = 'en' | 'zh-TW' | 'zh-CN';

export interface SessionUser {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  locale: Locale;
  created_at: string;
}

export interface SessionRecord {
  id: string;
  user_id: string;
  expires_at: string;
}

export interface OAuthStatePayload {
  redirect_uri: string;
  locale: Locale;
  created_at: string;
}

export interface GoogleUserInfo {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

export interface GoogleOAuthClient {
  exchangeCode(code: string, redirectUri: string): Promise<{ access_token: string }>;
  getUserInfo(accessToken: string): Promise<GoogleUserInfo>;
}
