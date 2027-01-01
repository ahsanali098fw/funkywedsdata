export const CANONICAL_PROFILE_ID = 'funkyweds' as const;
export const ADMIN_EMAIL = 'ahsanali098a@gmail.com' as const;

export const PROFILE_LIMITS = {
  UID_PATTERN: /^[a-zA-Z0-9_\-]+$/,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 40,
  USERNAME_MIN: 1,
  USERNAME_MAX: 30,
  USERNAME_PATTERN: /^[a-z0-9._]+$/,
  BIO_MAX: 160,
  AVATAR_URL_MAX: 150000,
} as const;

export const POST_LIMITS = {
  MEDIA_URL_MAX: 900000,
  CAPTION_MAX: 300,
  MAX_PHOTOS_PER_POST: 5,
  MAX_PINNED_POSTS: 3,
  MAX_MEDIA_BYTES: 250 * 1024 * 1024, // 250 MB
  FIRESTORE_CHUNK_BYTES: 700 * 1024, // 700 KB per chunk document (< 1 MiB limit)
  FIRESTORE_SYNC_MAX_BYTES: 32 * 1024 * 1024, // 32 MB Firestore sync cap
} as const;

export type MediaType = 'image' | 'video';
export type MediaFilter = 'all' | MediaType;
export type AllowedUserRole = 'viewer' | 'editor';

export const ALLOWED_USER_LIMITS = {
  EMAIL_MIN: 3,
  EMAIL_MAX: 128,
  EMAIL_PATTERN: /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/,
  NAME_MAX: 50,
} as const;

export interface ProfileData {
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PostItem {
  id: string;
  ownerUid: string;
  type: MediaType;
  mediaUrl: string;
  mediaUrls: string[];
  caption: string;
  pinned?: boolean;
  pinnedAtMs?: number;
  createdAtMs: number;
}

export interface AllowedUser {
  email: string;
  name: string;
  role: AllowedUserRole;
  active: boolean;
  addedBy: string;
  createdAtMs: number;
}
