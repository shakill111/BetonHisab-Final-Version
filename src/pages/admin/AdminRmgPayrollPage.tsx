import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarDays,
  Clock,
  Database,
  Download,
  History,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Trash2,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';
import { ModernSelect } from '../../components/ModernSelect';
import { AdminHistoryDrawer } from '../../components/admin/AdminHistoryDrawer';
import {
  AdminCard,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorBanner,
  AdminLoadingRows,
  AdminPageHeader,
  AdminTabs,
  AdminToggle,
} from '../../components/admin/AdminUI';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  cloneSettingDefaults,
  FACTORY_SETTING_DEFAULTS,
  settingsEqualToDefault,
} from '../../data/adminDefaults';
import { WAGE_SCHEDULE_REGISTRY } from '../../data/rmgReference';
import { buildCsvDocument } from '../../services/adminAuthHelpers';
import {
  deleteCompanyAdmin,
  deleteDesignationAdmin,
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
  AdminAuditLog,
  AdminGradeRecord,
  AppSettingKey,
  AppSettingRecord,
  PlatformDesignation,
  PlatformHoliday,
  PlatformHolidayType,
} from '../../types/admin';
import type { Company } from '../../types/rmg';

type RmgTab = 'companies' | 'designations' | 'grades' | 'policies' | 'holidays';

const RMG_TAB_ROUTES: Record<RmgTab, string> = {
  companies: '/admin/rmg/companies',
  designations: '/admin/rmg/designations',
  grades: '/admin/rmg/grades',
  policies: '/admin/rmg/policies',
  holidays: '/admin/rmg/holidays',
};

const GRADE_OPTIONS = ['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7'];
const GRADE_ID_OPTIONS = ['grade-1', 'grade-2', 'grade-3', 'grade-4', 'grade-5', 'grade-6', 'grade-7'];

type RmgHistoryMode =
  | null
  | { kind: 'companies' }
  | { kind: 'company'; id: string; label: string }
  | { kind: 'designations' }
  | { kind: 'designation'; id: string; label: string }
  | { kind: 'grades' }
  | { kind: 'grade'; id: string; label: string }
  | { kind: 'holidays' }
  | { kind: 'holiday'; id: string; label: string }
  | { kind: 'policy'; key: AppSettingKey; label: string };

export const AdminRmgPayrollPage: React.FC<{ initialTab?: RmgTab }> = ({ initialTab = 'companies' }) => {
  const { i18n } = useTranslation();
  const isBn = i18n.language === 'bn';
  const location = useLocation();
  const navigate = useNavigate();
  const { email: adminEmail, adminRole, can } = useAdminAuth();
  const canManageRef = can('manage_reference_data');

  const [tab, setTab] = useState<RmgTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [companyForm, setCompanyForm] = useState<{
    id?: string;
    name: string;
    branches: string;
    min_wage_grade: string;
  }>({ name: '', branches: '', min_wage_grade: 'Grade 4' });

  const [designations, setDesignations] = useState<PlatformDesignation[]>([]);
  const [desForm, setDesForm] = useState<{
    id?: string;
    designation_code: string;
    label_en: string;
    label_bn: string;
    default_grade_id: string;
    employment_category: 'worker' | 'employee';
    category_en: string;
    category_bn: string;
    is_active: boolean;
  }>({
    designation_code: '',
    label_en: '',
    label_bn: '',
    default_grade_id: 'grade-4',
    employment_category: 'worker',
    category_en: '',
    category_bn: '',
    is_active: true,
  });

  const [grades, setGrades] = useState<AdminGradeRecord[]>([]);
  const [editingGrade, setEditingGrade] = useState<AdminGradeRecord | null>(null);
  const [gradeReason, setGradeReason] = useState('');

  const [holidays, setHolidays] = useState<PlatformHoliday[]>([]);
  const [holidayYearFilter, setHolidayYearFilter] = useState('all');
  const [holForm, setHolForm] = useState<{
    id?: string;
    holiday_date: string;
    name_en: string;
    name_bn: string;
    holiday_type: PlatformHolidayType;
    is_paid: boolean;
    source_ref: string;
  }>({
    holiday_date: '',
    name_en: '',
    name_bn: '',
    holiday_type: 'government_holiday',
    is_paid: true,
    source_ref: '',
  });

  const [policySettings, setPolicySettings] = useState<Record<string, AppSettingRecord>>({});
  const [historyMode, setHistoryMode] = useState<RmgHistoryMode>(null);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const [resetPolicyTarget, setResetPolicyTarget] = useState<{ key: AppSettingKey; label: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'company' | 'designation' | 'holiday';
    id: string;
    label: string;
  } | null>(null);

  const companyFormRef = useRef<HTMLDivElement>(null);
  const desFormRef = useRef<HTMLDivElement>(null);
  const gradeFormRef = useRef<HTMLDivElement>(null);
  const holFormRef = useRef<HTMLDivElement>(null);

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

  const resetCompanyForm = () => setCompanyForm({ name: '', branches: '', min_wage_grade: 'Grade 4' });

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyForm.name.trim()) return;
    setBusy(true);
    const res = await upsertCompanyAdmin(
      {
        id: companyForm.id,
        name: companyForm.name,
        branches: companyForm.branches.split(',').map((b) => b.trim()).filter(Boolean),
        min_wage_grade: companyForm.min_wage_grade,
      },
      meta
    );
    setBusy(false);
    if (res.ok) {
      resetCompanyForm();
      toast.success(
        companyForm.id
          ? isBn ? 'কারখানা আপডেট হয়েছে' : 'Company updated.'
          : isBn ? 'কারখানা যোগ হয়েছে' : 'Company added.'
      );
      void loadTab();
    } else toast.error(res.message ?? 'Failed to save company.');
  };

  const resetDesForm = () =>
    setDesForm({
      designation_code: '',
      label_en: '',
      label_bn: '',
      default_grade_id: 'grade-4',
      employment_category: 'worker',
      category_en: '',
      category_bn: '',
      is_active: true,
    });

  const handleSaveDesignation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!desForm.designation_code.trim() || !desForm.label_en.trim()) return;
    setBusy(true);
    const res = await upsertDesignationAdmin(desForm, meta);
    setBusy(false);
    if (res.ok) {
      resetDesForm();
      toast.success(
        desForm.id
          ? isBn ? 'পদবি আপডেট হয়েছে' : 'Designation updated.'
          : isBn ? 'পদবি সংরক্ষিত হয়েছে' : 'Designation added.'
      );
      void loadTab();
    } else toast.error(res.message ?? 'Failed to save designation.');
  };

  const desToggleSeqRef = useRef<Record<string, number>>({});
  const confirmedDesActiveRef = useRef<Record<string, boolean>>({});

  const handleToggleDesignation = async (d: PlatformDesignation, nextActive: boolean) => {
    if (!(d.id in confirmedDesActiveRef.current)) {
      confirmedDesActiveRef.current[d.id] = d.is_active;
    }
    const seq = (desToggleSeqRef.current[d.id] ?? 0) + 1;
    desToggleSeqRef.current[d.id] = seq;
    // Flip immediately for zero-lag response, then sync or roll back cleanly.
    setDesignations((prev) =>
      prev.map((item) => (item.id === d.id ? { ...item, is_active: nextActive } : item))
    );

    const res = await upsertDesignationAdmin(
      {
        id: d.id,
        designation_code: d.designation_code,
        label_en: d.label_en,
        label_bn: d.label_bn,
        default_grade_id: d.default_grade_id,
        employment_category: d.employment_category,
        category_en: d.category_en,
        category_bn: d.category_bn,
        is_active: nextActive,
      },
      meta
    );
    if (res.ok) {
      confirmedDesActiveRef.current[d.id] = nextActive;
      if (desToggleSeqRef.current[d.id] === seq) {
        toast.success(isBn ? 'পদবির স্ট্যাটাস আপডেট হয়েছে' : 'Designation status updated.');
      }
    } else {
      if (desToggleSeqRef.current[d.id] === seq) {
        const rollback = confirmedDesActiveRef.current[d.id];
        setDesignations((prev) =>
          prev.map((item) => (item.id === d.id ? { ...item, is_active: rollback } : item))
        );
      }
      toast.error(res.message ?? 'Failed to update designation.');
    }
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGrade || !gradeReason.trim()) return;
    if (Number(editingGrade.basic_wage) <= 0) {
      toast.error(isBn ? 'মূল মজুরি (Basic Wage) অবশ্যই ০ এর বেশি হতে হবে।' : 'Basic Wage must be greater than 0.');
      return;
    }
    const original = grades.find((g) => g.id === editingGrade.id);
    if (!original) return;
    setBusy(true);
    const res = await updateGradeAdmin(editingGrade, original, { ...meta, reason: gradeReason });
    setBusy(false);
    if (res.ok) {
      toast.success(isBn ? 'রেফারেন্স গ্রেড আপডেট হয়েছে' : 'Reference grade updated.');
      setEditingGrade(null);
      setGradeReason('');
      void loadTab();
    } else toast.error(res.message ?? 'Failed to update grade.');
  };

  const resetHolForm = () =>
    setHolForm({
      holiday_date: '',
      name_en: '',
      name_bn: '',
      holiday_type: 'government_holiday',
      is_paid: true,
      source_ref: '',
    });

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holForm.holiday_date || !holForm.name_en.trim()) return;
    setBusy(true);
    const res = await upsertPlatformHoliday(
      {
        id: holForm.id,
        holiday_date: holForm.holiday_date,
        name_en: holForm.name_en,
        name_bn: holForm.name_bn,
        holiday_type: holForm.holiday_type,
        is_paid: holForm.is_paid,
        source_ref: holForm.source_ref,
        effective_year: Number(holForm.holiday_date.slice(0, 4)),
        is_active: true,
      },
      meta
    );
    setBusy(false);
    if (res.ok) {
      resetHolForm();
      toast.success(
        holForm.id
          ? isBn ? 'ছুটির দিন আপডেট হয়েছে' : 'Holiday updated.'
          : isBn ? 'ছুটির দিন যোগ হয়েছে' : 'Holiday added to calendar.'
      );
      void loadTab();
    } else toast.error(res.message ?? 'Failed to save holiday.');
  };

  const holidayYears = Array.from(new Set(holidays.map((h) => String(h.effective_year || h.holiday_date.slice(0, 4))))).sort();
  const visibleHolidays =
    holidayYearFilter === 'all'
      ? holidays
      : holidays.filter((h) => String(h.effective_year || h.holiday_date.slice(0, 4)) === holidayYearFilter);

  const handleExportHolidays = () => {
    const csv = buildCsvDocument(
      ['Date', 'Name (EN)', 'Name (BN)', 'Type', 'Paid', 'Source'],
      visibleHolidays.map((h) => [h.holiday_date, h.name_en, h.name_bn, h.holiday_type, h.is_paid, h.source_ref])
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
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
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'ডিফল্ট নীতিমালা সংরক্ষিত' : 'Default policy saved.');
    } else toast.error(res.message ?? 'Failed to save policy.');
  };

  const handleResetPolicyDefault = async (key: AppSettingKey): Promise<boolean> => {
    const defaults = cloneSettingDefaults(key);
    setBusy(true);
    const res = await saveAppSetting({
      settingKey: key,
      value: defaults,
      isPublic: false,
      previousValue: policySettings[key]?.value ?? null,
      ...meta,
      actionOverride: `setting_reset_default:${key}`,
      reason: isBn ? 'নীতিমালা মূল ডিফল্টে রিসেট করা হয়েছে' : 'Reset policy to factory defaults',
    });
    setBusy(false);
    setResetPolicyTarget(null);
    if (res.ok && res.data) {
      setPolicySettings((prev) => ({ ...prev, [key]: res.data! }));
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'নীতিমালা মূল ডিফল্টে রিসেট হয়েছে।' : 'Policy reset to factory defaults.');
      return true;
    }
    toast.error(res.message ?? 'Failed to reset policy.');
    return false;
  };

  const handleRestoreFromHistory = async (log: AdminAuditLog): Promise<boolean> => {
    if (!historyMode) return false;
    const isDeleted = log.action.toLowerCase().includes('deleted');
    const rawSnapshot = (isDeleted ? log.previous_value : log.new_value) as Record<string, unknown> | null;
    if (!rawSnapshot || typeof rawSnapshot !== 'object') {
      toast.error(isBn ? 'এই ভার্সনে রিস্টোর করার মতো ডেটা নেই।' : 'This revision has no restorable snapshot.');
      return false;
    }
    const reason = `${isDeleted ? 'Recreated' : 'Restored'} from ${new Date(log.created_at).toLocaleString()}`;

    if (historyMode.kind === 'policy') {
      setBusy(true);
      const res = await saveAppSetting({
        settingKey: historyMode.key,
        value: rawSnapshot,
        isPublic: false,
        previousValue: policySettings[historyMode.key]?.value ?? null,
        ...meta,
        actionOverride: `setting_restored:${historyMode.key}`,
        reason,
      });
      setBusy(false);
      if (res.ok && res.data) {
        setPolicySettings((prev) => ({ ...prev, [historyMode.key]: res.data! }));
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'নীতিমালা রিস্টোর হয়েছে।' : 'Policy revision restored.');
        return true;
      }
      toast.error(res.message ?? 'Failed to restore policy.');
      return false;
    }

    if (historyMode.kind === 'companies' || historyMode.kind === 'company') {
      const existing = !isDeleted && companies.some((c) => c.id === log.target_id);
      const branches = Array.isArray(rawSnapshot.branches)
        ? rawSnapshot.branches.map((b) => String(b))
        : [];
      setBusy(true);
      const res = await upsertCompanyAdmin(
        {
          id: existing ? log.target_id : undefined,
          name: String(rawSnapshot.name ?? ''),
          branches,
          min_wage_grade: String(rawSnapshot.min_wage_grade ?? 'Grade 4'),
        },
        { ...meta, actionOverride: 'company_restored', reason }
      );
      setBusy(false);
      if (res.ok) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'কারখানা রিস্টোর হয়েছে।' : 'Company restored.');
        void loadTab();
        return true;
      }
      toast.error(res.message ?? 'Failed to restore company.');
      return false;
    }

    if (historyMode.kind === 'designations' || historyMode.kind === 'designation') {
      const existing = !isDeleted && designations.some((d) => d.id === log.target_id);
      setBusy(true);
      const res = await upsertDesignationAdmin(
        {
          id: existing ? log.target_id : undefined,
          designation_code: String(rawSnapshot.designation_code ?? ''),
          label_en: String(rawSnapshot.label_en ?? ''),
          label_bn: String(rawSnapshot.label_bn ?? ''),
          default_grade_id: String(rawSnapshot.default_grade_id ?? 'grade-4'),
          employment_category: rawSnapshot.employment_category === 'employee' ? 'employee' : 'worker',
          category_en: String(rawSnapshot.category_en ?? ''),
          category_bn: String(rawSnapshot.category_bn ?? ''),
          is_active: rawSnapshot.is_active !== false,
        },
        { ...meta, actionOverride: 'designation_restored', reason }
      );
      setBusy(false);
      if (res.ok) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'পদবি রিস্টোর হয়েছে।' : 'Designation restored.');
        void loadTab();
        return true;
      }
      toast.error(res.message ?? 'Failed to restore designation.');
      return false;
    }

    if (historyMode.kind === 'grades' || historyMode.kind === 'grade') {
      const current = grades.find((g) => g.id === log.target_id);
      if (!current) {
        toast.error(isBn ? 'এই গ্রেডটি বর্তমানে পাওয়া যায়নি।' : 'Grade record not found.');
        return false;
      }
      const basicWage = Number(rawSnapshot.basic_wage);
      if (!Number.isFinite(basicWage) || basicWage <= 0) {
        toast.error(isBn ? 'এই ভার্সনে বৈধ basic_wage নেই।' : 'Snapshot missing valid basic_wage.');
        return false;
      }
      setBusy(true);
      const res = await updateGradeAdmin(
        {
          id: current.id,
          grade_name: String(rawSnapshot.grade_name ?? current.grade_name),
          grade_name_bn: String(rawSnapshot.grade_name_bn ?? current.grade_name_bn),
          basic_wage: basicWage,
          house_rent: Number(rawSnapshot.house_rent ?? current.house_rent),
          medical: Number(rawSnapshot.medical ?? current.medical),
          conveyance: Number(rawSnapshot.conveyance ?? current.conveyance),
          food: Number(rawSnapshot.food ?? current.food),
        },
        current,
        { ...meta, actionOverride: 'grade_reference_restored', reason }
      );
      setBusy(false);
      if (res.ok) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'গ্রেড রিস্টোর হয়েছে।' : 'Grade reference restored.');
        void loadTab();
        return true;
      }
      toast.error(res.message ?? 'Failed to restore grade.');
      return false;
    }

    if (historyMode.kind === 'holidays' || historyMode.kind === 'holiday') {
      const existing = !isDeleted && holidays.some((h) => h.id === log.target_id);
      const hDate = String(rawSnapshot.holiday_date ?? '');
      if (!hDate) {
        toast.error(isBn ? 'এই ভার্সনে ছুটির তারিখ নেই।' : 'Snapshot missing holiday_date.');
        return false;
      }
      setBusy(true);
      const res = await upsertPlatformHoliday(
        {
          id: existing ? log.target_id : undefined,
          holiday_date: hDate,
          name_en: String(rawSnapshot.name_en ?? ''),
          name_bn: String(rawSnapshot.name_bn ?? ''),
          holiday_type: String(rawSnapshot.holiday_type ?? 'government_holiday') as PlatformHolidayType,
          is_paid: rawSnapshot.is_paid !== false,
          effective_year: Number(rawSnapshot.effective_year) || Number(hDate.slice(0, 4)),
          source_ref: String(rawSnapshot.source_ref ?? ''),
          is_active: rawSnapshot.is_active !== false,
        },
        { ...meta, actionOverride: 'holiday_restored', reason }
      );
      setBusy(false);
      if (res.ok) {
        setHistoryRefreshKey((k) => k + 1);
        toast.success(isBn ? 'ছুটির দিন রিস্টোর হয়েছে।' : 'Holiday restored.');
        void loadTab();
        return true;
      }
      toast.error(res.message ?? 'Failed to restore holiday.');
      return false;
    }

    return false;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    const res =
      deleteTarget.kind === 'company'
        ? await deleteCompanyAdmin(deleteTarget.id, meta)
        : deleteTarget.kind === 'designation'
          ? await deleteDesignationAdmin(deleteTarget.id, meta)
          : await deletePlatformHoliday(deleteTarget.id, meta);
    setBusy(false);
    setDeleteTarget(null);
    if (res.ok) {
      setHistoryRefreshKey((k) => k + 1);
      toast.success(isBn ? 'মুছে ফেলা হয়েছে' : 'Entry deleted.');
      void loadTab();
    } else toast.error(res.message ?? 'Delete failed.');
  };

  const liveGross = editingGrade
    ? Number(editingGrade.basic_wage || 0) +
      Number(editingGrade.house_rent || 0) +
      Number(editingGrade.medical || 0) +
      Number(editingGrade.conveyance || 0) +
      Number(editingGrade.food || 0)
    : 0;
  const liveOtRate = editingGrade ? Math.round(((Number(editingGrade.basic_wage || 0) / 208) * 2) * 100) / 100 : 0;

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={isBn ? 'RMG, বেতন ও রেফারেন্স ডেটা' : 'RMG, Wage & Reference Data'}
        icon={<Wallet className="h-4.5 w-4.5" />}
        iconAccent="green"
        description={
          isBn
            ? 'রেফারেন্স পরিবর্তন করলে কখনোই ব্যবহারকারীর পুরনো সেভ করা বেতন বা ওটি স্ন্যাপশট স্বয়ংক্রিয়ভাবে পরিবর্তিত হবে না।'
            : 'Reference updates never silently rewrite users’ historical compensation versions, OT snapshots, or locked PaySlips.'
        }
        actions={
          <button
            type="button"
            onClick={() => void loadTab()}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isBn ? 'রিফ্রেশ' : 'Refresh'}</span>
          </button>
        }
      />

      {errorMsg && <AdminErrorBanner variant="warning" title={isBn ? 'তথ্য লোড সতর্কতা' : 'Notice'} message={errorMsg} />}

      <AdminTabs
        items={[
          { key: 'companies', label: isBn ? 'কারখানা ও শাখা' : 'Companies', count: tab === 'companies' ? companies.length : undefined, icon: <Building2 className="h-3.5 w-3.5" /> },
          { key: 'designations', label: isBn ? 'পদবি' : 'Designations', count: tab === 'designations' ? designations.length : undefined, icon: <Briefcase className="h-3.5 w-3.5" /> },
          { key: 'grades', label: isBn ? 'গ্রেড ও মজুরি' : 'Grades & Wages', count: tab === 'grades' ? grades.length : undefined, icon: <Wallet className="h-3.5 w-3.5" /> },
          { key: 'policies', label: isBn ? 'হাজিরা / ওটি / ছুটি' : 'Work & OT Rules', icon: <Clock className="h-3.5 w-3.5" /> },
          { key: 'holidays', label: isBn ? 'ছুটির ক্যালেন্ডার' : 'Holidays', count: tab === 'holidays' ? holidays.length : undefined, icon: <CalendarDays className="h-3.5 w-3.5" /> },
        ]}
        activeKey={tab}
        onChange={(k) => {
          const nextTab = k as RmgTab;
          const targetPath = RMG_TAB_ROUTES[nextTab];
          if (targetPath !== location.pathname) {
            navigate(targetPath);
          } else {
            setTab(nextTab);
          }
        }}
      />

      {loading ? (
        <AdminCard><AdminLoadingRows rows={5} /></AdminCard>
      ) : tab === 'companies' ? (
        <div className="space-y-4">
          <div ref={companyFormRef}>
          <AdminCard
            title={companyForm.id ? (isBn ? 'কারখানা সম্পাদনা' : 'Edit Company') : (isBn ? 'নতুন কারখানা যোগ করুন' : 'Add Reference Company')}
            icon={companyForm.id ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <form onSubmit={handleSaveCompany} className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <input className="admin-input" placeholder={isBn ? 'কারখানার নাম' : 'Company name'} value={companyForm.name} onChange={(e) => setCompanyForm((p) => ({ ...p, name: e.target.value }))} />
              <input className="admin-input md:col-span-2" placeholder={isBn ? 'শাখাসমূহ (কমা দিয়ে)' : 'Branches (comma separated)'} value={companyForm.branches} onChange={(e) => setCompanyForm((p) => ({ ...p, branches: e.target.value }))} />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'ন্যূনতম মজুরি গ্রেড' : 'Minimum wage grade'}
                value={companyForm.min_wage_grade}
                onChange={(val) => setCompanyForm((p) => ({ ...p, min_wage_grade: val }))}
                options={GRADE_OPTIONS.map((g) => ({ value: g, label: g }))}
                menuMinWidth={160}
              />
              <div className="flex gap-2">
                {companyForm.id && (
                  <button type="button" onClick={resetCompanyForm} className="admin-secondary-btn px-3 py-2">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
                <button type="submit" disabled={busy || !companyForm.name.trim()} className="admin-primary-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{companyForm.id ? (isBn ? 'আপডেট' : 'Update') : (isBn ? 'যোগ' : 'Add')}</span>
                </button>
              </div>
            </form>
          </AdminCard>
          </div>
          <AdminCard
            title={`${isBn ? 'সংরক্ষিত কারখানা' : 'Companies'} (${companies.length})`}
            icon={<Building2 className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'companies' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            }
          >
            {companies.length === 0 ? (
              <AdminEmptyState
                icon={<Building2 className="h-4 w-4" />}
                title={isBn ? 'কোনো কারখানা পাওয়া যায়নি' : 'No reference companies yet'}
                description={isBn ? 'উপর থেকে নতুন কারখানা ও শাখা যোগ করুন।' : 'Add a factory and its branches above.'}
              />
            ) : (
            <div className="divide-y divide-[var(--admin-border)]">
              {companies.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">{c.name}</p>
                    <p className="text-xs text-[var(--admin-text-secondary)] truncate mt-0.5">{c.branches.join(' · ') || '—'} · {c.min_wage_grade}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyForm({
                          id: c.id,
                          name: c.name,
                          branches: c.branches.join(', '),
                          min_wage_grade: c.min_wage_grade || 'Grade 4',
                        });
                        companyFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={isBn ? 'হিস্ট্রি' : 'Company history'}
                      title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                      onClick={() => setHistoryMode({ kind: 'company', id: c.id, label: c.name })}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={isBn ? 'মুছুন' : 'Delete company'}
                      onClick={() => setDeleteTarget({ kind: 'company', id: c.id, label: c.name })}
                      className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'designations' ? (
        <div className="space-y-4">
          <div ref={desFormRef}>
          <AdminCard
            title={desForm.id ? (isBn ? 'পদবি সম্পাদনা' : 'Edit Designation') : (isBn ? 'নতুন পদবি যোগ করুন' : 'Add Designation')}
            icon={desForm.id ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            iconAccent="red"
          >
            <form onSubmit={handleSaveDesignation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input className="admin-input font-mono" placeholder="code (e.g. helper)" value={desForm.designation_code} onChange={(e) => setDesForm((p) => ({ ...p, designation_code: e.target.value }))} />
              <input className="admin-input" placeholder="Label (EN)" value={desForm.label_en} onChange={(e) => setDesForm((p) => ({ ...p, label_en: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={desForm.label_bn} onChange={(e) => setDesForm((p) => ({ ...p, label_bn: e.target.value }))} />
              <input className="admin-input" placeholder="Category (EN, e.g. Sewing)" value={desForm.category_en} onChange={(e) => setDesForm((p) => ({ ...p, category_en: e.target.value }))} />
              <div className="sm:col-span-2 lg:col-span-2 grid grid-cols-2 gap-3">
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'ডিফল্ট গ্রেড' : 'Default grade'}
                  value={desForm.default_grade_id}
                  onChange={(val) => setDesForm((p) => ({ ...p, default_grade_id: val }))}
                  options={GRADE_ID_OPTIONS.map((gid) => ({
                    value: gid,
                    label: gid.replace('-', ' ').toUpperCase(),
                  }))}
                  menuMinWidth={160}
                />
                <ModernSelect
                  variant="admin"
                  ariaLabel={isBn ? 'কর্মসংস্থানের ধরন' : 'Employment category'}
                  value={desForm.employment_category}
                  onChange={(val) =>
                    setDesForm((p) => ({ ...p, employment_category: val as 'worker' | 'employee' }))
                  }
                  options={[
                    { value: 'worker', label: isBn ? 'শ্রমিক (Worker)' : 'Worker' },
                    { value: 'employee', label: isBn ? 'কর্মচারী (Employee)' : 'Employee' },
                  ]}
                  menuMinWidth={170}
                />
              </div>
              <input className="admin-input" placeholder="বিভাগ (বাংলা)" value={desForm.category_bn} onChange={(e) => setDesForm((p) => ({ ...p, category_bn: e.target.value }))} />
              <div className="flex gap-2">
                {desForm.id && (
                  <button type="button" onClick={resetDesForm} className="admin-secondary-btn px-3 py-2">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
                <button type="submit" disabled={busy || !desForm.designation_code.trim() || !desForm.label_en.trim()} className="admin-primary-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2">
                  <Plus className="h-3.5 w-3.5" />
                  <span>{desForm.id ? (isBn ? 'আপডেট' : 'Update') : (isBn ? 'সংরক্ষণ' : 'Save')}</span>
                </button>
              </div>
            </form>
          </AdminCard>
          </div>
          <AdminCard
            title={`${isBn ? 'পদবি তালিকা' : 'Designations'} (${designations.length})`}
            icon={<Briefcase className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'designations' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            }
          >
            {designations.length === 0 ? (
              <AdminEmptyState
                icon={<Plus className="h-4 w-4" />}
                title={isBn ? 'কোনো কাস্টম পদবি নেই' : 'No custom designations stored'}
                description={isBn ? 'উপরে ফর্ম থেকে পদবি যোগ করুন অথবা অ্যাপের বিল্ট-ইন তালিকা ব্যবহৃত হবে।' : 'Built-in RMG designations remain active in the app until custom records are added here.'}
              />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {designations.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">{d.label_en}{d.label_bn ? ` · ${d.label_bn}` : ''}</p>
                      <p className="text-xs text-[var(--admin-text-muted)] mt-0.5">{d.designation_code} · {d.employment_category} · {d.default_grade_id}{d.category_en ? ` · ${d.category_en}` : ''}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <AdminToggle checked={d.is_active} onChange={(next) => void handleToggleDesignation(d, next)} label={d.label_en} />
                      <button
                        type="button"
                        onClick={() => {
                          setDesForm({
                            id: d.id,
                            designation_code: d.designation_code,
                            label_en: d.label_en,
                            label_bn: d.label_bn,
                            default_grade_id: d.default_grade_id,
                            employment_category: d.employment_category,
                            category_en: d.category_en,
                            category_bn: d.category_bn,
                            is_active: d.is_active,
                          });
                          desFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                      >
                        <Pencil className="h-3 w-3" />
                        <span className="hidden sm:inline">{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'হিস্ট্রি' : 'Designation history'}
                        title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                        onClick={() => setHistoryMode({ kind: 'designation', id: d.id, label: d.label_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'মুছুন' : 'Delete designation'}
                        onClick={() => setDeleteTarget({ kind: 'designation', id: d.id, label: d.label_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      ) : tab === 'grades' ? (
        <div className="space-y-4">
          <AdminCard
            title={isBn ? 'গেজেট ও শিডিউল রেজিস্ট্রি (Read-only Reference)' : 'Statutory Wage Schedule Registry'}
            icon={<Scale className="h-3.5 w-3.5" />}
            iconAccent="green"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {WAGE_SCHEDULE_REGISTRY.map((sch) => (
                <div key={sch.id} className="rounded-[var(--admin-radius-control)] border border-[var(--admin-border)] bg-[var(--admin-bg-secondary)] p-3.5 text-xs space-y-1">
                  <p className="text-[13px] font-medium text-[var(--admin-text)]">{sch.id} ({sch.year})</p>
                  <p className="text-[var(--admin-text-secondary)]">Status: {sch.legal_status} · Category: {sch.employment_category}</p>
                  <p className="text-[var(--admin-text-muted)]">Effective: {sch.effective_from || 'Pending / Draft'}</p>
                </div>
              ))}
            </div>
          </AdminCard>

          {editingGrade && (
            <div ref={gradeFormRef}>
            <AdminCard
              title={`${isBn ? 'গ্রেড সম্পাদনা' : 'Edit Reference'}: ${editingGrade.schedule_id} / ${editingGrade.grade_code}`}
              icon={<Pencil className="h-3.5 w-3.5" />}
              iconAccent="amber"
              subtitle={
                isBn
                  ? `আনুমানিক মোট (Gross): ৳${liveGross.toLocaleString()} · আইনগত OT রেট: ৳${liveOtRate}/ঘণ্টা`
                  : `Computed Gross: ৳${liveGross.toLocaleString()} · Statutory OT Rate ((basic/208)×2): ৳${liveOtRate}/hr`
              }
            >
              <form onSubmit={handleSaveGrade} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <LabeledInput label="Grade Name (EN)">
                  <input className="admin-input" value={editingGrade.grade_name} onChange={(e) => setEditingGrade({ ...editingGrade, grade_name: e.target.value })} />
                </LabeledInput>
                <LabeledInput label="গ্রেডের নাম (বাংলা)">
                  <input className="admin-input" value={editingGrade.grade_name_bn} onChange={(e) => setEditingGrade({ ...editingGrade, grade_name_bn: e.target.value })} />
                </LabeledInput>
                <LabeledInput label="Basic Wage (৳)">
                  <input type="number" min={1} required className="admin-input tabular-nums" value={editingGrade.basic_wage} onChange={(e) => setEditingGrade({ ...editingGrade, basic_wage: Number(e.target.value) })} />
                </LabeledInput>
                <LabeledInput label="House Rent (৳)">
                  <input type="number" min={0} className="admin-input tabular-nums" value={editingGrade.house_rent} onChange={(e) => setEditingGrade({ ...editingGrade, house_rent: Number(e.target.value) })} />
                </LabeledInput>
                <LabeledInput label="Medical (৳)">
                  <input type="number" min={0} className="admin-input tabular-nums" value={editingGrade.medical} onChange={(e) => setEditingGrade({ ...editingGrade, medical: Number(e.target.value) })} />
                </LabeledInput>
                <LabeledInput label="Conveyance (৳)">
                  <input type="number" min={0} className="admin-input tabular-nums" value={editingGrade.conveyance} onChange={(e) => setEditingGrade({ ...editingGrade, conveyance: Number(e.target.value) })} />
                </LabeledInput>
                <LabeledInput label="Food (৳)">
                  <input type="number" min={0} className="admin-input tabular-nums" value={editingGrade.food} onChange={(e) => setEditingGrade({ ...editingGrade, food: Number(e.target.value) })} />
                </LabeledInput>
                <LabeledInput label={isBn ? 'অডিট কারণ (আবশ্যিক)' : 'Audit Reason (Required)'}>
                  <input className="admin-input" value={gradeReason} onChange={(e) => setGradeReason(e.target.value)} placeholder="e.g. Gazette update" />
                </LabeledInput>
                <div className="sm:col-span-2 lg:col-span-4 flex gap-2 justify-end pt-1">
                  <button type="button" onClick={() => setEditingGrade(null)} className="admin-secondary-btn px-3.5 py-2">
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                  <button type="submit" disabled={busy || !gradeReason.trim() || Number(editingGrade.basic_wage) <= 0} className="admin-primary-btn px-3.5 py-2">
                    {isBn ? 'রেফারেন্স সংরক্ষণ' : 'Save Reference'}
                  </button>
                </div>
              </form>
            </AdminCard>
            </div>
          )}

          <AdminCard
            title={`${isBn ? 'ডাটাবেস গ্রেড তালিকা' : 'Database Wage Grades'} (${grades.length})`}
            icon={<Database className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <button
                type="button"
                onClick={() => setHistoryMode({ kind: 'grades' })}
                className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs"
              >
                <History className="h-3.5 w-3.5" />
                <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
              </button>
            }
          >
            <div className="overflow-x-auto admin-scroll-area -mx-4 sm:-mx-5 px-4 sm:px-5">
              <table className="w-full min-w-[740px] text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--admin-border)] text-xs font-medium text-[var(--admin-text-muted)]">
                    <th className="py-2.5 pr-4">Schedule</th>
                    <th className="py-2.5 pr-4">Grade</th>
                    <th className="py-2.5 pr-4 text-right">Basic</th>
                    <th className="py-2.5 pr-4 text-right">House Rent</th>
                    <th className="py-2.5 pr-4 text-right">Med/Conv/Food</th>
                    <th className="py-2.5 pr-4 text-right">Gross</th>
                    <th className="py-2.5 pr-4 text-right">OT/hr</th>
                    <th className="py-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--admin-border-subtle)] tabular-nums">
                  {grades.map((g) => {
                    const gross =
                      Number(g.basic_wage) +
                      Number(g.house_rent) +
                      Number(g.medical) +
                      Number(g.conveyance) +
                      Number(g.food);
                    return (
                      <tr key={g.id} className="hover:bg-[var(--admin-card-hover)]">
                        <td className="py-2.5 pr-4 text-xs text-[var(--admin-text-secondary)]">{g.schedule_id}</td>
                        <td className="py-2.5 pr-4 font-medium text-[var(--admin-text)]">{g.grade_code}</td>
                        <td className="py-2.5 pr-4 text-right text-[var(--admin-text)]">৳{Number(g.basic_wage).toLocaleString()}</td>
                        <td className="py-2.5 pr-4 text-right text-[var(--admin-text-secondary)]">৳{Number(g.house_rent).toLocaleString()}</td>
                        <td className="py-2.5 pr-4 text-right text-[var(--admin-text-secondary)]">৳{Number(g.medical) + Number(g.conveyance) + Number(g.food)}</td>
                        <td className="py-2.5 pr-4 text-right text-[var(--admin-text)] font-medium">৳{gross.toLocaleString()}</td>
                        <td className="py-2.5 pr-4 text-right text-[var(--admin-red-bright)] font-medium">৳{g.default_ot_rate}</td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={isBn ? 'হিস্ট্রি' : 'Grade history'}
                              title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                              onClick={() => setHistoryMode({ kind: 'grade', id: g.id, label: `${g.schedule_id} / ${g.grade_code}` })}
                              className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                            >
                              <History className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGrade({ ...g });
                                setGradeReason('');
                                setTimeout(() => gradeFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
                              }}
                              className="admin-secondary-btn px-2.5 py-1"
                            >
                              {isBn ? 'সম্পাদনা' : 'Edit'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AdminCard>
        </div>
      ) : tab === 'policies' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(['attendance_defaults', 'overtime_defaults', 'leave_defaults'] as AppSettingKey[]).map((key) => {
            const val = policySettings[key]?.value ?? {};
            const cardLabel =
              key === 'attendance_defaults'
                ? isBn ? 'হাজিরা ডিফল্ট' : 'Attendance Defaults'
                : key === 'overtime_defaults'
                  ? isBn ? 'ওভারটাইম ডিফল্ট' : 'Overtime Defaults'
                  : isBn ? 'ছুটির ডিফল্ট' : 'Leave Defaults';
            return (
              <PolicyEditorCard
                key={key}
                title={cardLabel}
                icon={
                  key === 'attendance_defaults' ? (
                    <CalendarCheck className="h-3.5 w-3.5" />
                  ) : key === 'overtime_defaults' ? (
                    <Clock className="h-3.5 w-3.5" />
                  ) : (
                    <CalendarDays className="h-3.5 w-3.5" />
                  )
                }
                iconAccent={
                  key === 'attendance_defaults'
                    ? 'green'
                    : key === 'overtime_defaults'
                      ? 'amber'
                      : 'blue'
                }
                isBn={isBn}
                settingKey={key}
                initial={val}
                canReset={canManageRef}
                onOpenHistory={() => setHistoryMode({ kind: 'policy', key, label: cardLabel })}
                onRequestResetDefault={() => setResetPolicyTarget({ key, label: cardLabel })}
                onSave={(next) => void handleSavePolicyGroup(key, next)}
              />
            );
          })}
        </div>
      ) : (
        <div className="space-y-4">
          <div ref={holFormRef}>
          <AdminCard
            title={holForm.id ? (isBn ? 'ছুটির দিন সম্পাদনা' : 'Edit Platform Holiday') : (isBn ? 'ছুটির দিন যোগ করুন' : 'Add Platform Holiday')}
            icon={holForm.id ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            iconAccent="red"
            right={
              visibleHolidays.length > 0 ? (
                <button
                  type="button"
                  onClick={handleExportHolidays}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              ) : undefined
            }
          >
            <form onSubmit={handleSaveHoliday} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input type="date" className="admin-input" value={holForm.holiday_date} onChange={(e) => setHolForm((p) => ({ ...p, holiday_date: e.target.value }))} />
              <input className="admin-input" placeholder="Holiday Name (EN)" value={holForm.name_en} onChange={(e) => setHolForm((p) => ({ ...p, name_en: e.target.value }))} />
              <input className="admin-input" placeholder="নাম (বাংলা)" value={holForm.name_bn} onChange={(e) => setHolForm((p) => ({ ...p, name_bn: e.target.value }))} />
              <ModernSelect
                variant="admin"
                ariaLabel={isBn ? 'ছুটির ধরন' : 'Holiday type'}
                value={holForm.holiday_type}
                onChange={(val) =>
                  setHolForm((p) => ({ ...p, holiday_type: val as PlatformHolidayType }))
                }
                options={[
                  { value: 'government_holiday', label: 'Government' },
                  { value: 'festival_holiday', label: 'Festival' },
                  { value: 'factory_declared_holiday', label: 'Factory' },
                  { value: 'alternative_holiday', label: 'Alternative' },
                ]}
                menuMinWidth={170}
              />
              <input className="admin-input" placeholder="Source Ref (e.g. Gazette 2026)" value={holForm.source_ref} onChange={(e) => setHolForm((p) => ({ ...p, source_ref: e.target.value }))} />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[var(--admin-text-secondary)]">
                  <AdminToggle checked={holForm.is_paid} onChange={(v) => setHolForm((p) => ({ ...p, is_paid: v }))} label="Paid holiday" />
                  <span>{isBn ? 'সবেতন' : 'Paid'}</span>
                </label>
                <div className="flex gap-1.5">
                  {holForm.id && (
                    <button type="button" onClick={resetHolForm} className="admin-secondary-btn px-2.5 py-2">
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </button>
                  )}
                  <button type="submit" disabled={busy || !holForm.holiday_date || !holForm.name_en.trim()} className="admin-primary-btn inline-flex items-center gap-1 px-3 py-2">
                    <Plus className="h-3.5 w-3.5" />
                    <span>{holForm.id ? (isBn ? 'আপডেট' : 'Update') : (isBn ? 'যোগ' : 'Add')}</span>
                  </button>
                </div>
              </div>
            </form>
          </AdminCard>
          </div>

          <AdminCard
            title={`${isBn ? 'ক্যালেন্ডার তালিকা' : 'Holiday Calendar'} (${visibleHolidays.length})`}
            icon={<Calendar className="h-3.5 w-3.5" />}
            iconAccent="blue"
            right={
              <div className="flex items-center gap-2">
                {holidayYears.length > 0 && (
                  <ModernSelect
                    variant="admin"
                    ariaLabel={isBn ? 'বছর ফিল্টার' : 'Filter by year'}
                    className="w-28 min-h-[32px] py-1 text-xs"
                    value={holidayYearFilter}
                    onChange={(val) => setHolidayYearFilter(val)}
                    options={[
                      { value: 'all', label: isBn ? 'সব বছর' : 'All years' },
                      ...holidayYears.map((y) => ({ value: y, label: y })),
                    ]}
                    menuMinWidth={130}
                  />
                )}
                <button
                  type="button"
                  onClick={() => setHistoryMode({ kind: 'holidays' })}
                  className="admin-secondary-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs shrink-0"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>{isBn ? 'হিস্ট্রি' : 'History'}</span>
                </button>
              </div>
            }
          >
            {visibleHolidays.length === 0 ? (
              <AdminEmptyState
                icon={<Plus className="h-4 w-4" />}
                title={isBn ? 'কোনো ছুটি যোগ করা হয়নি' : 'No platform holidays yet'}
                description={isBn ? 'সরকারি ও উৎসব ছুটির রেফারেন্স দিন এখানে যোগ করুন।' : 'Add government or festival holiday references here.'}
              />
            ) : (
              <div className="divide-y divide-[var(--admin-border)]">
                {visibleHolidays.map((h) => (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[var(--admin-text)] truncate">{h.name_en}{h.name_bn ? ` · ${h.name_bn}` : ''}</p>
                      <p className="text-xs text-[var(--admin-text-muted)] tabular-nums mt-0.5">
                        {h.holiday_date} · {h.holiday_type} · {h.is_paid ? 'Paid' : 'Unpaid'}{h.source_ref ? ` · ${h.source_ref}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setHolForm({
                            id: h.id,
                            holiday_date: h.holiday_date,
                            name_en: h.name_en,
                            name_bn: h.name_bn,
                            holiday_type: h.holiday_type,
                            is_paid: h.is_paid,
                            source_ref: h.source_ref ?? '',
                          });
                          holFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className="admin-secondary-btn inline-flex items-center gap-1 px-2.5 py-1"
                      >
                        <Pencil className="h-3 w-3" />
                        <span className="hidden sm:inline">{isBn ? 'সম্পাদনা' : 'Edit'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'হিস্ট্রি' : 'Holiday history'}
                        title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
                        onClick={() => setHistoryMode({ kind: 'holiday', id: h.id, label: h.name_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={isBn ? 'মুছুন' : 'Delete holiday'}
                        onClick={() => setDeleteTarget({ kind: 'holiday', id: h.id, label: h.name_en })}
                        className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-error)] admin-press hover:bg-[#E11D38] dark:hover:bg-[#FF2E4C] hover:text-white transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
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
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />

      <AdminConfirmDialog
        open={Boolean(resetPolicyTarget)}
        title={isBn ? 'নীতিমালা মূল ডিফল্টে রিসেট করবেন?' : 'Reset Policy to Default?'}
        description={
          resetPolicyTarget
            ? isBn
              ? `"${resetPolicyTarget.label}" মূল BetonHisab ফ্যাক্টরি ডিফল্টে রিসেট হবে। আগের সব মান হিস্ট্রিতে নিরাপদ থাকবে।`
              : `"${resetPolicyTarget.label}" will reset to original BetonHisab factory defaults. Previous values stay recorded in revision history.`
            : ''
        }
        confirmLabel={isBn ? 'ডিফল্টে রিসেট করুন' : 'Reset Policy'}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        danger
        busy={busy}
        onConfirm={() => {
          if (resetPolicyTarget) void handleResetPolicyDefault(resetPolicyTarget.key);
        }}
        onCancel={() => setResetPolicyTarget(null)}
      />

      <AdminHistoryDrawer
        open={Boolean(historyMode)}
        onClose={() => setHistoryMode(null)}
        title={
          historyMode?.kind === 'policy'
            ? `${historyMode.label} — ${isBn ? 'হিস্ট্রি' : 'History'}`
            : historyMode?.kind === 'company' ||
                historyMode?.kind === 'designation' ||
                historyMode?.kind === 'grade' ||
                historyMode?.kind === 'holiday'
              ? `${historyMode.label} — ${isBn ? 'হিস্ট্রি' : 'History'}`
              : historyMode?.kind === 'companies'
                ? isBn ? 'সব কারখানার ইতিহাস' : 'Companies Revision History'
                : historyMode?.kind === 'designations'
                  ? isBn ? 'সব পদবির ইতিহাস' : 'Designations Revision History'
                  : historyMode?.kind === 'grades'
                    ? isBn ? 'সব গ্রেড ও মজুরির ইতিহাস' : 'Wage Grades Revision History'
                    : isBn ? 'সব ছুটির দিনের ইতিহাস' : 'Holidays Revision History'
        }
        targetTable={
          historyMode?.kind === 'policy'
            ? 'public.app_settings'
            : historyMode?.kind === 'companies' || historyMode?.kind === 'company'
              ? 'public.companies'
              : historyMode?.kind === 'designations' || historyMode?.kind === 'designation'
                ? 'public.platform_designations'
                : historyMode?.kind === 'grades' || historyMode?.kind === 'grade'
                  ? 'public.grades'
                  : 'public.platform_holidays'
        }
        targetId={
          historyMode?.kind === 'policy'
            ? historyMode.key
            : historyMode && 'id' in historyMode
              ? historyMode.id
              : undefined
        }
        canRestore={canManageRef}
        factoryDefault={
          historyMode?.kind === 'policy' ? cloneSettingDefaults(historyMode.key) : null
        }
        refreshKey={historyRefreshKey}
        onRestoreSnapshot={handleRestoreFromHistory}
        onResetDefault={
          historyMode?.kind === 'policy'
            ? () => handleResetPolicyDefault(historyMode.key)
            : undefined
        }
      />
    </div>
  );
};

const LabeledInput: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <label className="block text-[11px] font-medium text-[var(--admin-text-secondary)]">{label}</label>
    {children}
  </div>
);

function formatPolicyLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const PolicyEditorCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  iconAccent: 'green' | 'amber' | 'blue';
  isBn: boolean;
  settingKey: AppSettingKey;
  initial: Record<string, unknown>;
  canReset: boolean;
  onOpenHistory: () => void;
  onRequestResetDefault: () => void;
  onSave: (next: Record<string, unknown>) => void;
}> = ({
  title,
  icon,
  iconAccent,
  isBn,
  settingKey,
  initial,
  canReset,
  onOpenHistory,
  onRequestResetDefault,
  onSave,
}) => {
  const [draft, setDraft] = useState<Record<string, unknown>>({ ...initial });
  const [jsonDrafts, setJsonDrafts] = useState<Record<string, string>>({});
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState(JSON.stringify(initial, null, 2));

  useEffect(() => {
    setDraft({ ...initial });
    setRawText(JSON.stringify(initial, null, 2));
    const nextJsonDrafts: Record<string, string> = {};
    for (const [k, v] of Object.entries(initial)) {
      if (v !== null && typeof v === 'object') {
        nextJsonDrafts[k] = JSON.stringify(v);
      }
    }
    setJsonDrafts(nextJsonDrafts);
  }, [initial]);

  const entries = Object.entries(draft);
  const atDefault = settingsEqualToDefault(settingKey, draft);

  const handleLoadDefaults = () => {
    const tpl = FACTORY_SETTING_DEFAULTS[settingKey];
    if (!tpl) return;
    const cloned = cloneSettingDefaults(settingKey);
    setDraft(cloned);
    setRawText(JSON.stringify(cloned, null, 2));
    const nextJsonDrafts: Record<string, string> = {};
    for (const [k, v] of Object.entries(cloned)) {
      if (v !== null && typeof v === 'object') nextJsonDrafts[k] = JSON.stringify(v);
    }
    setJsonDrafts(nextJsonDrafts);
    toast.success(isBn ? 'ডিফল্ট টেমপ্লেট লোড হয়েছে — সংরক্ষণ করতে Save চাপুন।' : 'Default template loaded — click Save to persist.');
  };

  const handleSave = () => {
    if (rawMode) {
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          toast.error(isBn ? 'অবৈধ JSON অবজেক্ট।' : 'JSON must be a plain object.');
          return;
        }
        onSave(parsed);
      } catch {
        toast.error(isBn ? 'অবৈধ JSON কনফিগারেশন।' : 'Invalid JSON configuration.');
      }
      return;
    }
    for (const [k, rawStr] of Object.entries(jsonDrafts)) {
      if (!(k in draft)) continue;
      try {
        JSON.parse(rawStr);
      } catch {
        toast.error(isBn ? `"${formatPolicyLabel(k)}" ফিল্ডে অবৈধ JSON আছে।` : `Invalid JSON in "${formatPolicyLabel(k)}".`);
        return;
      }
    }
    onSave(draft);
  };

  return (
    <AdminCard
      title={title}
      icon={icon}
      iconAccent={iconAccent}
      right={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label={isBn ? 'হিস্ট্রি' : 'Policy history'}
            title={isBn ? 'পরিবর্তনের ইতিহাস' : 'Revision history'}
            onClick={onOpenHistory}
            className="rounded-[var(--admin-radius-control)] p-1.5 text-[var(--admin-text-secondary)] admin-press hover:bg-[#0369A1] dark:hover:bg-[#38BDF8] hover:text-white dark:hover:text-[#07080A] transition-colors"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!rawMode) {
                setRawText(JSON.stringify(draft, null, 2));
                setRawMode(true);
              } else {
                try {
                  const parsed = JSON.parse(rawText) as Record<string, unknown>;
                  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                    toast.error(isBn ? 'ফর্ম ভিউতে ফিরতে বৈধ JSON অবজেক্ট প্রয়োজন।' : 'Enter a valid JSON object before switching to Form view.');
                    return;
                  }
                  setDraft(parsed);
                  const nextJsonDrafts: Record<string, string> = {};
                  for (const [k, v] of Object.entries(parsed)) {
                    if (v !== null && typeof v === 'object') nextJsonDrafts[k] = JSON.stringify(v);
                  }
                  setJsonDrafts(nextJsonDrafts);
                  setRawMode(false);
                } catch {
                  toast.error(isBn ? 'অবৈধ JSON — ফর্ম ভিউতে ফেরার আগে ঠিক করুন।' : 'Invalid JSON — fix syntax before switching back to Form view.');
                }
              }
            }}
            className="text-[11px] font-medium text-[var(--admin-text-secondary)] hover:text-[var(--admin-text)] transition-colors px-1.5"
          >
            {rawMode ? (isBn ? 'ফর্ম ভিউ' : 'Form') : 'JSON'}
          </button>
        </div>
      }
    >
      {rawMode ? (
        <textarea
          rows={9}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          className="admin-input font-mono text-xs resize-none"
        />
      ) : entries.length === 0 ? (
        <div className="py-5 space-y-3">
          <p className="text-xs text-[var(--admin-text-secondary)]">
            {isBn ? 'কোনো নীতিমালা কী পাওয়া যায়নি।' : 'No policy keys seeded yet.'}
          </p>
          {FACTORY_SETTING_DEFAULTS[settingKey] && (
            <button
              type="button"
              onClick={handleLoadDefaults}
              className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-1.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isBn ? 'ডিফল্ট টেমপ্লেট লোড করুন' : 'Load Default Template'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {entries.map(([key, value]) => {
            if (typeof value === 'boolean') {
              return (
                <div key={key} className="flex items-center justify-between gap-3 py-1">
                  <span className="text-xs text-[var(--admin-text-secondary)]">{formatPolicyLabel(key)}</span>
                  <AdminToggle
                    checked={value}
                    onChange={(next) => setDraft((prev) => ({ ...prev, [key]: next }))}
                    label={key}
                  />
                </div>
              );
            }
            if (typeof value === 'number') {
              return (
                <LabeledInput key={key} label={formatPolicyLabel(key)}>
                  <input
                    type="number"
                    className="admin-input tabular-nums"
                    value={value}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                  />
                </LabeledInput>
              );
            }
            if (typeof value === 'string') {
              return (
                <LabeledInput key={key} label={formatPolicyLabel(key)}>
                  <input
                    className="admin-input"
                    value={value}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                  />
                </LabeledInput>
              );
            }
            return (
              <LabeledInput key={key} label={formatPolicyLabel(key)}>
                <input
                  className="admin-input font-mono text-xs"
                  value={jsonDrafts[key] ?? JSON.stringify(value)}
                  onChange={(e) => {
                    const text = e.target.value;
                    setJsonDrafts((prev) => ({ ...prev, [key]: text }));
                    try {
                      setDraft((prev) => ({ ...prev, [key]: JSON.parse(text) }));
                    } catch {
                      // Keep typing buffer intact until valid JSON
                    }
                  }}
                />
              </LabeledInput>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          className="admin-primary-btn inline-flex items-center gap-1.5 px-3.5 py-2"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{isBn ? 'সংরক্ষণ' : 'Save'}</span>
        </button>
        {canReset && (
          <button
            type="button"
            disabled={atDefault}
            onClick={onRequestResetDefault}
            className="admin-secondary-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isBn ? 'ডিফল্ট' : 'Reset Default'}</span>
          </button>
        )}
      </div>
    </AdminCard>
  );
};
