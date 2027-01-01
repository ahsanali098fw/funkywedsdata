import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  ADMIN_EMAIL,
  CANONICAL_PROFILE_ID,
  POST_LIMITS,
  PROFILE_LIMITS,
  type AllowedUser,
  type AllowedUserRole,
  type MediaFilter,
  type MediaType,
  type PostItem,
  type ProfileData,
} from './types/profile';
import {
  copyTextToClipboard,
  deleteServerMediaFiles,
  getShareableProfileUrl,
  STARTER_SHOWCASE_POSTS,
} from './utils/media';
import { Header } from './components/Header';
import { ProfileHeader } from './components/ProfileHeader';
import { MediaGrid } from './components/MediaGrid';
import { EditProfileModal } from './components/EditProfileModal';
import { UploadMediaModal } from './components/UploadMediaModal';
import { LightboxModal } from './components/LightboxModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { Toast } from './components/Toast';

const DEFAULT_PUBLIC_PROFILE: ProfileData = {
  uid: CANONICAL_PROFILE_ID,
  displayName: 'FunkyWeds',
  username: 'funkyweds',
  bio: 'One Stop Solution — Capturing timeless wedding stories, films & celebrations.',
  avatarUrl: '',
};

const STARTER_PREVIEW_POSTS: PostItem[] = STARTER_SHOWCASE_POSTS.map((item, idx) => ({
  id: `sample-${idx + 1}`,
  ownerUid: CANONICAL_PROFILE_ID,
  ...item,
}));

function isSharedLinkInUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'public' || params.has('profile');
}

export default function App() {
  const isSharedLink = useMemo(() => isSharedLinkInUrl(), []);

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [approvedRole, setApprovedRole] = useState<AllowedUserRole | null>(null);

  const [isVisitorPreview, setIsVisitorPreview] = useState<boolean>(isSharedLink);

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileExistsInDb, setProfileExistsInDb] = useState(false);
  const [profileData, setProfileData] = useState<ProfileData>(DEFAULT_PUBLIC_PROFILE);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [allowedUsers, setAllowedUsers] = useState<AllowedUser[]>([]);
  const [seedingSamples, setSeedingSamples] = useState(false);

  const [currentFilter, setCurrentFilter] = useState<MediaFilter>('all');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [lightboxPostId, setLightboxPostId] = useState<string | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error'; visible: boolean }>({
    message: '',
    type: 'success',
    visible: false,
  });
  const toastTimerRef = useRef<number | null>(null);
  const signInInFlightRef = useRef(false);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type, visible: true });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3600);
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (!user) {
        setApprovedRole(null);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const isAdmin = Boolean(
    currentUser &&
      currentUser.emailVerified &&
      currentUser.email?.toLowerCase() === ADMIN_EMAIL
  );

  // Enforce Login Allowlist for non-admin users in real time
  useEffect(() => {
    if (!authReady || !currentUser || isAdmin) return;

    const userEmail = currentUser.email?.trim().toLowerCase();
    if (!userEmail || !currentUser.emailVerified) {
      setApprovedRole(null);
      if (!signInInFlightRef.current) {
        void signOutUser();
      }
      return;
    }

    const allowDocPath = `allowed_users/${userEmail}`;
    const allowDocRef = doc(db, 'allowed_users', userEmail);

    const unsubscribe = onSnapshot(
      allowDocRef,
      (snap) => {
        if (!snap.exists()) {
          setApprovedRole(null);
          if (!signInInFlightRef.current) {
            void signOutUser().then(() => {
              showToast(
                'Login restricted: Only accounts selected by the FunkyWeds admin can sign in.',
                'error'
              );
            });
          }
          return;
        }
        const data = snap.data();
        if (data.active !== true) {
          setApprovedRole(null);
          if (!signInInFlightRef.current) {
            void signOutUser().then(() => {
              showToast('Your login access is currently paused by the admin.', 'error');
            });
          }
          return;
        }
        setApprovedRole(data.role === 'editor' ? 'editor' : 'viewer');
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, allowDocPath);
      }
    );

    return unsubscribe;
  }, [authReady, currentUser, isAdmin, showToast]);

  // Subscribe to Admin Panel allowlist (Admin only)
  useEffect(() => {
    if (!authReady || !isAdmin || isSharedLink) {
      setAllowedUsers([]);
      return;
    }

    const allowListPath = 'allowed_users';
    const allowQuery = query(
      collection(db, 'allowed_users'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      allowQuery,
      (snapshot) => {
        const list: AllowedUser[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          let createdAtMs = Date.now();
          if (data.createdAt instanceof Timestamp) {
            createdAtMs = data.createdAt.toMillis();
          }
          return {
            email: String(data.email || docSnap.id),
            name: String(data.name || ''),
            role: data.role === 'editor' ? 'editor' : 'viewer',
            active: Boolean(data.active),
            addedBy: String(data.addedBy || ''),
            createdAtMs,
          };
        });
        setAllowedUsers(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, allowListPath);
      }
    );

    return unsubscribe;
  }, [authReady, isAdmin, isSharedLink]);

  // Admin-only profile & admin panel permissions; approved editors can manage posts
  const canEditProfile = Boolean(isAdmin && !isSharedLink && !isVisitorPreview);
  const canManagePosts = Boolean(
    !isSharedLink && !isVisitorPreview && (isAdmin || approvedRole === 'editor')
  );

  // Close privileged modals automatically if permissions drop
  useEffect(() => {
    if (!canEditProfile) {
      setEditModalOpen(false);
      setAdminPanelOpen(false);
    }
    if (!canManagePosts) {
      setUploadModalOpen(false);
    }
  }, [canEditProfile, canManagePosts]);

  // Initialize canonical profile doc once when verified Admin signs in on the main app
  useEffect(() => {
    if (!authReady || !isAdmin || !currentUser || isSharedLink) return;

    let cancelled = false;
    const ensureAdminProfile = async () => {
      const profilePath = `profiles/${CANONICAL_PROFILE_ID}`;
      const profileRef = doc(db, 'profiles', CANONICAL_PROFILE_ID);
      try {
        const snap = await getDoc(profileRef);
        if (!snap.exists() && !cancelled) {
          await setDoc(profileRef, {
            uid: currentUser.uid,
            displayName: 'FunkyWeds',
            username: 'funkyweds',
            bio: 'One Stop Solution — Capturing timeless wedding stories, films & celebrations.',
            avatarUrl: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, profilePath);
      }
    };

    void ensureAdminProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, isAdmin, currentUser, isSharedLink]);

  // Subscribe to the canonical FunkyWeds profile and its posts
  useEffect(() => {
    if (!authReady) return;

    setLoadingProfile(true);

    const profilePath = `profiles/${CANONICAL_PROFILE_ID}`;
    const profileRef = doc(db, 'profiles', CANONICAL_PROFILE_ID);

    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setProfileData({
            uid: String(data.uid || CANONICAL_PROFILE_ID),
            displayName: String(data.displayName || 'FunkyWeds'),
            username: String(data.username || 'funkyweds'),
            bio: String(data.bio || ''),
            avatarUrl: String(data.avatarUrl || ''),
          });
          setProfileExistsInDb(true);
        } else {
          setProfileData(DEFAULT_PUBLIC_PROFILE);
          setProfileExistsInDb(false);
        }
        setLoadingProfile(false);
      },
      (err) => {
        setLoadingProfile(false);
        handleFirestoreError(err, OperationType.GET, profilePath);
      }
    );

    const postsPath = `profiles/${CANONICAL_PROFILE_ID}/posts`;
    const postsQuery = query(
      collection(db, 'profiles', CANONICAL_PROFILE_ID, 'posts'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );

    const unsubPosts = onSnapshot(
      postsQuery,
      (snapshot) => {
        const loaded: PostItem[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          let createdAtMs = Date.now();
          if (data.createdAt instanceof Timestamp) {
            createdAtMs = data.createdAt.toMillis();
          } else if (typeof data.createdAt === 'number') {
            createdAtMs = data.createdAt;
          }
          let pinnedAtMs = 0;
          if (data.pinnedAt instanceof Timestamp) {
            pinnedAtMs = data.pinnedAt.toMillis();
          } else if (typeof data.pinnedAt === 'number') {
            pinnedAtMs = data.pinnedAt;
          }
          const rawUrls = Array.isArray(data.mediaUrls)
            ? data.mediaUrls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            : [];
          const primaryUrl = String(data.mediaUrl || rawUrls[0] || '');
          const mediaUrls = rawUrls.length > 0 ? rawUrls : primaryUrl ? [primaryUrl] : [];
          return {
            id: docSnap.id,
            ownerUid: String(data.ownerUid || CANONICAL_PROFILE_ID),
            type: data.type === 'video' ? 'video' : 'image',
            mediaUrl: primaryUrl,
            mediaUrls,
            caption: String(data.caption || ''),
            pinned: Boolean(data.pinned),
            pinnedAtMs,
            createdAtMs,
          };
        });
        loaded.sort((a, b) => {
          const aPinned = Boolean(a.pinned);
          const bPinned = Boolean(b.pinned);
          if (aPinned !== bPinned) return aPinned ? -1 : 1;
          if (aPinned && bPinned) {
            const pinDiff = (b.pinnedAtMs || 0) - (a.pinnedAtMs || 0);
            if (pinDiff !== 0) return pinDiff;
          }
          return b.createdAtMs - a.createdAtMs;
        });
        setPosts(loaded);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, postsPath);
      }
    );

    return () => {
      unsubProfile();
      unsubPosts();
    };
  }, [authReady]);

  const displayedPosts = useMemo(() => {
    if (!profileExistsInDb && posts.length === 0 && !canManagePosts) {
      return STARTER_PREVIEW_POSTS;
    }
    return posts;
  }, [profileExistsInDb, posts, canManagePosts]);

  const filteredPosts = useMemo(() => {
    if (currentFilter === 'all') return displayedPosts;
    return displayedPosts.filter((p) => p.type === currentFilter);
  }, [displayedPosts, currentFilter]);

  const pinnedCount = useMemo(
    () => posts.filter((p) => p.pinned).length,
    [posts]
  );

  const lightboxPost = useMemo(
    () => (lightboxPostId ? filteredPosts.find((p) => p.id === lightboxPostId) || null : null),
    [lightboxPostId, filteredPosts]
  );

  const photoCount = useMemo(
    () => displayedPosts.filter((p) => p.type === 'image').length,
    [displayedPosts]
  );
  const videoCount = useMemo(
    () => displayedPosts.filter((p) => p.type === 'video').length,
    [displayedPosts]
  );

  const handleSignIn = async () => {
    if (isSharedLink) return;
    setAuthBusy(true);
    signInInFlightRef.current = true;
    try {
      const user = await signInWithGoogle();
      const userEmail = user.email?.trim().toLowerCase() || '';

      if (user.emailVerified && userEmail === ADMIN_EMAIL) {
        setIsVisitorPreview(false);
        showToast('Signed in as Admin. You have full access.');
        return;
      }

      if (!user.emailVerified || !userEmail) {
        await signOutUser();
        showToast('Sign-in denied: A verified email address is required.', 'error');
        return;
      }

      const allowPath = `allowed_users/${userEmail}`;
      try {
        const allowSnap = await getDoc(doc(db, 'allowed_users', userEmail));
        if (!allowSnap.exists() || allowSnap.data().active !== true) {
          await signOutUser();
          showToast(
            'Access denied: Your email is not selected in the Admin Panel.',
            'error'
          );
          return;
        }
        const role = allowSnap.data().role === 'editor' ? 'editor' : 'viewer';
        setApprovedRole(role);
        showToast(
          role === 'editor'
            ? 'Signed in as approved Editor.'
            : 'Signed in as approved Viewer.'
        );
      } catch (err) {
        await signOutUser();
        handleFirestoreError(err, OperationType.GET, allowPath);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      showToast(msg, 'error');
    } finally {
      signInInFlightRef.current = false;
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setApprovedRole(null);
      setIsVisitorPreview(false);
      showToast('Signed out.');
    } catch {
      showToast('Unable to sign out right now.', 'error');
    }
  };

  const handleShareProfile = async () => {
    const shareUrl = getShareableProfileUrl();
    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      showToast('Public link copied. Bio and posts are read-only for visitors.');
    } else {
      showToast('Unable to copy link automatically.', 'error');
    }
  };

  const handleSaveProfile = async (updates: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
  }) => {
    if (!canEditProfile || !currentUser) return;
    const profilePath = `profiles/${CANONICAL_PROFILE_ID}`;
    const cleanDisplayName = updates.displayName.slice(0, PROFILE_LIMITS.DISPLAY_NAME_MAX);
    const cleanUsername = updates.username.slice(0, PROFILE_LIMITS.USERNAME_MAX);
    const cleanBio = updates.bio.slice(0, PROFILE_LIMITS.BIO_MAX);

    try {
      if (profileExistsInDb) {
        await updateDoc(doc(db, 'profiles', CANONICAL_PROFILE_ID), {
          displayName: cleanDisplayName,
          username: cleanUsername,
          bio: cleanBio,
          avatarUrl: updates.avatarUrl,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'profiles', CANONICAL_PROFILE_ID), {
          uid: currentUser.uid,
          displayName: cleanDisplayName,
          username: cleanUsername,
          bio: cleanBio,
          avatarUrl: updates.avatarUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      showToast('Profile updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, profilePath);
    }
  };

  const handlePublishPost = async (post: {
    type: MediaType;
    mediaUrl: string;
    mediaUrls: string[];
    caption: string;
  }) => {
    if (!canManagePosts || !currentUser) return;
    const postsPath = `profiles/${CANONICAL_PROFILE_ID}/posts`;
    const urls = post.mediaUrls.length > 0 ? post.mediaUrls : [post.mediaUrl];
    try {
      await addDoc(collection(db, 'profiles', CANONICAL_PROFILE_ID, 'posts'), {
        ownerUid: currentUser.uid,
        type: post.type,
        mediaUrl: urls[0],
        mediaUrls: urls,
        caption: post.caption,
        createdAt: serverTimestamp(),
      });
      showToast('Post published to your showcase.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, postsPath);
    }
  };

  const handleLoadSamplePosts = async () => {
    if (!canManagePosts || !currentUser) return;
    setSeedingSamples(true);
    const postsPath = `profiles/${CANONICAL_PROFILE_ID}/posts`;
    try {
      const batch = writeBatch(db);
      for (const sample of STARTER_SHOWCASE_POSTS) {
        const postRef = doc(collection(db, 'profiles', CANONICAL_PROFILE_ID, 'posts'));
        batch.set(postRef, {
          ownerUid: currentUser.uid,
          type: sample.type,
          mediaUrl: sample.mediaUrl,
          mediaUrls: sample.mediaUrls,
          caption: sample.caption,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      showToast('Sample portfolio posts added.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, postsPath);
    } finally {
      setSeedingSamples(false);
    }
  };

  const handleTogglePin = async (post: PostItem) => {
    if (!canManagePosts) return;
    if (!post.pinned && pinnedCount >= POST_LIMITS.MAX_PINNED_POSTS) {
      showToast(
        `You can pin up to ${POST_LIMITS.MAX_PINNED_POSTS} posts. Unpin one first to pin another.`,
        'error'
      );
      return;
    }

    const postPath = `profiles/${CANONICAL_PROFILE_ID}/posts/${post.id}`;
    try {
      await updateDoc(doc(db, 'profiles', CANONICAL_PROFILE_ID, 'posts', post.id), {
        pinned: !post.pinned,
        pinnedAt: !post.pinned ? serverTimestamp() : null,
      });
      showToast(!post.pinned ? 'Post pinned to top of showcase.' : 'Post unpinned.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, postPath);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!canManagePosts) return;
    const postPath = `profiles/${CANONICAL_PROFILE_ID}/posts/${postId}`;
    const targetPost = posts.find((p) => p.id === postId);
    try {
      await deleteDoc(doc(db, 'profiles', CANONICAL_PROFILE_ID, 'posts', postId));
      if (targetPost && currentUser) {
        const urlsToDelete = targetPost.mediaUrls?.length
          ? targetPost.mediaUrls
          : [targetPost.mediaUrl];
        const token = await currentUser.getIdToken();
        void deleteServerMediaFiles(urlsToDelete, token);
      }
      showToast('Post removed.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, postPath);
    }
  };

  const handleAddAllowedUser = async (input: {
    email: string;
    name: string;
    role: AllowedUserRole;
  }) => {
    if (!canEditProfile || !currentUser) return;
    const docPath = `allowed_users/${input.email}`;
    try {
      await setDoc(doc(db, 'allowed_users', input.email), {
        email: input.email,
        name: input.name,
        role: input.role,
        active: true,
        addedBy: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`${input.email} can now sign in.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, docPath);
    }
  };

  const handleUpdateAllowedUser = async (
    email: string,
    updates: { name?: string; role?: AllowedUserRole; active?: boolean }
  ) => {
    if (!canEditProfile) return;
    const docPath = `allowed_users/${email}`;
    try {
      await updateDoc(doc(db, 'allowed_users', email), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      showToast('Login permission updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleRemoveAllowedUser = async (email: string) => {
    if (!canEditProfile) return;
    const docPath = `allowed_users/${email}`;
    try {
      await deleteDoc(doc(db, 'allowed_users', email));
      showToast(`Removed ${email} from login access.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 font-sans antialiased flex flex-col selection:bg-rose-600 selection:text-white">
      <Header
        onBrandClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        isSharedLink={isSharedLink}
        isSignedIn={Boolean(currentUser)}
        isAdmin={isAdmin}
        isVisitorPreview={isVisitorPreview}
        canEdit={canManagePosts}
        authBusy={authBusy}
        onOpenUpload={() => setUploadModalOpen(true)}
        onExitPreview={() => setIsVisitorPreview(false)}
        onShareProfile={handleShareProfile}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />

      {/* Visitor Preview Banner (Admin testing read-only public mode on main URL) */}
      {!isSharedLink && isAdmin && isVisitorPreview && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
          <div className="max-w-[960px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-amber-950">
            <span>
              <strong>Visitor Preview Active:</strong> Bio, admin panel, upload, and delete controls are hidden just like on your shared public link.
            </span>
            <button
              type="button"
              onClick={() => setIsVisitorPreview(false)}
              className="font-semibold underline hover:text-amber-800 whitespace-nowrap shrink-0"
            >
              Exit Preview
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      {loadingProfile ? (
        <main className="max-w-[960px] w-full mx-auto px-4 sm:px-6 py-12 flex-1">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-8 animate-pulse">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-zinc-200 shrink-0" />
            <div className="flex-1 space-y-4 w-full">
              <div className="h-6 bg-zinc-200 rounded w-48 mx-auto sm:mx-0" />
              <div className="flex justify-center sm:justify-start gap-6">
                <div className="h-4 bg-zinc-200 rounded w-20" />
                <div className="h-4 bg-zinc-200 rounded w-20" />
                <div className="h-4 bg-zinc-200 rounded w-20" />
              </div>
              <div className="h-4 bg-zinc-200 rounded w-3/4 mx-auto sm:mx-0" />
              <div className="h-4 bg-zinc-200 rounded w-1/2 mx-auto sm:mx-0" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-5 mt-12">
            <div className="aspect-square bg-zinc-200 rounded-xl" />
            <div className="aspect-square bg-zinc-200 rounded-xl" />
            <div className="aspect-square bg-zinc-200 rounded-xl" />
          </div>
        </main>
      ) : (
        <main className="max-w-[960px] w-full mx-auto px-3 sm:px-6 pt-8 sm:pt-10 pb-16 flex-1">
          <ProfileHeader
            profile={profileData}
            totalPosts={displayedPosts.length}
            photoCount={photoCount}
            videoCount={videoCount}
            canEditProfile={canEditProfile}
            canManagePosts={canManagePosts}
            isAdmin={isAdmin}
            isSharedLink={isSharedLink}
            isVisitorPreview={isVisitorPreview}
            allowedCount={allowedUsers.length}
            onEditProfile={() => setEditModalOpen(true)}
            onAddPost={() => setUploadModalOpen(true)}
            onOpenAdminPanel={() => setAdminPanelOpen(true)}
            onShareProfile={handleShareProfile}
            onTogglePreview={() => setIsVisitorPreview((v) => !v)}
            onSignOut={handleSignOut}
          />

          <MediaGrid
            posts={filteredPosts}
            totalCount={displayedPosts.length}
            pinnedCount={pinnedCount}
            currentFilter={currentFilter}
            onFilterChange={setCurrentFilter}
            onSelectPost={(post) => setLightboxPostId(post.id)}
            canEdit={canManagePosts}
            onOpenUpload={() => setUploadModalOpen(true)}
            onTogglePin={handleTogglePin}
            onDeletePost={handleDeletePost}
            onLoadSamplePosts={handleLoadSamplePosts}
            seedingSamples={seedingSamples}
          />
        </main>
      )}

      {/* Admin-Only Modals */}
      {canEditProfile && (
        <>
          <EditProfileModal
            open={editModalOpen}
            profile={profileData}
            onClose={() => setEditModalOpen(false)}
            onSave={handleSaveProfile}
            onError={(msg) => showToast(msg, 'error')}
          />

          <AdminPanelModal
            open={adminPanelOpen}
            allowedUsers={allowedUsers}
            onClose={() => setAdminPanelOpen(false)}
            onAddUser={handleAddAllowedUser}
            onUpdateUser={handleUpdateAllowedUser}
            onRemoveUser={handleRemoveAllowedUser}
            onError={(msg) => showToast(msg, 'error')}
          />
        </>
      )}

      {/* Admin / Approved Editor Upload Modal */}
      {canManagePosts && (
        <UploadMediaModal
          open={uploadModalOpen}
          onClose={() => setUploadModalOpen(false)}
          onPublish={handlePublishPost}
          onError={(msg) => showToast(msg, 'error')}
        />
      )}

      {/* Lightbox Viewer (Admin + Visitors) */}
      <LightboxModal
        post={lightboxPost}
        posts={filteredPosts}
        profile={profileData}
        canEdit={canManagePosts}
        pinnedCount={pinnedCount}
        onClose={() => setLightboxPostId(null)}
        onNavigate={(post) => setLightboxPostId(post.id)}
        onTogglePin={handleTogglePin}
        onDelete={handleDeletePost}
        onShareProfile={handleShareProfile}
      />

      <Toast message={toast.message} type={toast.type} visible={toast.visible} />
    </div>
  );
}
