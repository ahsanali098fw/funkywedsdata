import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Pin,
  Trash2,
  X,
} from 'lucide-react';
import { POST_LIMITS, type PostItem, type ProfileData } from '../types/profile';
import {
  createTypographicAvatarUri,
  DEFAULT_BRAND_LOGO_URL,
  loadMediaFallbackBlobUrl,
  resolveAvatarSrc,
} from '../utils/media';

interface LightboxModalProps {
  post: PostItem | null;
  posts: PostItem[];
  profile: ProfileData;
  canEdit: boolean;
  pinnedCount: number;
  onClose: () => void;
  onNavigate: (post: PostItem) => void;
  onTogglePin: (post: PostItem) => Promise<void>;
  onDelete: (postId: string) => Promise<void>;
  onShareProfile: () => void;
}

function FallbackThumbImg({ src, alt }: { src: string; alt: string }) {
  const [resolved, setResolved] = useState<string>(src);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    setResolved(src);
    setTried(false);
  }, [src]);

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!tried && src.startsWith('/api/media/files/')) {
          setTried(true);
          void loadMediaFallbackBlobUrl(src).then((blobUrl) => {
            if (blobUrl) setResolved(blobUrl);
          });
        }
      }}
      className="w-full h-full object-cover"
    />
  );
}

export function LightboxModal({
  post,
  posts,
  profile,
  canEdit,
  pinnedCount,
  onClose,
  onNavigate,
  onTogglePin,
  onDelete,
  onShareProfile,
}: LightboxModalProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);
  const [fallbackTried, setFallbackTried] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);

  const currentIndex = post ? posts.findIndex((p) => p.id === post.id) : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < posts.length - 1;

  useEffect(() => {
    setAvatarFailed(false);
  }, [profile.avatarUrl]);

  useEffect(() => {
    setConfirmingDelete(false);
    setDeleting(false);
    setMediaError(false);
    setFallbackSrc(null);
    setFallbackTried(false);
    setActivePhotoIndex(0);
  }, [post?.id]);

  useEffect(() => {
    setMediaError(false);
    setFallbackSrc(null);
    setFallbackTried(false);
  }, [activePhotoIndex]);

  useEffect(() => {
    if (!post) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        onNavigate(posts[currentIndex - 1]);
      } else if (e.key === 'ArrowRight' && hasNext) {
        onNavigate(posts[currentIndex + 1]);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [post, posts, currentIndex, hasPrev, hasNext, onClose, onNavigate]);

  if (!post) return null;

  const images =
    post.type === 'image'
      ? post.mediaUrls && post.mediaUrls.length > 0
        ? post.mediaUrls
        : [post.mediaUrl]
      : [post.mediaUrl];
  const safePhotoIndex = Math.min(activePhotoIndex, images.length - 1);
  const activeMediaSrc = images[safePhotoIndex] || post.mediaUrl;
  const displayMediaSrc = fallbackSrc || activeMediaSrc;
  const isMultiPhoto = post.type === 'image' && images.length > 1;

  const handleMediaLoadError = () => {
    if (!fallbackTried && activeMediaSrc.startsWith('/api/media/files/')) {
      setFallbackTried(true);
      void loadMediaFallbackBlobUrl(activeMediaSrc).then((blobUrl) => {
        if (blobUrl) {
          setFallbackSrc(blobUrl);
        } else {
          setMediaError(true);
        }
      });
      return;
    }
    setMediaError(true);
  };

  const fallbackAvatar = createTypographicAvatarUri(profile.displayName || 'FunkyWeds');
  const avatarSrc = avatarFailed
    ? fallbackAvatar
    : resolveAvatarSrc(profile.avatarUrl, profile.displayName || 'FunkyWeds');
  const isDefaultLogo = avatarSrc === DEFAULT_BRAND_LOGO_URL;

  const cleanHandle = (profile.username || 'funkyweds').replace(/^@/, '');
  const formattedDate = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(post.createdAtMs));

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(post.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const handlePinToggle = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    try {
      await onTogglePin(post);
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Close Button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close lightbox"
        className="fixed top-4 right-4 z-50 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
      >
        <X className="w-6 h-6" />
      </button>

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Media lightbox viewer"
        className="bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl flex flex-col md:flex-row max-h-[90vh]"
      >
        {/* Media Stage */}
        <div className="bg-zinc-950 flex-1 flex items-center justify-center min-h-[280px] sm:min-h-[420px] max-h-[60vh] md:max-h-[85vh] overflow-hidden relative">
          {mediaError ? (
            <div className="flex flex-col items-center justify-center p-8 text-zinc-400 text-center">
              <ImageIcon className="w-10 h-10 mb-3 text-zinc-500" />
              <p className="text-sm font-medium text-zinc-300">Media unavailable</p>
            </div>
          ) : post.type === 'video' ? (
            <video
              key={post.id}
              src={displayMediaSrc}
              controls
              autoPlay
              playsInline
              onError={handleMediaLoadError}
              className="max-w-full max-h-[60vh] md:max-h-[85vh] w-full"
            />
          ) : (
            <img
              key={`${post.id}-${safePhotoIndex}`}
              src={displayMediaSrc}
              alt={post.caption || `FunkyWeds portfolio photo ${safePhotoIndex + 1}`}
              referrerPolicy="no-referrer"
              onError={handleMediaLoadError}
              className="max-w-full max-h-[60vh] md:max-h-[85vh] object-contain"
            />
          )}

          {/* Post Previous / Next Arrow-Only Controls */}
          {posts.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => hasPrev && onNavigate(posts[currentIndex - 1])}
                disabled={!hasPrev}
                aria-label="Previous post"
                className={`absolute left-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/55 text-white border border-white/20 flex items-center justify-center transition-colors backdrop-blur-xs ${
                  hasPrev
                    ? 'hover:bg-black/80 cursor-pointer'
                    : 'opacity-30 cursor-not-allowed'
                }`}
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => hasNext && onNavigate(posts[currentIndex + 1])}
                disabled={!hasNext}
                aria-label="Next post"
                className={`absolute right-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/55 text-white border border-white/20 flex items-center justify-center transition-colors backdrop-blur-xs ${
                  hasNext
                    ? 'hover:bg-black/80 cursor-pointer'
                    : 'opacity-30 cursor-not-allowed'
                }`}
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Multi-Photo Carousel Controls inside a Post */}
          {isMultiPhoto && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-black/65 border border-white/15 backdrop-blur-xs text-white">
              <button
                type="button"
                disabled={safePhotoIndex === 0}
                onClick={() => setActivePhotoIndex((i) => Math.max(0, i - 1))}
                aria-label="Previous photo in post"
                className="p-0.5 hover:text-rose-300 disabled:opacity-35 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5">
                {images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    aria-label={`View photo ${idx + 1} of ${images.length}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safePhotoIndex
                        ? 'w-4 bg-white'
                        : 'w-1.5 bg-white/45 hover:bg-white/75'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                disabled={safePhotoIndex === images.length - 1}
                onClick={() => setActivePhotoIndex((i) => Math.min(images.length - 1, i + 1))}
                aria-label="Next photo in post"
                className="p-0.5 hover:text-rose-300 disabled:opacity-35 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Details Sidebar */}
        <div className="w-full md:w-80 lg:w-96 flex flex-col justify-between bg-white border-t md:border-t-0 md:border-l border-zinc-200">
          <div>
            <div className="p-4 border-b border-zinc-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full overflow-hidden border border-zinc-200 bg-[#fdf6ec] shrink-0">
                  <img
                    src={avatarSrc}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className={`w-full h-full object-cover ${isDefaultLogo ? 'scale-[1.22]' : ''}`}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 truncate">
                    @{cleanHandle}
                  </p>
                  <p className="text-xs text-zinc-500 tabular-nums">
                    {post.type === 'video'
                      ? 'Video Reel'
                      : isMultiPhoto
                        ? `Photo ${safePhotoIndex + 1} of ${images.length}`
                        : 'Photo'}
                    {post.pinned ? ' · Pinned' : ''}
                  </p>
                </div>
              </div>

              {canEdit && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={handlePinToggle}
                    title={
                      post.pinned
                        ? 'Unpin post'
                        : pinnedCount >= POST_LIMITS.MAX_PINNED_POSTS
                          ? `Max ${POST_LIMITS.MAX_PINNED_POSTS} posts pinned`
                          : 'Pin post to top'
                    }
                    aria-label={post.pinned ? 'Unpin post' : 'Pin post'}
                    className={`p-2 rounded-lg transition-colors disabled:opacity-50 ${
                      post.pinned
                        ? 'text-rose-600 bg-rose-50 hover:bg-rose-100'
                        : 'text-zinc-500 hover:bg-zinc-100'
                    }`}
                  >
                    <Pin className={`w-5 h-5 ${post.pinned ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    title="Delete post"
                    aria-label="Delete post"
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              )}
            </div>

            <div className="p-4 overflow-y-auto max-h-48 md:max-h-[55vh] space-y-3">
              <p className="text-sm text-zinc-800 whitespace-pre-line leading-relaxed">
                {post.caption || 'No caption provided.'}
              </p>

              {isMultiPhoto && (
                <div className="pt-1">
                  <div className="grid grid-cols-5 gap-1.5">
                    {images.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        aria-label={`Select photo ${idx + 1}`}
                        className={`aspect-square rounded-lg overflow-hidden border-2 transition-all bg-zinc-100 ${
                          idx === safePhotoIndex
                            ? 'border-rose-600'
                            : 'border-zinc-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <FallbackThumbImg src={src} alt={`Thumbnail ${idx + 1}`} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-xs text-zinc-400">{formattedDate}</p>
            </div>
          </div>

          <div className="p-3.5 border-t border-zinc-100 bg-zinc-50/70">
            {confirmingDelete && canEdit ? (
              <div className="flex items-center justify-between gap-2 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                <span className="text-xs font-medium text-rose-900">Delete permanently?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {deleting ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs text-zinc-500 px-1">
                <span>FunkyWeds Showcase</span>
                <button
                  type="button"
                  onClick={onShareProfile}
                  className="font-semibold text-rose-600 hover:text-rose-700 transition-colors"
                >
                  Share Profile
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
