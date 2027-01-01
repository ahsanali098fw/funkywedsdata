import { useEffect, useState } from 'react';
import { Camera, Eye, Link2, LogOut, Pencil, Plus, Share2, ShieldCheck } from 'lucide-react';
import type { ProfileData } from '../types/profile';
import {
  createTypographicAvatarUri,
  DEFAULT_BRAND_LOGO_URL,
  resolveAvatarSrc,
} from '../utils/media';

interface ProfileHeaderProps {
  profile: ProfileData;
  totalPosts: number;
  photoCount: number;
  videoCount: number;
  canEditProfile: boolean;
  canManagePosts: boolean;
  isAdmin: boolean;
  isSharedLink: boolean;
  isVisitorPreview: boolean;
  allowedCount: number;
  onEditProfile: () => void;
  onAddPost: () => void;
  onOpenAdminPanel: () => void;
  onShareProfile: () => void;
  onTogglePreview: () => void;
  onSignOut: () => void;
}

export function ProfileHeader({
  profile,
  totalPosts,
  photoCount,
  videoCount,
  canEditProfile,
  canManagePosts,
  isAdmin,
  isSharedLink,
  isVisitorPreview,
  allowedCount,
  onEditProfile,
  onAddPost,
  onOpenAdminPanel,
  onShareProfile,
  onTogglePreview,
  onSignOut,
}: ProfileHeaderProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile.avatarUrl]);

  const fallbackAvatar = createTypographicAvatarUri(profile.displayName || 'FunkyWeds');
  const avatarSrc = avatarFailed
    ? fallbackAvatar
    : resolveAvatarSrc(profile.avatarUrl, profile.displayName || 'FunkyWeds');
  const isDefaultLogo = avatarSrc === DEFAULT_BRAND_LOGO_URL;

  const cleanHandle = (profile.username || 'funkyweds').replace(/^@/, '');

  return (
    <section className="flex flex-col sm:flex-row items-center sm:items-start gap-7 sm:gap-12 pb-8 sm:pb-10">
      {/* Avatar with Editorial Gradient Ring */}
      <div className="relative shrink-0">
        <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full ig-story-ring p-[3px] shadow-sm">
          <div className="w-full h-full rounded-full bg-white p-[3px] overflow-hidden">
            <div className="w-full h-full rounded-full overflow-hidden bg-[#fdf6ec]">
              <img
                src={avatarSrc}
                alt={`${profile.displayName} avatar`}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className={`w-full h-full object-cover ${isDefaultLogo ? 'scale-[1.22]' : ''}`}
              />
            </div>
          </div>
        </div>

        {canEditProfile && (
          <button
            type="button"
            onClick={onEditProfile}
            title="Change profile photo"
            aria-label="Change profile photo"
            className="absolute bottom-1 right-1 w-10 h-10 rounded-full bg-zinc-900 text-white border-2 border-white shadow-md flex items-center justify-center hover:bg-zinc-700 transition-colors"
          >
            <Camera className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Profile Info & Actions */}
      <div className="flex-1 flex flex-col items-center sm:items-start text-center sm:text-left w-full min-w-0">
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-4">
          <h1 className="text-xl sm:text-2xl font-semibold text-zinc-900 tracking-tight">
            @{cleanHandle}
          </h1>

          {!canEditProfile && !canManagePosts && (
            <span className="text-xs font-medium text-zinc-500">
              · Public View
            </span>
          )}
        </div>

        {/* Action Buttons Row */}
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-5">
          {canEditProfile ? (
            <>
              <button
                type="button"
                onClick={onAddPost}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Post</span>
              </button>
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-900 hover:bg-zinc-800 text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Panel ({allowedCount})</span>
              </button>
              <button
                type="button"
                onClick={onEditProfile}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-200/80 hover:bg-zinc-300/80 text-zinc-900 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={onShareProfile}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Public Link</span>
              </button>
              <button
                type="button"
                onClick={onTogglePreview}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview as Visitor</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : canManagePosts ? (
            <>
              <button
                type="button"
                onClick={onAddPost}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Post</span>
              </button>
              <button
                type="button"
                onClick={onShareProfile}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-200/80 hover:bg-zinc-300/80 text-zinc-900 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Copy Profile Link</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-2 rounded-lg text-xs sm:text-sm font-medium text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onShareProfile}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-200/80 hover:bg-zinc-300/80 text-zinc-900 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Copy Profile Link</span>
              </button>
              {!isSharedLink && isAdmin && isVisitorPreview && (
                <button
                  type="button"
                  onClick={onTogglePreview}
                  className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Return to Editor
                </button>
              )}
            </>
          )}
        </div>

        {/* Stats Row (Tabular Figures, Clean Unboxed Text) */}
        <div className="flex items-center justify-center sm:justify-start gap-6 sm:gap-9 mb-4 text-sm sm:text-base tabular-nums">
          <div>
            <span className="font-semibold text-zinc-900">{totalPosts}</span>{' '}
            <span className="text-zinc-600">{totalPosts === 1 ? 'post' : 'posts'}</span>
          </div>
          <div>
            <span className="font-semibold text-zinc-900">{photoCount}</span>{' '}
            <span className="text-zinc-600">{photoCount === 1 ? 'photo' : 'photos'}</span>
          </div>
          <div>
            <span className="font-semibold text-zinc-900">{videoCount}</span>{' '}
            <span className="text-zinc-600">{videoCount === 1 ? 'video' : 'videos'}</span>
          </div>
        </div>

        {/* Display Name & Bio */}
        <div className="max-w-xl space-y-1">
          <h2 className="font-serif italic font-semibold text-xl sm:text-2xl text-zinc-900">
            {profile.displayName || 'FunkyWeds'}
          </h2>
          <p className="text-sm sm:text-[15px] text-zinc-700 whitespace-pre-line leading-relaxed">
            {profile.bio || 'One Stop Solution — Capturing timeless wedding stories, films & celebrations.'}
          </p>
        </div>
      </div>
    </section>
  );
}
