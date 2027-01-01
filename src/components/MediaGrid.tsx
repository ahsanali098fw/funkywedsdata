import { useEffect, useState } from 'react';
import {
  Camera,
  Film,
  Grid,
  Image as ImageIcon,
  Images,
  Pin,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { POST_LIMITS, type MediaFilter, type PostItem } from '../types/profile';
import { loadMediaFallbackBlobUrl } from '../utils/media';

interface MediaGridProps {
  posts: PostItem[];
  totalCount: number;
  pinnedCount: number;
  currentFilter: MediaFilter;
  onFilterChange: (filter: MediaFilter) => void;
  onSelectPost: (post: PostItem) => void;
  canEdit: boolean;
  onOpenUpload: () => void;
  onTogglePin: (post: PostItem) => Promise<void>;
  onDeletePost: (postId: string) => Promise<void>;
  onLoadSamplePosts?: () => void;
  seedingSamples?: boolean;
}

function GridTile({
  post,
  canEdit,
  pinnedCount,
  onSelect,
  onTogglePin,
  onDelete,
}: {
  post: PostItem;
  canEdit: boolean;
  pinnedCount: number;
  onSelect: () => void;
  onTogglePin: (post: PostItem) => Promise<void>;
  onDelete: (postId: string) => Promise<void>;
}) {
  const [mediaError, setMediaError] = useState(false);
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);
  const [fallbackTried, setFallbackTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);

  const coverUrl = post.mediaUrls?.[0] || post.mediaUrl;
  const displaySrc = fallbackSrc || coverUrl;
  const photoCount = post.type === 'image' ? Math.max(1, post.mediaUrls?.length || 1) : 1;

  useEffect(() => {
    setMediaError(false);
    setFallbackSrc(null);
    setFallbackTried(false);
  }, [coverUrl]);

  const handleMediaLoadError = () => {
    if (!fallbackTried && coverUrl.startsWith('/api/media/files/')) {
      setFallbackTried(true);
      void loadMediaFallbackBlobUrl(coverUrl).then((blobUrl) => {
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

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(post.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handlePinClick = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    try {
      await onTogglePin(post);
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div className="group relative aspect-square w-full overflow-hidden rounded-lg sm:rounded-xl bg-zinc-100 border border-zinc-200/80">
      <button
        type="button"
        onClick={onSelect}
        className="w-full h-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 text-left"
      >
        {mediaError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-zinc-100 to-zinc-200 text-zinc-600 text-center">
            <ImageIcon className="w-6 h-6 mb-2 text-zinc-400" />
            <p className="text-xs font-medium line-clamp-2">
              {post.caption || (post.type === 'video' ? 'Video Reel' : 'Portfolio Photo')}
            </p>
          </div>
        ) : post.type === 'video' ? (
          <video
            src={displaySrc}
            muted
            playsInline
            preload="metadata"
            onError={handleMediaLoadError}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <img
            src={displaySrc}
            alt={post.caption || 'FunkyWeds portfolio photo'}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={handleMediaLoadError}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}

        {/* Video or Multi-Photo Corner Indicator */}
        {post.type === 'video' ? (
          <div className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center backdrop-blur-xs">
            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
          </div>
        ) : photoCount > 1 ? (
          <div className="absolute top-2.5 right-2.5 px-2 py-1 rounded-lg bg-black/60 text-white text-[11px] font-semibold tabular-nums flex items-center gap-1 backdrop-blur-xs">
            <Images className="w-3.5 h-3.5" />
            <span>{photoCount}</span>
          </div>
        ) : null}

        {/* Visitor Pinned Indicator */}
        {!canEdit && post.pinned && (
          <div className="absolute top-2.5 left-2.5 px-2 py-1 rounded-lg bg-black/65 text-white text-[11px] font-semibold flex items-center gap-1 backdrop-blur-xs">
            <Pin className="w-3 h-3 fill-current" />
            <span>Pinned</span>
          </div>
        )}

        {/* Hover Scrim Caption Preview */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-end p-3 sm:p-4">
          <p className="text-white text-xs sm:text-sm font-medium line-clamp-2 leading-snug">
            {post.caption || (post.type === 'video' ? 'Watch video reel' : 'View photograph')}
          </p>
        </div>
      </button>

      {/* Admin / Editor Pin + Remove Controls */}
      {canEdit && !confirmDelete && (
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5">
          <button
            type="button"
            disabled={pinBusy}
            onClick={(e) => {
              e.stopPropagation();
              void handlePinClick();
            }}
            title={
              post.pinned
                ? 'Unpin post'
                : pinnedCount >= POST_LIMITS.MAX_PINNED_POSTS
                  ? `Max ${POST_LIMITS.MAX_PINNED_POSTS} posts can be pinned`
                  : 'Pin post to top'
            }
            aria-label={post.pinned ? 'Unpin post' : 'Pin post'}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors backdrop-blur-xs shadow-xs disabled:opacity-60 ${
              post.pinned
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'bg-black/65 text-white hover:bg-zinc-900'
            }`}
          >
            <Pin className={`w-4 h-4 ${post.pinned ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setConfirmDelete(true);
            }}
            title="Remove post"
            aria-label="Remove post"
            className="w-8 h-8 rounded-full bg-black/65 hover:bg-rose-600 text-white flex items-center justify-center transition-colors backdrop-blur-xs shadow-xs"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inline Remove Confirmation Overlay */}
      {canEdit && confirmDelete && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-20 bg-zinc-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-3 text-center gap-2.5"
        >
          <p className="text-xs font-semibold text-white">Remove post?</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/15 text-white hover:bg-white/25 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 transition-colors"
            >
              {deleting ? '...' : 'Remove'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MediaGrid({
  posts,
  totalCount,
  pinnedCount,
  currentFilter,
  onFilterChange,
  onSelectPost,
  canEdit,
  onOpenUpload,
  onTogglePin,
  onDeletePost,
  onLoadSamplePosts,
  seedingSamples,
}: MediaGridProps) {
  return (
    <section id="showcase-grid" className="border-t border-zinc-200">
      {/* Filter Tabs */}
      <div className="flex items-center justify-center gap-6 sm:gap-12 -mt-[1px]">
        <button
          type="button"
          onClick={() => onFilterChange('all')}
          className={`py-3.5 border-t-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            currentFilter === 'all'
              ? 'border-zinc-900 text-zinc-900'
              : 'border-transparent text-zinc-500 hover:text-zinc-800'
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          <span>All Posts</span>
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('image')}
          className={`py-3.5 border-t-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            currentFilter === 'image'
              ? 'border-zinc-900 text-zinc-900'
              : 'border-transparent text-zinc-500 hover:text-zinc-800'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Photos</span>
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('video')}
          className={`py-3.5 border-t-2 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
            currentFilter === 'video'
              ? 'border-zinc-900 text-zinc-900'
              : 'border-transparent text-zinc-500 hover:text-zinc-800'
          }`}
        >
          <Film className="w-3.5 h-3.5" />
          <span>Videos</span>
        </button>
      </div>

      {canEdit && totalCount > 0 && (
        <div className="flex items-center justify-between text-xs text-zinc-500 mt-1 mb-2 px-0.5">
          <span className="tabular-nums">
            Pinned posts: <strong className="text-zinc-800">{pinnedCount}</strong>/{POST_LIMITS.MAX_PINNED_POSTS}
          </span>
        </div>
      )}

      {/* 3-Column Showcase Grid */}
      {posts.length > 0 ? (
        <div className="grid grid-cols-3 gap-1.5 sm:gap-5 mt-2">
          {posts.map((post) => (
            <GridTile
              key={post.id}
              post={post}
              canEdit={canEdit}
              pinnedCount={pinnedCount}
              onSelect={() => onSelectPost(post)}
              onTogglePin={onTogglePin}
              onDelete={onDeletePost}
            />
          ))}
        </div>
      ) : (
        <div className="py-16 px-4 text-center">
          <div className="w-16 h-16 rounded-full border border-zinc-300 bg-white mx-auto flex items-center justify-center mb-4">
            <Camera className="w-7 h-7 text-zinc-700" />
          </div>
          <h3 className="text-lg sm:text-xl font-semibold text-zinc-900 mb-1.5">
            {totalCount === 0
              ? 'No Posts Yet'
              : currentFilter === 'video'
                ? 'No Videos Yet'
                : 'No Photos Yet'}
          </h3>
          <p className="text-sm text-zinc-500 max-w-sm mx-auto mb-6 leading-relaxed">
            {totalCount === 0
              ? 'Photos and video reels published to this showcase will appear right here.'
              : 'Try switching tabs or publish a new item to populate this category.'}
          </p>

          {canEdit && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenUpload}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors shadow-xs whitespace-nowrap shrink-0"
              >
                Upload First Photo or Video
              </button>
              {totalCount === 0 && onLoadSamplePosts && (
                <button
                  type="button"
                  onClick={onLoadSamplePosts}
                  disabled={seedingSamples}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-rose-600" />
                  <span>{seedingSamples ? 'Adding samples...' : 'Load Sample Portfolio'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
