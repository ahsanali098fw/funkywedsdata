import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CloudUpload, Film, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { POST_LIMITS, type MediaType } from '../types/profile';
import {
  formatFileSize,
  inferMimeType,
  uploadMediaFileToServer,
} from '../utils/media';

interface SelectedFileItem {
  id: string;
  file: File;
  previewUrl: string;
}

interface UploadMediaModalProps {
  open: boolean;
  onClose: () => void;
  onPublish: (post: {
    type: MediaType;
    mediaUrl: string;
    mediaUrls: string[];
    caption: string;
  }) => Promise<void>;
  onError: (msg: string) => void;
}

const SUPPORTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
]);

const SUPPORTED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export function UploadMediaModal({
  open,
  onClose,
  onPublish,
  onError,
}: UploadMediaModalProps) {
  const [sourceMode, setSourceMode] = useState<'file' | 'url'>('file');
  const [mediaType, setMediaType] = useState<MediaType>('image');
  const [selectedFiles, setSelectedFiles] = useState<SelectedFileItem[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [urlInputs, setUrlInputs] = useState<string[]>(['']);
  const [caption, setCaption] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    completed: number;
    total: number;
    percent: number;
    speedText?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedFilesRef = useRef<SelectedFileItem[]>([]);
  selectedFilesRef.current = selectedFiles;

  const revokeAllPreviews = (items: SelectedFileItem[]) => {
    for (const item of items) {
      URL.revokeObjectURL(item.previewUrl);
    }
  };

  useEffect(() => {
    if (!open) {
      revokeAllPreviews(selectedFilesRef.current);
      return;
    }
    revokeAllPreviews(selectedFilesRef.current);
    setSourceMode('file');
    setMediaType('image');
    setSelectedFiles([]);
    setActivePreviewIdx(0);
    setUrlInputs(['']);
    setCaption('');
    setPublishing(false);
    setUploadProgress(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !publishing) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, publishing, onClose]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = '';

    const resolvedTypes = files.map((file) => {
      const mime = inferMimeType(file);
      if (SUPPORTED_IMAGE_MIMES.has(mime)) return { file, kind: 'image' as const };
      if (SUPPORTED_VIDEO_MIMES.has(mime)) return { file, kind: 'video' as const };
      return { file, kind: 'unsupported' as const };
    });

    if (resolvedTypes.some((item) => item.kind === 'unsupported')) {
      onError('Unsupported file format. Please choose JPG, PNG, WebP, GIF, MP4, WebM, or MOV.');
      return;
    }

    for (const item of resolvedTypes) {
      if (item.file.size > POST_LIMITS.MAX_MEDIA_BYTES) {
        onError(`"${item.file.name}" is ${formatFileSize(item.file.size)}. Maximum allowed size is 250 MB.`);
        return;
      }
      if (item.file.size === 0) {
        onError(`"${item.file.name}" appears to be empty.`);
        return;
      }
    }

    const hasImages = resolvedTypes.some((item) => item.kind === 'image');
    const hasVideos = resolvedTypes.some((item) => item.kind === 'video');

    if (hasImages && hasVideos) {
      onError('Please upload either up to 5 pictures or 1 video per post.');
      return;
    }

    if (hasVideos) {
      if (files.length > 1) {
        onError('You can attach 1 video (up to 250 MB) per post.');
        return;
      }
      revokeAllPreviews(selectedFiles);
      const file = files[0];
      setMediaType('video');
      setSelectedFiles([
        {
          id: `${file.name}-${Date.now()}-${Math.random()}`,
          file,
          previewUrl: URL.createObjectURL(file),
        },
      ]);
      setActivePreviewIdx(0);
      return;
    }

    // Adding image files (up to 5 total)
    const existingImages = mediaType === 'image' ? selectedFiles : [];
    if (mediaType === 'video') {
      revokeAllPreviews(selectedFiles);
    }

    const remainingSlots = POST_LIMITS.MAX_PHOTOS_PER_POST - existingImages.length;
    if (remainingSlots <= 0) {
      onError(`A post can include up to ${POST_LIMITS.MAX_PHOTOS_PER_POST} pictures.`);
      return;
    }

    let filesToAdd = files;
    if (files.length > remainingSlots) {
      onError(`Only ${POST_LIMITS.MAX_PHOTOS_PER_POST} pictures are allowed per post. Extra files were skipped.`);
      filesToAdd = files.slice(0, remainingSlots);
    }

    const nextItems: SelectedFileItem[] = filesToAdd.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));

    const combined = [...existingImages, ...nextItems];
    setMediaType('image');
    setSelectedFiles(combined);
    setActivePreviewIdx(existingImages.length === 0 ? 0 : activePreviewIdx);
  };

  const handleRemoveFile = (index: number) => {
    const target = selectedFiles[index];
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }
    const next = selectedFiles.filter((_, idx) => idx !== index);
    setSelectedFiles(next);
    if (next.length === 0) {
      setActivePreviewIdx(0);
      setMediaType('image');
    } else if (activePreviewIdx >= next.length) {
      setActivePreviewIdx(next.length - 1);
    }
  };

  const handleUrlInputChange = (index: number, value: string) => {
    setUrlInputs((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const handleAddUrlSlot = () => {
    if (urlInputs.length >= POST_LIMITS.MAX_PHOTOS_PER_POST) return;
    setUrlInputs((prev) => [...prev, '']);
  };

  const handleRemoveUrlSlot = (index: number) => {
    if (urlInputs.length <= 1) {
      setUrlInputs(['']);
      return;
    }
    setUrlInputs((prev) => prev.filter((_, idx) => idx !== index));
  };

  const validUrlList = urlInputs.map((u) => u.trim()).filter(Boolean);
  const canSubmit =
    !publishing &&
    (sourceMode === 'file' ? selectedFiles.length > 0 : validUrlList.length > 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (sourceMode === 'file') {
      if (selectedFiles.length === 0) {
        onError('Please select up to 5 photos or 1 video first.');
        return;
      }

      const user = auth.currentUser;
      if (!user) {
        onError('Please sign in again before uploading media.');
        return;
      }

      setPublishing(true);
      try {
        const idToken = await user.getIdToken();
        const total = selectedFiles.length;
        const uploadedUrls = new Array<string>(total);
        const perFilePercent = new Array<number>(total).fill(0);
        const perFileBytes = new Array<number>(total).fill(0);
        let completed = 0;
        let nextIndex = 0;
        const startedAt = performance.now();

        const updateAggregateProgress = () => {
          const avgPercent = Math.round(
            perFilePercent.reduce((sum, p) => sum + p, 0) / total
          );
          const totalBytesSent = perFileBytes.reduce((sum, b) => sum + b, 0);
          const elapsedSec = Math.max(0.25, (performance.now() - startedAt) / 1000);
          const bytesPerSec = totalBytesSent / elapsedSec;
          const speedText =
            bytesPerSec >= 1024 * 1024
              ? `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
              : bytesPerSec >= 1024
                ? `${Math.round(bytesPerSec / 1024)} KB/s`
                : undefined;
          setUploadProgress({
            completed,
            total,
            percent: Math.min(99, avgPercent),
            speedText,
          });
        };

        setUploadProgress({ completed: 0, total, percent: 0 });

        const FILE_CONCURRENCY = 3;
        const worker = async () => {
          while (nextIndex < total) {
            const idx = nextIndex++;
            const item = selectedFiles[idx];
            const uploaded = await uploadMediaFileToServer(
              item.file,
              idToken,
              (percent, loadedBytes) => {
                perFilePercent[idx] = percent;
                if (typeof loadedBytes === 'number') {
                  perFileBytes[idx] = loadedBytes;
                }
                updateAggregateProgress();
              }
            );
            uploadedUrls[idx] = uploaded.url;
            perFilePercent[idx] = 100;
            completed += 1;
            updateAggregateProgress();
          }
        };

        await Promise.all(
          Array.from({ length: Math.min(FILE_CONCURRENCY, total) }, () => worker())
        );

        setUploadProgress({ completed: total, total, percent: 100 });

        await onPublish({
          type: mediaType,
          mediaUrl: uploadedUrls[0],
          mediaUrls: uploadedUrls,
          caption: caption.trim().slice(0, POST_LIMITS.CAPTION_MAX),
        });
        onClose();
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Failed to upload media.');
      } finally {
        setPublishing(false);
        setUploadProgress(null);
      }
      return;
    }

    // URL mode
    const urls = mediaType === 'video' ? validUrlList.slice(0, 1) : validUrlList.slice(0, POST_LIMITS.MAX_PHOTOS_PER_POST);
    if (urls.length === 0) {
      onError('Please paste at least one valid media URL.');
      return;
    }

    for (const rawUrl of urls) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          onError('Media URLs must start with https:// or http://.');
          return;
        }
      } catch {
        onError('Please enter valid media URLs.');
        return;
      }
      if (rawUrl.length > POST_LIMITS.MEDIA_URL_MAX) {
        onError('A media URL exceeds the allowed character length.');
        return;
      }
    }

    setPublishing(true);
    try {
      await onPublish({
        type: mediaType,
        mediaUrl: urls[0],
        mediaUrls: urls,
        caption: caption.trim().slice(0, POST_LIMITS.CAPTION_MAX),
      });
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to publish post.');
    } finally {
      setPublishing(false);
    }
  };

  const activeFile = selectedFiles[activePreviewIdx] || selectedFiles[0] || null;
  const activeUrlPreview = validUrlList[0] || '';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publishing) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-media-title"
        className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col border border-zinc-200"
      >
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <h2 id="upload-media-title" className="font-semibold text-base text-zinc-900">
            Create New Post
          </h2>
          <button
            type="button"
            disabled={publishing}
            onClick={onClose}
            aria-label="Close modal"
            className="text-zinc-400 hover:text-zinc-700 disabled:opacity-40 p-1.5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Source Type Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-100 rounded-xl">
            <button
              type="button"
              disabled={publishing}
              onClick={() => setSourceMode('file')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                sourceMode === 'file'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Upload from Device
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={() => setSourceMode('url')}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                sourceMode === 'url'
                  ? 'bg-white text-zinc-900 shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Paste Media URL
            </button>
          </div>

          {sourceMode === 'file' ? (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/mp4,video/webm,video/quicktime"
                onChange={handleFileChange}
                className="hidden"
              />

              {selectedFiles.length === 0 ? (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-zinc-300 hover:border-rose-500 rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors bg-zinc-50/70"
                >
                  <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-2.5">
                    <CloudUpload className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-semibold text-zinc-800">
                    Select up to 5 photos or 1 video
                  </span>
                  <span className="text-xs text-zinc-500 mt-1">
                    JPG, PNG, WebP, GIF, MP4, WebM, MOV · Up to 250 MB per file
                  </span>
                </button>
              ) : (
                <div className="space-y-3">
                  {/* Live Media Preview */}
                  {activeFile && (
                    <div className="rounded-xl overflow-hidden bg-zinc-950 border border-zinc-200 max-h-60 flex items-center justify-center relative">
                      {mediaType === 'video' ? (
                        <video
                          key={activeFile.id}
                          src={activeFile.previewUrl}
                          controls
                          muted
                          playsInline
                          className="max-h-60 w-auto"
                        />
                      ) : (
                        <img
                          src={activeFile.previewUrl}
                          alt={activeFile.file.name}
                          className="max-h-60 w-auto object-contain"
                        />
                      )}
                      <div className="absolute bottom-2 left-2 px-2 py-1 rounded-md bg-black/70 text-white text-[11px] font-medium flex items-center gap-1.5 backdrop-blur-xs">
                        {mediaType === 'video' ? (
                          <Film className="w-3.5 h-3.5" />
                        ) : (
                          <ImagePlus className="w-3.5 h-3.5" />
                        )}
                        <span className="truncate max-w-[180px]">{activeFile.file.name}</span>
                        <span className="text-zinc-300 tabular-nums">
                          · {formatFileSize(activeFile.file.size)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Multi-Photo Strip (1–5) or Video Replacement Bar */}
                  {mediaType === 'image' ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-zinc-500">
                        <span className="font-medium text-zinc-700">
                          Selected Pictures ({selectedFiles.length}/{POST_LIMITS.MAX_PHOTOS_PER_POST})
                        </span>
                        <span>Up to 250 MB each</span>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {selectedFiles.map((item, idx) => (
                          <div
                            key={item.id}
                            className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all bg-zinc-100 ${
                              idx === activePreviewIdx
                                ? 'border-rose-600 shadow-xs'
                                : 'border-zinc-200 hover:border-zinc-400'
                            }`}
                          >
                            <button
                              type="button"
                              disabled={publishing}
                              onClick={() => setActivePreviewIdx(idx)}
                              className="w-full h-full block"
                            >
                              <img
                                src={item.previewUrl}
                                alt={`Photo ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            {!publishing && (
                              <button
                                type="button"
                                onClick={() => handleRemoveFile(idx)}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}

                        {selectedFiles.length < POST_LIMITS.MAX_PHOTOS_PER_POST && !publishing && (
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="aspect-square rounded-lg border-2 border-dashed border-zinc-300 hover:border-rose-500 bg-zinc-50 hover:bg-rose-50/40 text-zinc-500 hover:text-rose-600 flex flex-col items-center justify-center gap-0.5 transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                            <span className="text-[10px] font-semibold">Add</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200 text-xs">
                      <span className="text-zinc-700 font-medium truncate pr-2">
                        Video attached ({formatFileSize(selectedFiles[0].file.size)})
                      </span>
                      {!publishing && (
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(0)}
                          className="text-rose-600 hover:text-rose-700 font-semibold shrink-0 flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Replace</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="media-url-type" className="block text-xs font-semibold text-zinc-700 mb-1">
                  Media Type
                </label>
                <select
                  id="media-url-type"
                  disabled={publishing}
                  value={mediaType}
                  onChange={(e) => {
                    const nextType = e.target.value as MediaType;
                    setMediaType(nextType);
                    if (nextType === 'video') {
                      setUrlInputs((prev) => [prev[0] || '']);
                    }
                  }}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 bg-white focus:outline-none focus:border-rose-500"
                >
                  <option value="image">Photos (up to 5 Image URLs)</option>
                  <option value="video">Video Reel (MP4 / WebM URL)</option>
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-zinc-700">
                    {mediaType === 'video'
                      ? 'Direct Video URL'
                      : `Photo URLs (${urlInputs.length}/${POST_LIMITS.MAX_PHOTOS_PER_POST})`}
                  </label>
                  {mediaType === 'image' && urlInputs.length < POST_LIMITS.MAX_PHOTOS_PER_POST && (
                    <button
                      type="button"
                      onClick={handleAddUrlSlot}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Photo URL</span>
                    </button>
                  )}
                </div>

                {urlInputs.map((val, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="url"
                      value={val}
                      disabled={publishing}
                      onChange={(e) => handleUrlInputChange(idx, e.target.value)}
                      placeholder={
                        mediaType === 'video'
                          ? 'https://example.com/wedding-highlight.mp4'
                          : `https://example.com/wedding-photo-${idx + 1}.jpg`
                      }
                      className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500"
                    />
                    {mediaType === 'image' && urlInputs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveUrlSlot(idx)}
                        aria-label={`Remove URL ${idx + 1}`}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {activeUrlPreview && (
                <div className="rounded-xl overflow-hidden bg-zinc-950 border border-zinc-200 max-h-56 flex items-center justify-center">
                  {mediaType === 'video' ? (
                    <video
                      src={activeUrlPreview}
                      controls
                      muted
                      playsInline
                      className="max-h-56 w-auto"
                    />
                  ) : (
                    <img
                      src={activeUrlPreview}
                      alt="Post preview"
                      referrerPolicy="no-referrer"
                      className="max-h-56 w-auto object-contain"
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Upload Progress Bar */}
          {uploadProgress && (
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-zinc-700">
                <span>
                  {mediaType === 'video'
                    ? 'Uploading video...'
                    : uploadProgress.total === 1
                      ? 'Uploading photo...'
                      : `Uploading photos (${uploadProgress.completed}/${uploadProgress.total})...`}
                </span>
                <span className="tabular-nums flex items-center gap-2">
                  {uploadProgress.speedText && (
                    <span className="text-zinc-500 font-normal">
                      {uploadProgress.speedText}
                    </span>
                  )}
                  <span className="font-semibold text-rose-600">
                    {uploadProgress.percent}%
                  </span>
                </span>
              </div>
              <div className="h-2 w-full bg-zinc-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-600 transition-all duration-150"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Caption */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="post-caption-input" className="text-xs font-semibold text-zinc-700">
                Caption
              </label>
              <span className="text-[11px] text-zinc-400 tabular-nums">
                {caption.length}/{POST_LIMITS.CAPTION_MAX}
              </span>
            </div>
            <textarea
              id="post-caption-input"
              rows={2}
              disabled={publishing}
              maxLength={POST_LIMITS.CAPTION_MAX}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a story or credit for this photo or film..."
              className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={publishing}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-5 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 transition-colors"
            >
              {publishing ? 'Uploading & Publishing...' : 'Share Post'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
