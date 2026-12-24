import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { WAGE_SCHEDULE_REGISTRY } from '../../data/rmgReference';
import { buildCsvDocument } from '../../services/adminAuthHelpers';
import {
  deleteCompanyAdmin,
  deletePlatformHoliday,
  fetchAppSettings,
  fetchCompaniesAdmin,
  fetchDesignationsAdmin,
  fetchGradesAdmin,
  fetchPlatformHolidays,
  saveAppSetting,
  updateGradeAdmin,
  upsertCompanyAdmin,
  upsertDesignationAdmin,
  upsertPlatformHoliday,
} from '../../services/adminService';
import type {
  AdminGradeRecord,
  AppSettingKey,
  AppSettingRecord,
  PlatformDesignation,
  PlatformHoliday,
  PlatformHolidayType,
} from '../../types/admin';
import type { Company } from '../../types/rmg';

type RmgTab = 'companies' | 'designations' | 'grades' | 'policies' | 'holidays';

export const AdminRmgPayrollPage: React.FC<{ initialTab?: RmgTab }> = ({ initialTab = 'companies' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const { email: adminEmail, adminRole } = useAdminAuth();

  const [tab, setTab] = useState<RmgTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyForm, setCompanyForm] = useState({ name: '', branches: '', min_wage_grade: 'Grade 4' });

  const [designations, setDesignations] = useState<PlatformDesignation[]>([]);
  const [desForm, setDesForm] = useState({
    designation_code: '',
    label_en: '',
    label_bn: '',
    default_grade_id: 'grade-4',
    employment_category: 'worker' as 'worker' | 'employee',
    category_en: '',
    category_bn: '',
  });

  const [grades, setGrades] = useState<AdminGradeRecord[]>([]);
  const [editingGrade, setEditingGrade] = useState<AdminGradeRecord | null>(null);
  const [gradeReason, setGradeReason] = useState('');

  const [holidays, setHolidays] = useState<PlatformHoliday[]>([]);
  const [holForm, setHolForm] = useState({
    holiday_date: '',
    name_en: '',
    name_bn: '',
    holiday_type: 'government_holiday' as PlatformHolidayType,
    is_paid: true,
    source_ref: '',
  });

  const [policySettings, setPolicySettings] = useState<Record<string, AppSettingRecord>>({});
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'company' | 'holiday'; id: string; label: string } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadTab = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    if (tab === 'companies') {
      const res = await fetchCompaniesAdmin();
      if (res.ok && res.data) setCompanies(res.data);
      else setErrorMsg(res.message ?? 'Failed to load companies.');
    } else if (tab === 'designations') {
      const res = await fetchDesignationsAdmin();
      if (res.ok && res.data) setDesignations(res.data);
      else setErrorMsg(res.message ?? 'Failed to load designations (Migration 018 required).');
    } else if (tab === 'grades') {
      const res = await fetchGradesAdmin();
      if (res.ok && res.data) setGrades(res.data);
      else setErrorMsg(res.message ?? 'Failed to load wage grades.');
    } else if (tab === 'holidays') {
      const res = await fetchPlatformHolidays();
      if (res.ok && res.data) setHolidays(res.data);
      else setErrorMsg(res.message ?? 'Failed to load holiday calendar (Migration 018 required).');
    } else if (tab === 'policies') {
      const res = await fetchAppSettings();
      if (res.ok && res.data) {
        const m: Record<string, AppSettingRecord> = {};
        for (const r of res.data) m[r.setting_key] = r;
        setPolicySettings(m);
      } else setErrorMsg(res.message ?? 'Failed to load default policies (Migration 018 required).');
    }
    setLoading(false);
  }, [tab]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  const meta = { adminEmail: adminEmail ?? '', adminRole: adminRole ?? '' };

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.name.trim()) return;
    const res = await upsertCompanyAdmin(
      {
        name: companyForm.name,
        branches: companyForm.branches.split(',').map((b) => b.trim()).filter(Boolean),
        min_wage_grade: companyForm.min_wage_grade,
      },
      meta
    );
    if (res.ok) {
      setCompanyForm({ name: '', branches: '', min_wage_grade: 'Grade 4' });
      toast.success(isBn ? 'কারখানা যোগ হয়েছে' : 'Company added.');
      void loadTab();
    } else toast.error(res.message ?? 'Failed to add company.');
  };

  const handleAddDesignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desForm.designation_code.trim() || !desForm.label_en.trim()) return;
    const res = await upsertDesignationAdmin({ ...desForm, is_active: true }, meta);
    if (res.ok) {
      setDesForm({
        designation_code: '',
        label_en: '',
        label_bn: '',
        default_grade_id: 'grade-4',
        employment_category: 'worker',
        category_en: '',
        category_bn: '',
      });
      toast.success(isBn ? 'পদবি সংরক্ষিত হয়েছে' : 'Designation added.');
      void loadTab();
    } else toast.error(res.message ?? 'Failed to save designation.');
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrade || !gradeReason.trim()) return;
    const original = grades.find((g) => g.id === editingGrade.id);
    if (!original) return;
    const res = await updateGradeAdmin(editingGrade, original, { ...meta, reason: gradeReason });
    if (res.ok) {
      toast.success(isBn ? 'রেফারেন্স গ্রেড আপডেট হয়েছে' : 'Reference grade updated.');
      setEditingGrade(null);
      setGradeReason('');
      void loadTab();
    } else toast.error(res.message ?? 'Failed to update grade.');
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holForm.holiday_date || !holForm.name_en.trim()) return;
    const res = await upsertPlatformHoliday(
      {
        ...holForm,
        effective_year: Number(holForm.holiday_date.slice(0, 4)),
        is_active: true,
      },
      meta
    );
    if (res.ok) {
      setHolForm({
        holiday_date: '',
        name_en: '',
        name_bn: '',
        holiday_type: 'government_holiday',
        is_paid: true,
        source_ref: '',
      });
      toast.success(isBn ? 'ছুটির দিন যোগ হয়েছে' : 'Holiday added to calendar.');
      void loadTab();
    } else toast.error(res.message ?? 'Failed to save holiday.');
  };

  const handleExportHolidays = () => {
    const csv = buildCsvDocument(
      ['Date', 'Name (EN)', 'Name (BN)', 'Type', 'Paid', 'Source'],
      holidays.map((h) => [h.holiday_date, h.name_en, h.name_bn, h.holiday_type, h.is_paid, h.source_ref])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `betonhisab-holidays-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSavePolicyGroup = async (key: AppSettingKey, nextValue: Record<string, unknown>) => {
    const res = await saveAppSetting({
      settingKey: key,
      value: nextValue,
      isPublic: false,
      previousValue: policySettings[key]?.value ?? null,
      ...meta,
    });
    if (res.ok && res.data) {
      setPolicySettings((prev) => ({ ...prev, [key]: res.data! }));
      toast.success(isBn ? 'ডিফল্ট নীতিমালা সংরক্ষিত' : 'Default policy saved.');
    } else toast.error(res.message ?? 'Failed to save policy.');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res =
      deleteTarget.kind === 'company'
        ? await deleteCompanyAdmin(deleteTarget.id, meta)
        : await deletePlatformHoliday(deleteTarget.id, meta);
    setDeleteTarget(null);
    if (res.ok) {
      toast.success(isBn ? 'মুছে ফেলা হয়েছে' : 'Entry deleted.');
      void loadTab();
    } else toast.error(res.message ?? 'Delete failed.');
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isBn ? 'RMG, বেতন ও রেফারেন্স ডেটা' : 'RMG, Wage & Reference Data'}
        description={
          isBn
            ? 'রেফারেন্স পরিবর্তন করলে কখনোই ব্যবহারকারীর পুরনো সেভ করা বেতন বা ওটি স্ন্যাপশট স্বয়ংক্রিয়ভাবে পরিবর্তিত হবে না।'
            : 'Reference updates never silently rewrite users’ historical compensation versions, OT snapshots, or locked PaySlips.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadTab()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#2C313B] bg-[#15181D] px-4 py-2 text-sm font-semibold text-white hover:border-[#FF303B]/50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title={isBn ? 'তথ্য লোড সতর্কতা' : 'Notice'} message={errorMsg} />}

      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#101216] border border-[#242830] w-fit">
        {([
          { id: 'companies', label: isBn ? 'কারখানা ও শাখা' : 'Companies' },
          { id: 'designations', label: isBn ? 'পদবি' : 'Designations' },
          { id: 'grades', label: isBn ? 'গ্রেড ও মজুরি' : 'Grades & Wages' },
          { id: 'policies', label: isBn ? 'হাজিরা / ওটি / ছুটি' : 'Work & OT Rules' },
          { id: 'holidays', label: isBn ? 'ছুটির ক্যালেন্ডার' : 'Holidays' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === item.id ? 'bg-[#FF303B] text-white' : 'text-[#A7ADB7] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <AdminCard><AdminLoadingRows rows={5} /></AdminCard>
      ) : tab === 'companies' ? (
        <div className="space-y-5">
          <AdminCard title={isBn ? 'নতুন কারখানা যোগ করুন' : 'Add Reference Company'}>
            <form onSubmit={handleAddCompany} className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input className="admin-input" placeholder={isBn ? 'কারখানার নাম' : 'Company name'} value={companyForm.name} onChange={(e) => setCompanyForm((p) => ({ ...p, name: e.target.value }))} />
              <input className="admin-input md:col-span-2" placeholder={isBn ? 'শাখাসমূহ (কমা দিয়ে)' : 'Branches (comma separated)'} value={companyForm.branches} onChange={(e) => setCompanyForm((p) => ({ ...p, branches: e.target.value }))} />
              <button type="submit" className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <Plus className="h-4 w-4" />
                <span>{isBn ? 'যোগ করুন' : 'Add Company'}</span>
              </button>
            </form>
          </AdminCard>
          <AdminCard title={`${isBn ? 'সংরক্ষিত কারখানা' : 'Companies'} (${companies.length})`}>
            <div className="divide-y divide-[#242830]">
              {companies.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{c.name}</p>
                    <p className="text-xs text-[#767D89] truncate">{c.branches.join(' · ') || '—'} · {c.min_wage_grade}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: 'company', id: c.id, label: c.name })}
                    className="rounded-lg p-2 text-[#A7ADB7] hover:bg-[#FF303B]/15 hover:text-[#FF303B]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </AdminCard>
        </div>
      ) : tab === 'designations' ? (
        <div className="space-y-5">
          <AdminCard title={isBn ? 'নতুন পদবি যোগ করুন' : 'Add Designation'}>
            <form onSubmit={handleAddDesignation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input className="admin-input" placeholder="code (e.g. helper)" value={desForm.designation_code} onChange={(e) => setDesForm((p) => ({ ...p, designation_code: e.target.value }))} />
              <input className="admin-input" placeholder="Label (EN)" value={desForm.label_en} onChange={(e) => setDesForm((p) => ({ ...p, label_en: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={desForm.label_bn} onChange={(e) => setDesForm((p) => ({ ...p, label_bn: e.target.value }))} />
              <button type="submit" className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <Plus className="h-4 w-4" />
                <span>{isBn ? 'সংরক্ষণ' : 'Save'}</span>
              </button>
            </form>
          </AdminCard>
          <AdminCard title={`${isBn ? 'পদবি তালিকা' : 'Designations'} (${designations.length})`}>
            {designations.length === 0 ? (
              <AdminEmptyState
                icon={<Plus className="h-5 w-5" />}
                title={isBn ? 'কোনো কাস্টম পদবি নেই' : 'No custom designations stored'}
                description={isBn ? 'উপরে ফর্ম থেকে পদবি যোগ করুন অথবা অ্যাপের বিল্ট-ইন তালিকা ব্যবহৃত হবে।' : 'Built-in RMG designations remain active in the app until custom records are added here.'}
              />
            ) : (
              <div className="divide-y divide-[#242830]">
                {designations.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <p className="font-semibold text-white">{d.label_en} {d.label_bn ? `· ${d.label_bn}` : ''}</p>
                      <p className="text-xs text-[#767D89]">{d.designation_code} · {d.employment_category} · {d.default_grade_id}</p>
                    </div>
                    <span className={`text-xs font-semibold ${d.is_active ? 'text-[#22C55E]' : 'text-[#767D89]'}`}>
                      {d.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'grades' ? (
        <div className="space-y-5">
          <AdminCard title={isBn ? 'গেজেট ও শিডিউল রেজিস্ট্রি (Read-only Reference)' : 'Statutory Wage Schedule Registry'}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {WAGE_SCHEDULE_REGISTRY.map((sch) => (
                <div key={sch.id} className="rounded-xl border border-[#242830] bg-[#101216] p-4 text-xs space-y-1">
                  <p className="text-sm font-semibold text-white">{sch.id} ({sch.year})</p>
                  <p className="text-[#A7ADB7]">Status: {sch.legal_status} · Category: {sch.employment_category}</p>
                  <p className="text-[#767D89]">Effective: {sch.effective_from || 'Pending / Draft'}</p>
                </div>
              ))}
            </div>
          </AdminCard>

          <AdminCard title={`${isBn ? 'ডাটাবেস গ্রেড তালিকা' : 'Database Wage Grades'} (${grades.length})`}>
            <div className="overflow-x-auto admin-scroll-area -mx-5 px-5">
              <table className="w-full min-w-[700px] text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#242830] text-xs font-semibold text-[#767D89]">
                    <th className="py-2.5 pr-4">Schedule</th>
                    <th className="py-2.5 pr-4">Grade</th>
                    <th className="py-2.5 pr-4 text-right">Basic</th>
                    <th className="py-2.5 pr-4 text-right">House Rent</th>
                    <th className="py-2.5 pr-4 text-right">Med/Conv/Food</th>
                    <th className="py-2.5 pr-4 text-right">OT/hr</th>
                    <th className="py-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E222A] tabular-nums">
                  {grades.map((g) => (
                    <tr key={g.id} className="hover:bg-[#1A1E25]/50">
                      <td className="py-2.5 pr-4 text-xs text-[#A7ADB7]">{g.schedule_id}</td>
                      <td className="py-2.5 pr-4 font-semibold text-white">{g.grade_code}</td>
                      <td className="py-2.5 pr-4 text-right text-white">৳{Number(g.basic_wage).toLocaleString()}</td>
                      <td className="py-2.5 pr-4 text-right text-[#A7ADB7]">৳{Number(g.house_rent).toLocaleString()}</td>
                      <td className="py-2.5 pr-4 text-right text-[#A7ADB7]">৳{Number(g.medical) + Number(g.conveyance) + Number(g.food)}</td>
                      <td className="py-2.5 pr-4 text-right text-[#FF303B] font-semibold">৳{g.default_ot_rate}</td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGrade({ ...g });
                            setGradeReason('');
                          }}
                          className="rounded-lg border border-[#2C313B] px-2.5 py-1 text-xs font-semibold text-white hover:border-[#FF303B]/50"
                        >
                          {isBn ? 'সম্পাদনা' : 'Edit'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AdminCard>

          {editingGrade && (
            <AdminCard title={`Edit Reference: ${editingGrade.schedule_id} / ${editingGrade.grade_code}`}>
              <form onSubmit={handleSaveGrade} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <input className="admin-input" value={editingGrade.grade_name} onChange={(e) => setEditingGrade({ ...editingGrade, grade_name: e.target.value })} placeholder="Grade Name (EN)" />
                <input type="number" className="admin-input" value={editingGrade.basic_wage} onChange={(e) => setEditingGrade({ ...editingGrade, basic_wage: Number(e.target.value) })} placeholder="Basic" />
                <input type="number" className="admin-input" value={editingGrade.house_rent} onChange={(e) => setEditingGrade({ ...editingGrade, house_rent: Number(e.target.value) })} placeholder="House Rent" />
                <input className="admin-input" value={gradeReason} onChange={(e) => setGradeReason(e.target.value)} placeholder="Audit reason (required)" />
                <div className="sm:col-span-2 lg:col-span-4 flex gap-2 justify-end">
                  <button type="button" onClick={() => setEditingGrade(null)} className="rounded-xl border border-[#2C313B] px-4 py-2 text-xs font-semibold text-white">Cancel</button>
                  <button type="submit" disabled={!gradeReason.trim()} className="admin-primary-btn rounded-xl px-4 py-2 text-xs font-bold">Save Reference</button>
                </div>
              </form>
            </AdminCard>
          )}
        </div>
      ) : tab === 'policies' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {(['attendance_defaults', 'overtime_defaults', 'leave_defaults'] as AppSettingKey[]).map((key) => {
            const val = policySettings[key]?.value ?? {};
            return (
              <PolicyEditorCard
                key={key}
                settingKey={key}
                title={
                  key === 'attendance_defaults'
                    ? isBn ? 'হাজিরা ডিফল্ট' : 'Attendance Defaults'
                    : key === 'overtime_defaults'
                      ? isBn ? 'ওভারটাইম ডিফল্ট' : 'Overtime Defaults'
                      : isBn ? 'ছুটির ডিফল্ট' : 'Leave Defaults'
                }
                initial={val}
                onSave={(next) => void handleSavePolicyGroup(key, next)}
              />
            );
          })}
        </div>
      ) : (
        <div className="space-y-5">
          <AdminCard
            title={isBn ? 'ছুটির দিন যোগ করুন' : 'Add Platform Holiday'}
            right={
              holidays.length > 0 ? (
                <button
                  type="button"
                  onClick={handleExportHolidays}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C313B] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#FF303B]/50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              ) : undefined
            }
          >
            <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input type="date" className="admin-input" value={holForm.holiday_date} onChange={(e) => setHolForm((p) => ({ ...p, holiday_date: e.target.value }))} />
              <input className="admin-input" placeholder="Holiday Name (EN)" value={holForm.name_en} onChange={(e) => setHolForm((p) => ({ ...p, name_en: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={holForm.name_bn} onChange={(e) => setHolForm((p) => ({ ...p, name_bn: e.target.value }))} />
              <select className="admin-input" value={holForm.holiday_type} onChange={(e) => setHolForm((p) => ({ ...p, holiday_type: e.target.value as PlatformHolidayType }))}>
                <option value="government_holiday">Government</option>
                <option value="festival_holiday">Festival</option>
                <option value="factory_declared_holiday">Factory</option>
                <option value="alternative_holiday">Alternative</option>
              </select>
              <button type="submit" className="admin-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold">
                <Plus className="h-4 w-4" />
                <span>{isBn ? 'যোগ' : 'Add'}</span>
              </button>
            </form>
          </AdminCard>

          <AdminCard title={`${isBn ? 'ক্যালেন্ডার তালিকা' : 'Holiday Calendar'} (${holidays.length})`}>
            {holidays.length === 0 ? (
              <AdminEmptyState
                icon={<Plus className="h-5 w-5" />}
                title={isBn ? 'কোনো ছুটি যোগ করা হয়নি' : 'No platform holidays yet'}
                description={isBn ? 'সরকারি ও উৎসব ছুটির রেফারেন্স দিন এখানে যোগ করুন।' : 'Add government or festival holiday references here.'}
              />
            ) : (
              <div className="divide-y divide-[#242830]">
                {holidays.map((h) => (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <p className="font-semibold text-white">{h.name_en} {h.name_bn ? `· ${h.name_bn}` : ''}</p>
                      <p className="text-xs text-[#767D89] tabular-nums">{h.holiday_date} · {h.holiday_type} · {h.is_paid ? 'Paid' : 'Unpaid'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'holiday', id: h.id, label: h.name_en })}
                      className="rounded-lg p-2 text-[#A7ADB7] hover:bg-[#FF303B]/15 hover:text-[#FF303B]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      )}

      <AdminConfirmDialog
        open={Boolean(deleteTarget)}
        title={isBn ? 'মুছে ফেলার নিশ্চিতকরণ' : 'Confirm Deletion'}
        description={`Delete "${deleteTarget?.label}" from platform reference data? Existing user history will not be modified.`}
        confirmLabel={isBn ? 'মুছুন' : 'Delete'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

const PolicyEditorCard: React.FC<{
  settingKey: AppSettingKey;
  title: string;
  initial: Record<string, unknown>;
  onSave: (next: Record<string, unknown>) => void;
}> = ({ title, initial, onSave }) => {
  const [text, setText] = useState(JSON.stringify(initial, null, 2));
  useEffect(() => {
    setText(JSON.stringify(initial, null, 2));
  }, [initial]);

  const handleSave = () => {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      onSave(parsed);
    } catch {
      toast.error('Invalid JSON configuration.');
    }
  };

  return (
    <AdminCard title={title}>
      <textarea
        rows={9}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="admin-input font-mono text-xs resize-none"
      />
      <button
        type="button"
        onClick={handleSave}
        className="mt-3 admin-primary-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
      >
        <Save className="h-3.5 w-3.5" />
        <span>Save</span>
      </button>
    </AdminCard>
  );
};
