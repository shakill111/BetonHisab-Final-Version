import React, { useState } from 'react';
import { Building2, Calculator, Pencil, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useApp } from '../../context/AppContext';
import type { Company, WageGrade } from '../../types/rmg';
import { calculateHourlyOtRate } from '../../utils/calculations';

export const AdminCatalogView: React.FC = () => {
  const { companies, grades, saveCompany, deleteCompany, saveGrade } = useApp();

  // Company Form State
  const [editingCompanyId, setEditingCompanyId] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState('');
  const [companyBranches, setCompanyBranches] = useState('');
  const [companyMinGrade, setCompanyMinGrade] = useState('Grade 4');
  const [confirmDeleteComp, setConfirmDeleteComp] = useState<Company | null>(null);

  // Grade Form State
  const [editingGradeId, setEditingGradeId] = useState<string | null>(null);
  const [gradeName, setGradeName] = useState('');
  const [basicWage, setBasicWage] = useState('7800');
  const [houseRent, setHouseRent] = useState('3900');
  const [medical, setMedical] = useState('750');
  const [conveyance, setConveyance] = useState('450');
  const [food, setFood] = useState('1250');
  const [otRate, setOtRate] = useState('75');

  const startEditCompany = (comp: Company) => {
    setEditingCompanyId(comp.id);
    setCompanyName(comp.name);
    setCompanyBranches(comp.branches.join(', '));
    setCompanyMinGrade(comp.min_wage_grade);
  };

  const resetCompanyForm = () => {
    setEditingCompanyId(null);
    setCompanyName('');
    setCompanyBranches('');
    setCompanyMinGrade('Grade 4');
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      toast.error('Please enter a factory name.');
      return;
    }
    const branchList = companyBranches
      .split(',')
      .map((b) => b.trim())
      .filter(Boolean);
    await saveCompany({
      id: editingCompanyId ?? undefined,
      name: companyName.trim(),
      branches: branchList.length ? branchList : ['Main Unit'],
      min_wage_grade: companyMinGrade.trim() || 'Grade 4',
    });
    toast.success(editingCompanyId ? 'Company updated.' : 'Company added.');
    resetCompanyForm();
  };

  const startEditGrade = (grade: WageGrade) => {
    setEditingGradeId(grade.id);
    setGradeName(grade.grade_name);
    setBasicWage(String(grade.basic_wage));
    setHouseRent(String(grade.house_rent));
    setMedical(String(grade.medical));
    setConveyance(String(grade.conveyance));
    setFood(String(grade.food));
    setOtRate(String(grade.default_ot_rate));
  };

  const resetGradeForm = () => {
    setEditingGradeId(null);
    setGradeName('');
    setBasicWage('7800');
    setHouseRent('3900');
    setMedical('750');
    setConveyance('450');
    setFood('1250');
    setOtRate('75');
  };

  const handleAutoCalcOt = () => {
    const basicNum = Math.max(0, Number(basicWage) || 0);
    setOtRate(String(calculateHourlyOtRate(basicNum, null)));
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeName.trim()) {
      toast.error('Please enter a grade name.');
      return;
    }
    const b = Math.max(0, Number(basicWage) || 0);
    const hr = Math.max(0, Number(houseRent) || 0);
    const m = Math.max(0, Number(medical) || 0);
    const c = Math.max(0, Number(conveyance) || 0);
    const f = Math.max(0, Number(food) || 0);
    const ot = Math.max(0, Number(otRate) || calculateHourlyOtRate(b, null));

    await saveGrade({
      id: editingGradeId ?? undefined,
      grade_name: gradeName.trim(),
      basic_wage: b,
      house_rent: hr,
      medical: m,
      conveyance: c,
      food: f,
      default_ot_rate: ot,
    });
    toast.success(editingGradeId ? 'Wage grade updated.' : 'Wage grade added.');
    resetGradeForm();
  };

  return (
    <div className="space-y-6">
      {/* 1. Company / Factory Management */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-100">Company Directory</h2>
              <p className="text-xs text-slate-400">
                Changes reflect immediately in Worker Onboarding and Profile settings.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveCompany} className="grid grid-cols-1 gap-3 md:grid-cols-4 items-end">
          <div>
            <label htmlFor="comp-name" className="mb-1.5 block text-xs font-medium text-slate-300">
              Company Name
            </label>
            <input
              id="comp-name"
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Padma Knitwear Ltd."
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="comp-branches" className="mb-1.5 block text-xs font-medium text-slate-300">
              Branches (comma-separated)
            </label>
            <input
              id="comp-branches"
              type="text"
              value={companyBranches}
              onChange={(e) => setCompanyBranches(e.target.value)}
              placeholder="Gazipur Unit-1, Ashulia Unit-2"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="comp-grade" className="mb-1.5 block text-xs font-medium text-slate-300">
              Min Wage Grade
            </label>
            <input
              id="comp-grade"
              type="text"
              value={companyMinGrade}
              onChange={(e) => setCompanyMinGrade(e.target.value)}
              placeholder="Grade 4"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#00C853] px-4 text-xs font-semibold text-slate-950 hover:bg-[#00e660]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{editingCompanyId ? 'Update Company' : 'Add Company'}</span>
            </button>
            {editingCompanyId && (
              <button
                type="button"
                onClick={resetCompanyForm}
                aria-label="Cancel editing company"
                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Factory Name</th>
                <th className="px-4 py-3">Branches</th>
                <th className="px-4 py-3">Default Grade</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {companies.map((c) => (
                <tr key={c.id} className="hover:bg-slate-800/35 transition-colors">
                  <td className="px-4 py-3 font-medium text-slate-100">{c.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-300">{c.branches.join(' · ')}</td>
                  <td className="px-4 py-3 text-slate-300">{c.min_wage_grade}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditCompany(c)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteComp(c)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 text-xs font-medium text-red-300 hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Minimum Wage Grade Management */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Wage Grade Structure</h2>
          <p className="text-xs text-slate-400">
            Update Bangladesh RMG Gazette grades and statutory 208-hour OT rates.
          </p>
        </div>

        <form onSubmit={handleSaveGrade} className="grid grid-cols-2 gap-3 md:grid-cols-4 items-end">
          <div className="col-span-2 md:col-span-1">
            <label htmlFor="grade-name" className="mb-1.5 block text-xs font-medium text-slate-300">
              Grade Name
            </label>
            <input
              id="grade-name"
              type="text"
              value={gradeName}
              onChange={(e) => setGradeName(e.target.value)}
              placeholder="e.g. Grade 4 (Helper)"
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-basic" className="mb-1.5 block text-xs font-medium text-slate-300">
              Basic Wage (৳)
            </label>
            <input
              id="grade-basic"
              type="number"
              min="0"
              value={basicWage}
              onChange={(e) => setBasicWage(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-rent" className="mb-1.5 block text-xs font-medium text-slate-300">
              House Rent (৳)
            </label>
            <input
              id="grade-rent"
              type="number"
              min="0"
              value={houseRent}
              onChange={(e) => setHouseRent(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-med" className="mb-1.5 block text-xs font-medium text-slate-300">
              Medical (৳)
            </label>
            <input
              id="grade-med"
              type="number"
              min="0"
              value={medical}
              onChange={(e) => setMedical(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-conv" className="mb-1.5 block text-xs font-medium text-slate-300">
              Conveyance (৳)
            </label>
            <input
              id="grade-conv"
              type="number"
              min="0"
              value={conveyance}
              onChange={(e) => setConveyance(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-food" className="mb-1.5 block text-xs font-medium text-slate-300">
              Food (৳)
            </label>
            <input
              id="grade-food"
              type="number"
              min="0"
              value={food}
              onChange={(e) => setFood(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="grade-ot" className="mb-1.5 block text-xs font-medium text-slate-300">
              OT Rate / hr (৳)
            </label>
            <div className="flex gap-1.5">
              <input
                id="grade-ot"
                type="number"
                min="0"
                step="0.01"
                value={otRate}
                onChange={(e) => setOtRate(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-slate-100 tabular-nums focus:border-[#00C853] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAutoCalcOt}
                title="Calculate (Basic ÷ 208) × 2"
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="col-span-2 md:col-span-1 flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#00C853] px-4 text-xs font-semibold text-slate-950 hover:bg-[#00e660]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{editingGradeId ? 'Update Grade' : 'Add Grade'}</span>
            </button>
            {editingGradeId && (
              <button
                type="button"
                onClick={resetGradeForm}
                aria-label="Cancel editing grade"
                className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full min-w-[740px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Grade</th>
                <th className="px-4 py-3 text-right">Basic</th>
                <th className="px-4 py-3 text-right">Rent</th>
                <th className="px-4 py-3 text-right">Med + Conv + Food</th>
                <th className="px-4 py-3 text-right">Gross Total</th>
                <th className="px-4 py-3 text-right">OT Rate</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {grades.map((g) => {
                const gross = g.basic_wage + g.house_rent + g.medical + g.conveyance + g.food;
                return (
                  <tr key={g.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-100">{g.grade_name}</td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">
                      ৳{g.basic_wage.toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">
                      ৳{g.house_rent.toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">
                      ৳{(g.medical + g.conveyance + g.food).toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-400 tabular-nums">
                      ৳{gross.toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-200 tabular-nums">
                      ৳{g.default_ot_rate}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => startEditGrade(g)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {confirmDeleteComp && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111827] p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100">Delete Company?</h3>
            <p className="mt-2 text-sm text-slate-400">
              Remove <strong className="text-slate-200">{confirmDeleteComp.name}</strong> from the factory catalog?
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteComp(null)}
                className="min-h-[40px] rounded-xl border border-slate-700 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDeleteComp;
                  setConfirmDeleteComp(null);
                  await deleteCompany(target.id);
                  toast.success('Company removed.');
                }}
                className="min-h-[40px] rounded-xl bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-500"
              >
                Delete Company
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
