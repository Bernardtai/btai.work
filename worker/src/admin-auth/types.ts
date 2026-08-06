export interface AdminUserRecord {
  id: string;
  username: string;
  status: 'active' | 'disabled';
  created_at: string;
}

export interface AdminSessionRecord {
  id: string;
  admin_user_id: string;
  expires_at: string;
}

export type AdminBootstrapResult =
  | { status: 'exists' }
  | { status: 'created'; admin: AdminUserRecord }
  | { status: 'skipped' }
  | { status: 'fail_closed' };
