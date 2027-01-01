import { useState } from 'react';
import { Link2, Plus } from 'lucide-react';
import { DEFAULT_BRAND_LOGO_URL } from '../utils/media';

interface HeaderProps {
  onBrandClick: () => void;
  isSharedLink: boolean;
  isSignedIn: boolean;
  isAdmin: boolean;
  isVisitorPreview: boolean;
  canEdit: boolean;
  authBusy: boolean;
  onOpenUpload: () => void;
  onExitPreview: () => void;
  onShareProfile: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  onBrandClick,
  isSharedLink,
  isSignedIn,
  isAdmin,
  isVisitorPreview,
  canEdit,
  authBusy,
  onOpenUpload,
  onExitPreview,
  onShareProfile,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  const [logoError, setLogoError] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200">
      <div className="max-w-[960px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={onBrandClick}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 rounded-md"
        >
          {!logoError && (
            <span className="w-9 h-9 rounded-full overflow-hidden border border-zinc-200 bg-[#fdf6ec] shrink-0">
              <img
                src={DEFAULT_BRAND_LOGO_URL}
                alt="FunkyWeds logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover scale-[1.22]"
              />
            </span>
          )}
          <span className="font-serif italic font-semibold text-2xl sm:text-[26px] tracking-tight text-zinc-900">
            FunkyWeds
          </span>
        </button>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          {isSharedLink ? (
            <button
              type="button"
              onClick={onShareProfile}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Share Link</span>
            </button>
          ) : canEdit ? (
            <button
              type="button"
              onClick={onOpenUpload}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>New Post</span>
            </button>
          ) : isAdmin && isVisitorPreview ? (
            <button
              type="button"
              onClick={onExitPreview}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              Exit Preview
            </button>
          ) : isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 transition-colors whitespace-nowrap shrink-0"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-zinc-900 text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {authBusy ? 'Signing in...' : 'Sign in'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
