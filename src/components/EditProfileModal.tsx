import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { X, Upload } from 'lucide-react';
import { PROFILE_LIMITS, type ProfileData } from '../types/profile';
import {
  compressImageFile,
  createTypographicAvatarUri,
  DEFAULT_BRAND_LOGO_URL,
  resolveAvatarSrc,
  sanitizeUsername,
} from '../utils/media';

interface EditProfileModalProps {
  open: boolean;
  profile: ProfileData;
  onClose: () => void;
  onSave: (updates: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
  }) => Promise<void>;
  onError: (msg: string) => void;
}

export function EditProfileModal({
  open,
  profile,
  onClose,
  onSave,
  onError,
}: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrlInput, setAvatarUrlInput] = useState('');
  const [preparedAvatarDataUrl, setPreparedAvatarDataUrl] = useState<string | null>(null);
  const [resetToMonogram, setResetToMonogram] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.displayName || 'FunkyWeds');
    setUsername((profile.username || 'funkyweds').replace(/^@/, ''));
    setBio(profile.bio || '');
    const existing = (profile.avatarUrl || '').trim();
    setAvatarUrlInput(existing.startsWith('http') ? existing : '');
    setPreparedAvatarDataUrl(null);
    setResetToMonogram(false);
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const fallbackAvatar = createTypographicAvatarUri(displayName || 'FunkyWeds');
  const previewSrc = resetToMonogram
    ? DEFAULT_BRAND_LOGO_URL
    : preparedAvatarDataUrl ||
      (avatarUrlInput.trim() ? avatarUrlInput.trim() : resolveAvatarSrc(profile.avatarUrl, displayName));
  const isDefaultLogo = previewSrc === DEFAULT_BRAND_LOGO_URL;

  const handleAvatarFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(
        file,
        320,
        0.8,
        PROFILE_LIMITS.AVATAR_URL_MAX
      );
      setPreparedAvatarDataUrl(compressed);
      setAvatarUrlInput('');
      setResetToMonogram(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process image file.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanDisplayName = displayName.trim().slice(0, PROFILE_LIMITS.DISPLAY_NAME_MAX);
    const cleanUsername = sanitizeUsername(username);
    const cleanBio = bio.trim().slice(0, PROFILE_LIMITS.BIO_MAX);

    if (!cleanDisplayName) {
      onError('Display name is required.');
      return;
    }
    if (!PROFILE_LIMITS.USERNAME_PATTERN.test(cleanUsername)) {
      onError('Username can only contain lowercase letters, numbers, dots, and underscores.');
      return;
    }

    let finalAvatar = '';
    if (!resetToMonogram) {
      finalAvatar =
        preparedAvatarDataUrl ||
        avatarUrlInput.trim() ||
        (profile.avatarUrl || '').trim();
    }

    if (finalAvatar.length > PROFILE_LIMITS.AVATAR_URL_MAX) {
      onError('Profile photo is too large. Please choose a smaller image or paste an image URL.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        displayName: cleanDisplayName,
        username: cleanUsername,
        bio: cleanBio,
        avatarUrl: finalAvatar,
      });
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden border border-zinc-200"
      >
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
          <h2 id="edit-profile-title" className="font-semibold text-base text-zinc-900">
            Edit Profile
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-zinc-400 hover:text-zinc-700 p-1.5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Avatar Preview & Controls */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full overflow-hidden border border-zinc-200 bg-[#fdf6ec] shrink-0">
              <img
                src={previewSrc}
                alt="Avatar preview"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.src = fallbackAvatar;
                }}
                className={`w-full h-full object-cover ${isDefaultLogo ? 'scale-[1.22]' : ''}`}
              />
            </div>
            <div className="flex-1 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-800 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPreparedAvatarDataUrl(null);
                    setAvatarUrlInput('');
                    setResetToMonogram(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 hover:bg-zinc-100 transition-colors"
                >
                  Use Brand Logo
                </button>
              </div>
              <input
                type="url"
                value={avatarUrlInput}
                onChange={(e) => {
                  setAvatarUrlInput(e.target.value);
                  setPreparedAvatarDataUrl(null);
                  setResetToMonogram(false);
                }}
                placeholder="Or paste image URL..."
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-zinc-300 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="edit-display-name" className="text-xs font-semibold text-zinc-700">
                Display Name
              </label>
              <span className="text-[11px] text-zinc-400 tabular-nums">
                {displayName.length}/{PROFILE_LIMITS.DISPLAY_NAME_MAX}
              </span>
            </div>
            <input
              id="edit-display-name"
              type="text"
              required
              maxLength={PROFILE_LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. FunkyWeds Studio"
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label htmlFor="edit-username" className="block text-xs font-semibold text-zinc-700 mb-1">
              Username
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-2 text-sm text-zinc-400">@</span>
              <input
                id="edit-username"
                type="text"
                required
                maxLength={PROFILE_LIMITS.USERNAME_MAX}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="funkyweds"
                className="w-full pl-8 pr-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="edit-bio" className="text-xs font-semibold text-zinc-700">
                Bio
              </label>
              <span className="text-[11px] text-zinc-400 tabular-nums">
                {bio.length}/{PROFILE_LIMITS.BIO_MAX}
              </span>
            </div>
            <textarea
              id="edit-bio"
              rows={3}
              maxLength={PROFILE_LIMITS.BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell visitors about your wedding photography, films, and studio..."
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 hover:bg-zinc-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
