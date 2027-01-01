import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import {
  ADMIN_EMAIL,
  ALLOWED_USER_LIMITS,
  type AllowedUser,
  type AllowedUserRole,
} from '../types/profile';

interface AdminPanelModalProps {
  open: boolean;
  allowedUsers: AllowedUser[];
  onClose: () => void;
  onAddUser: (input: {
    email: string;
    name: string;
    role: AllowedUserRole;
  }) => Promise<void>;
  onUpdateUser: (
    email: string,
    updates: { name?: string; role?: AllowedUserRole; active?: boolean }
  ) => Promise<void>;
  onRemoveUser: (email: string) => Promise<void>;
  onError: (msg: string) => void;
}

export function AdminPanelModal({
  open,
  allowedUsers,
  onClose,
  onAddUser,
  onUpdateUser,
  onRemoveUser,
  onError,
}: AdminPanelModalProps) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<AllowedUserRole>('viewer');
  const [submitting, setSubmitting] = useState(false);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setName('');
    setRole('viewer');
    setSubmitting(false);
    setBusyEmail(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    const cleanName = name.trim().slice(0, ALLOWED_USER_LIMITS.NAME_MAX);

    if (
      normalizedEmail.length < ALLOWED_USER_LIMITS.EMAIL_MIN ||
      normalizedEmail.length > ALLOWED_USER_LIMITS.EMAIL_MAX ||
      !ALLOWED_USER_LIMITS.EMAIL_PATTERN.test(normalizedEmail)
    ) {
      onError('Please enter a valid email address.');
      return;
    }

    if (normalizedEmail === ADMIN_EMAIL) {
      onError(`${ADMIN_EMAIL} is already the permanent primary admin.`);
      return;
    }

    if (allowedUsers.some((u) => u.email === normalizedEmail)) {
      onError('This email is already in the selected login list.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddUser({
        email: normalizedEmail,
        name: cleanName,
        role,
      });
      setEmail('');
      setName('');
      setRole('viewer');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to add user.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (user: AllowedUser) => {
    setBusyEmail(user.email);
    try {
      await onUpdateUser(user.email, { active: !user.active });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update access status.');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleSwitchRole = async (user: AllowedUser) => {
    setBusyEmail(user.email);
    try {
      const nextRole: AllowedUserRole = user.role === 'editor' ? 'viewer' : 'editor';
      await onUpdateUser(user.email, { role: nextRole });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusyEmail(null);
    }
  };

  const handleRemove = async (userEmail: string) => {
    setBusyEmail(userEmail);
    try {
      await onRemoveUser(userEmail);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to remove user.');
    } finally {
      setBusyEmail(null);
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
        aria-labelledby="admin-panel-title"
        className="bg-white rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col border border-zinc-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-rose-600" />
            <h2 id="admin-panel-title" className="font-semibold text-base text-zinc-900">
              Admin Panel — Login Access
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin panel"
            className="text-zinc-400 hover:text-zinc-700 p-1.5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto">
          {/* Primary Admin Summary */}
          <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-1">
            <p className="text-xs font-semibold text-zinc-500">Primary Admin ID</p>
            <p className="text-sm font-semibold text-zinc-900">{ADMIN_EMAIL}</p>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Only your Admin ID and active people selected below are permitted to sign in with Google.
            </p>
          </div>

          {/* Add Selected Person Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <h3 className="text-xs font-semibold text-zinc-700">
              Allow a Person to Sign In
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="email"
                required
                maxLength={ALLOWED_USER_LIMITS.EMAIL_MAX}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="person@gmail.com"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500"
              />
              <input
                type="text"
                maxLength={ALLOWED_USER_LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Name (optional)"
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-zinc-300 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AllowedUserRole)}
                aria-label="Login access role"
                className="flex-1 px-3.5 py-2 text-sm rounded-xl border border-zinc-300 bg-white focus:outline-none focus:border-rose-500"
              >
                <option value="viewer">Viewer — Allowed to log in &amp; view</option>
                <option value="editor">Editor — Allowed to log in &amp; add/remove posts</option>
              </select>

              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                <span>{submitting ? 'Adding...' : 'Allow Login'}</span>
              </button>
            </div>
          </form>

          {/* Selected People List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-zinc-700">
                Selected People ({allowedUsers.length})
              </h3>
            </div>

            {allowedUsers.length === 0 ? (
              <div className="border border-dashed border-zinc-200 rounded-xl p-6 text-center">
                <p className="text-sm font-medium text-zinc-700">No additional users selected</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Currently only your Admin ID ({ADMIN_EMAIL}) can sign in.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
                {allowedUsers.map((person) => {
                  const isBusy = busyEmail === person.email;
                  return (
                    <div
                      key={person.email}
                      className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 truncate">
                          {person.name ? `${person.name} · ${person.email}` : person.email}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {person.role === 'editor' ? 'Editor (Add/Remove Posts)' : 'Viewer (Read-Only)'}
                          {' · '}
                          <span className={person.active ? 'text-emerald-700 font-medium' : 'text-zinc-400'}>
                            {person.active ? 'Active' : 'Paused'}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSwitchRole(person)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {person.role === 'editor' ? 'Make Viewer' : 'Make Editor'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleActive(person)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                        >
                          {person.active ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRemove(person.email)}
                          title="Remove login access"
                          aria-label={`Remove ${person.email}`}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
