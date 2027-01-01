// Security rule verification matrix for FunkyWeds (paired with security_spec.md).

export interface DirtyDozenCase {
  name: string;
  operation: 'get' | 'create' | 'update' | 'delete' | 'list';
  path: string;
  authEmail: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    name: 'Unlisted User Writing Profile',
    operation: 'update',
    path: '/profiles/funkyweds',
    authEmail: 'stranger@example.com',
    emailVerified: true,
    payload: { bio: 'Hijacked bio' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Approved Viewer Writing Posts',
    operation: 'create',
    path: '/profiles/funkyweds/posts/p1',
    authEmail: 'viewer@example.com',
    emailVerified: true,
    payload: { ownerUid: 'viewer_uid', type: 'image', mediaUrl: 'https://example.com/a.jpg', caption: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Paused Editor Writing Posts',
    operation: 'create',
    path: '/profiles/funkyweds/posts/p1',
    authEmail: 'paused@example.com',
    emailVerified: true,
    payload: { ownerUid: 'paused_uid', type: 'image', mediaUrl: 'https://example.com/a.jpg', caption: '' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Non-Admin Reading Another User Allowlist Doc',
    operation: 'get',
    path: '/allowed_users/other@example.com',
    authEmail: 'viewer@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Non-Admin Listing Allowed Users',
    operation: 'list',
    path: '/allowed_users',
    authEmail: 'editor@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Non-Admin Self-Adding to Allowlist',
    operation: 'create',
    path: '/allowed_users/attacker@example.com',
    authEmail: 'attacker@example.com',
    emailVerified: true,
    payload: { email: 'attacker@example.com', name: 'Attacker', role: 'editor', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Admin Email Spoofing (Unverified Email)',
    operation: 'update',
    path: '/profiles/funkyweds',
    authEmail: 'ahsanali098a@gmail.com',
    emailVerified: false,
    payload: { bio: 'Unverified write' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Invalid Role Injection on Allowlist',
    operation: 'create',
    path: '/allowed_users/user@example.com',
    authEmail: 'ahsanali098a@gmail.com',
    emailVerified: true,
    payload: { email: 'user@example.com', name: 'Test', role: 'superadmin', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Ghost Field Injection on Allowlist',
    operation: 'create',
    path: '/allowed_users/user@example.com',
    authEmail: 'ahsanali098a@gmail.com',
    emailVerified: true,
    payload: { email: 'user@example.com', name: 'Test', role: 'viewer', active: true, extra: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Approved Editor Updating Admin Bio',
    operation: 'update',
    path: '/profiles/funkyweds',
    authEmail: 'editor@example.com',
    emailVerified: true,
    payload: { bio: 'Changed by editor' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Client-Forged Timestamp',
    operation: 'create',
    path: '/allowed_users/user@example.com',
    authEmail: 'ahsanali098a@gmail.com',
    emailVerified: true,
    payload: { email: 'user@example.com', name: 'Test', role: 'viewer', active: true, createdAt: '1970-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Profile List Scraping',
    operation: 'list',
    path: '/profiles',
    authEmail: 'viewer@example.com',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
