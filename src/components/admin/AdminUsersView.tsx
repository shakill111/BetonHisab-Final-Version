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
          <h2 className="text-lg font-semibold text-slate-100">User Directory</h2>
          <p className="text-xs text-slate-400 tabular-nums">
            Showing {paginated.items.length} of {paginated.filteredCount} matching accounts
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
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
            className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#111827] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#111827]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-400">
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
            <tbody className="divide-y divide-slate-800/80">
              {paginated.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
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
                    <tr key={row.id} className="hover:bg-slate-800/35 transition-colors">
                      <td className="px-4 py-3 font-medium text-slate-100">
                        <div>{row.full_name}</div>
                        {row.branch && (
                          <div className="text-xs text-slate-400">{row.branch}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{row.email}</td>
                      <td className="px-4 py-3 text-slate-300">{companyLabel}</td>
                      <td className="px-4 py-3 text-slate-300">{gradeLabel}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium capitalize ${
                            row.role === 'admin'
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {row.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300 tabular-nums whitespace-nowrap">
                        {row.join_date}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                            row.is_banned
                              ? 'bg-red-500/15 text-red-300'
                              : 'bg-emerald-500/15 text-emerald-300'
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
                            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              row.is_banned
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                                : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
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
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40"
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
          <span className="tabular-nums">
            Page {paginated.currentPage} of {paginated.totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={paginated.currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Previous</span>
            </button>
            <button
              type="button"
              disabled={paginated.currentPage >= paginated.totalPages}
              onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111827] p-6 shadow-2xl">
            <h3 id="delete-user-dialog-title" className="text-base font-semibold text-slate-100">
              Delete User Account?
            </h3>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              This will permanently remove <strong className="text-slate-200">{confirmDeleteUser.full_name}</strong> ({confirmDeleteUser.email}) from the directory.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="min-h-[40px] rounded-xl border border-slate-700 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                className="min-h-[40px] rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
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
