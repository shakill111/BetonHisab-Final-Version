import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useApp } from '../../context/AppContext';
import type { ManagedUserRecord } from '../../types/rmg';
import { filterAndPaginateUsers } from '../../utils/adminAnalytics';

const PAGE_SIZE = 5;

export const AdminUsersView: React.FC = () => {
  const { user: currentUser, managedUsers, companies, grades, toggleUserBan, deleteManagedUser } =
    useApp();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<ManagedUserRecord | null>(null);

  const companyNameMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c.name])),
    [companies]
  );
  const gradeNameMap = useMemo(
    () => new Map(grades.map((g) => [g.id, g.grade_name])),
    [grades]
  );

  const paginated = useMemo(
    () => filterAndPaginateUsers(managedUsers, query, page, PAGE_SIZE),
    [managedUsers, page, query]
  );

  const handleToggleBan = async (target: ManagedUserRecord) => {
    if (target.id === currentUser?.id || target.role === 'admin') {
      toast.error('Admin accounts cannot be suspended here.');
      return;
    }
    await toggleUserBan(target.id);
    toast.success(
      target.is_banned ? `${target.full_name} unbanned.` : `${target.full_name} banned.`
    );
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDeleteUser) return;
    const target = confirmDeleteUser;
    setConfirmDeleteUser(null);
    await deleteManagedUser(target.id);
    toast.success(`Removed ${target.full_name}.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)]">User Directory</h2>
          <p className="text-xs text-[var(--text-muted)] tabular-nums">
            Showing {paginated.items.length} of {paginated.filteredCount} matching accounts
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, email, branch..."
            aria-label="Search users by name or email"
            className="app-input pl-10 pr-4"
          />
        </div>
      </div>

      <div className="glossy-card overflow-hidden rounded-3xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-2)] text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <th className="px-4 py-3.5">Name</th>
                <th className="px-4 py-3.5">Email</th>
                <th className="px-4 py-3.5">Company</th>
                <th className="px-4 py-3.5">Grade</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Join Date</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {paginated.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-[var(--text-muted)]">
                    No users match your search query.
                  </td>
                </tr>
              ) : (
                paginated.items.map((row) => {
                  const companyLabel = row.company_id
                    ? companyNameMap.get(row.company_id) ?? 'Unassigned'
                    : 'Platform HQ';
                  const gradeLabel = row.grade_id
                    ? gradeNameMap.get(row.grade_id) ?? 'Custom'
                    : '—';
                  const isSelfOrAdmin = row.id === currentUser?.id || row.role === 'admin';

                  return (
                    <tr key={row.id} className="hover:bg-[var(--bg-surface-2)]/65 transition-colors">
                      <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                        <div>{row.full_name}</div>
                        {row.branch && (
                          <div className="text-xs font-normal text-[var(--text-muted)]">{row.branch}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{row.email}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{companyLabel}</td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">{gradeLabel}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-lg px-2 py-0.5 text-xs font-bold capitalize ${
                            row.role === 'admin'
                              ? 'bg-[#090D0A] text-[#B8FF35] dark:bg-[#B8FF35]/18 dark:text-[#B8FF35]'
                              : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {row.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {row.join_date}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold ${
                            row.is_banned
                              ? 'bg-[#FF4545]/15 text-[#FF4545]'
                              : 'bg-[#B8FF35]/20 text-accent-neon'
                          }`}
                        >
                          {row.is_banned ? 'Banned' : 'Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isSelfOrAdmin}
                            onClick={() => handleToggleBan(row)}
                            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              row.is_banned
                                ? 'border-[#75E900]/45 bg-[#B8FF35]/16 text-accent-neon hover:bg-[#B8FF35]/26'
                                : 'border-[#FF8A24]/45 bg-[#FF8A24]/12 text-[#C85A00] dark:text-[#FF8A24] hover:bg-[#FF8A24]/22'
                            }`}
                          >
                            {row.is_banned ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Unban</span>
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Ban</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSelfOrAdmin}
                            onClick={() => setConfirmDeleteUser(row)}
                            aria-label={`Delete ${row.full_name}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-[#FF4545]/35 bg-[#FF4545]/10 px-2.5 text-xs font-bold text-[#FF4545] hover:bg-[#FF4545]/20 disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)]">
          <span className="tabular-nums font-medium">
            Page {paginated.currentPage} of {paginated.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={paginated.currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="glossy-subcard inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 font-semibold text-[var(--text-primary)] hover:border-[#75E900]/50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={paginated.currentPage >= paginated.totalPages}
              onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
              className="glossy-subcard inline-flex min-h-[34px] items-center gap-1 rounded-xl px-2.5 font-semibold text-[var(--text-primary)] hover:border-[#75E900]/50 disabled:opacity-40"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* In-App Delete Confirmation Dialog */}
      {confirmDeleteUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090D0A]/70 px-4 backdrop-blur-xs"
        >
          <div className="glossy-card w-full max-w-sm rounded-3xl p-6 shadow-2xl">
            <h3 id="delete-user-dialog-title" className="text-base font-bold text-[var(--text-primary)]">
              Delete User Account?
            </h3>
            <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">
              This will permanently remove{' '}
              <strong className="text-[var(--text-primary)]">{confirmDeleteUser.full_name}</strong> (
              {confirmDeleteUser.email}) from the directory.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="glossy-subcard min-h-[42px] rounded-2xl px-4 text-xs font-bold text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                className="liquid-red-btn min-h-[42px] rounded-2xl px-4 text-xs font-bold"
              >
                Delete User
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
