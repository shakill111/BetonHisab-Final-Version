import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  OFFICIAL_2023_GRADES,
  STAFF_2023_SCHEDULE_METADATA,
  buildContractualEmployeeGrade,
} from '../data/rmgReference';
import {
  calculateDailyOtAmount,
  calculateHourlyOtRate,
  resolveEffectiveHourlyOtRate,
} from './calculations';

interface CallbackSnapshotState {
  activeGrade: {
    basic_wage: number;
    is_contractual_unverified?: boolean;
  };
  state: {
    user?: { id?: string } | null;
    profile: {
      id: string;
      custom_ot_rate?: number | null;
      dearness_allowance?: number | null;
      snack_bill_rate?: number | null;
      night_bill_rate?: number | null;
    };
  };
  notifyNetworkFailure: () => void;
}

function readDepValue(snapshot: CallbackSnapshotState, key: string): unknown {
  switch (key) {
    case 'activeGrade.basic_wage':
      return snapshot.activeGrade.basic_wage;
    case 'activeGrade.is_contractual_unverified':
      return snapshot.activeGrade.is_contractual_unverified;
    case 'notifyNetworkFailure':
      return snapshot.notifyNetworkFailure;
    case 'state.profile.custom_ot_rate':
      return snapshot.state.profile.custom_ot_rate;
    case 'state.profile.dearness_allowance':
      return snapshot.state.profile.dearness_allowance;
    case 'state.profile.id':
      return snapshot.state.profile.id;
    case 'state.profile.night_bill_rate':
      return snapshot.state.profile.night_bill_rate;
    case 'state.profile.snack_bill_rate':
      return snapshot.state.profile.snack_bill_rate;
    case 'state.user?.id':
      return snapshot.state.user?.id;
    default:
      throw new Error(`Unexpected dependency key: ${key}`);
  }
}

function createMemoizedHookHarness(depKeys: string[]) {
  let lastDeps: unknown[] | null = null;
  let lastFn: ((hours: number) => { hourlyRate: number; total: number }) | null = null;

  return (snapshot: CallbackSnapshotState) => {
    const nextDeps = depKeys.map((k) => readDepValue(snapshot, k));
    const depsChanged =
      !lastDeps ||
      nextDeps.length !== lastDeps.length ||
      nextDeps.some((val, idx) => !Object.is(val, lastDeps![idx]));

    if (depsChanged || !lastFn) {
      const captured = snapshot;
      lastDeps = nextDeps;
      lastFn = (hours: number) => {
        const hourlyRate = resolveEffectiveHourlyOtRate({
          basicWage: captured.activeGrade.basic_wage,
          customOtRate: captured.state.profile.custom_ot_rate,
          dearnessAllowance: captured.state.profile.dearness_allowance ?? 0,
          isContractualUnverified: captured.activeGrade.is_contractual_unverified,
        });
        const otCalc = calculateDailyOtAmount({
          hours,
          hourlyOtRate: hourlyRate,
          snackBill: false,
          nightBill: false,
          snackAmount: captured.state.profile.snack_bill_rate ?? 40,
          nightAmount: captured.state.profile.night_bill_rate ?? 100,
        });
        return { hourlyRate, total: otCalc.total };
      };
    }

    return lastFn;
  };
}

function extractCallbackDeps(source: string, callbackName: string): {
  body: string;
  deps: string[];
} {
  const declIdx = source.indexOf(`const ${callbackName} = useCallback(`);
  assert.ok(declIdx > -1, `Could not find useCallback declaration for ${callbackName}`);

  // Locate closing `}, [\n ... \n]);` for this callback
  const afterDecl = source.slice(declIdx);
  const closePattern = /\n {4}\},\s*\n {4}\[([\s\S]*?)\]\s*\n {2}\);/;
  const match = closePattern.exec(afterDecl);
  assert.ok(match, `Could not extract dependency array for ${callbackName}`);

  const body = afterDecl.slice(0, match.index);
  const deps = match[1]
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  return { body, deps };
}

const REQUIRED_REACTIVE_DEPS = [
  'activeGrade.basic_wage',
  'activeGrade.is_contractual_unverified',
  'notifyNetworkFailure',
  'state.profile.custom_ot_rate',
  'state.profile.dearness_allowance',
  'state.profile.id',
  'state.profile.night_bill_rate',
  'state.profile.snack_bill_rate',
  'state.user?.id',
];

describe('Phase 3.3.2 — React Callback Dependencies & Employee OT State Integrity', () => {
  it('1. Worker uses statutory (/208 * 2) OT calculation; verified Schedule "Kha" stays unchanged', () => {
    const workerGrade4 = OFFICIAL_2023_GRADES.find((g) => g.id === 'grade-4')!;
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: workerGrade4.basic_wage,
        customOtRate: null,
        dearnessAllowance: 0,
        isContractualUnverified: workerGrade4.is_contractual_unverified,
      }),
      calculateHourlyOtRate(6700)
    );
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: workerGrade4.basic_wage,
        customOtRate: null,
        dearnessAllowance: 400,
        isContractualUnverified: false,
      }),
      calculateHourlyOtRate(6700, null, 400)
    );

    const verifiedStaffGrade1 = STAFF_2023_SCHEDULE_METADATA.grades.find(
      (g) => g.id === 'staff-grade-1'
    )!;
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: verifiedStaffGrade1.basic_wage,
        customOtRate: null,
        dearnessAllowance: 0,
        isContractualUnverified: verifiedStaffGrade1.is_contractual_unverified,
      }),
      104.81
    );
  });

  it('2. Unverified contractual Employee uses only explicit custom_ot_rate (otherwise 0)', () => {
    const unverifiedGrade = buildContractualEmployeeGrade({
      gradeId: 'custom:Supervisor',
      baseSalary: 35000,
      contractBasicWage: 20800,
      customOtRate: null,
    });
    assert.equal(unverifiedGrade.is_contractual_unverified, true);
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: unverifiedGrade.basic_wage,
        customOtRate: null,
        dearnessAllowance: 1000,
        isContractualUnverified: unverifiedGrade.is_contractual_unverified,
      }),
      0
    );
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: unverifiedGrade.basic_wage,
        customOtRate: 150.556,
        dearnessAllowance: 1000,
        isContractualUnverified: unverifiedGrade.is_contractual_unverified,
      }),
      150.56
    );
    assert.equal(
      resolveEffectiveHourlyOtRate({
        basicWage: unverifiedGrade.basic_wage,
        customOtRate: 0,
        dearnessAllowance: 0,
        isContractualUnverified: unverifiedGrade.is_contractual_unverified,
      }),
      0
    );
  });

  it('3. Both upsertOvertimeOnly and upsertAttendanceAndOt include all reactive deps including activeGrade.is_contractual_unverified', () => {
    const appCtx = readFileSync(resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');

    for (const callbackName of ['upsertOvertimeOnly', 'upsertAttendanceAndOt']) {
      const { body, deps } = extractCallbackDeps(appCtx, callbackName);
      assert.ok(
        body.includes('resolveEffectiveHourlyOtRate('),
        `${callbackName} should compute hourlyRate via resolveEffectiveHourlyOtRate`
      );
      assert.ok(
        body.includes('activeGrade.is_contractual_unverified'),
        `${callbackName} should pass activeGrade.is_contractual_unverified`
      );
      for (const requiredDep of REQUIRED_REACTIVE_DEPS) {
        assert.ok(
          deps.includes(requiredDep),
          `${callbackName} is missing dependency: ${requiredDep}`
        );
      }
      assert.equal(
        new Set(deps).size,
        deps.length,
        `${callbackName} dependency array should not contain duplicates`
      );
    }
  });

  it('4. Switching Worker -> unverified Employee -> explicit OT -> Worker refreshes BOTH callbacks even when basic_wage is identical', () => {
    const appCtx = readFileSync(resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');
    const noop = () => {};
    const sharedBasicWage = 20800; // Statutory Worker rate = (20800 / 208) * 2 = 200

    for (const callbackName of ['upsertOvertimeOnly', 'upsertAttendanceAndOt']) {
      const { deps } = extractCallbackDeps(appCtx, callbackName);
      const useCallbackSim = createMemoizedHookHarness(deps);

      // Step 1: Worker
      const cbWorker = useCallbackSim({
        activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: undefined },
        state: {
          user: { id: 'user-1' },
          profile: { id: 'user-1', custom_ot_rate: null, dearness_allowance: 0 },
        },
        notifyNetworkFailure: noop,
      });
      assert.deepEqual(cbWorker(2), { hourlyRate: 200, total: 400 });

      // Step 2: Switch to unverified contractual Employee with IDENTICAL basic_wage (20800)
      const cbUnverifiedNoOt = useCallbackSim({
        activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: true },
        state: {
          user: { id: 'user-1' },
          profile: { id: 'user-1', custom_ot_rate: null, dearness_allowance: 0 },
        },
        notifyNetworkFailure: noop,
      });
      assert.notEqual(
        cbUnverifiedNoOt,
        cbWorker,
        `${callbackName} must refresh when activeGrade.is_contractual_unverified flips`
      );
      assert.deepEqual(cbUnverifiedNoOt(2), { hourlyRate: 0, total: 0 });

      // Step 3: Enter explicit custom OT rate while staying unverified Employee
      const cbUnverifiedCustomOt = useCallbackSim({
        activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: true },
        state: {
          user: { id: 'user-1' },
          profile: { id: 'user-1', custom_ot_rate: 150, dearness_allowance: 0 },
        },
        notifyNetworkFailure: noop,
      });
      assert.deepEqual(cbUnverifiedCustomOt(2), { hourlyRate: 150, total: 300 });

      // Step 4: Switch back to Worker with same basic_wage (20800) and no custom OT
      const cbBackToWorker = useCallbackSim({
        activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: undefined },
        state: {
          user: { id: 'user-1' },
          profile: { id: 'user-1', custom_ot_rate: null, dearness_allowance: 0 },
        },
        notifyNetworkFailure: noop,
      });
      assert.deepEqual(cbBackToWorker(2), { hourlyRate: 200, total: 400 });
    }

    // Contrast: omitting activeGrade.is_contractual_unverified (pre-fix bug) leaves closure stale at 200
    const buggyDeps = REQUIRED_REACTIVE_DEPS.filter(
      (d) => d !== 'activeGrade.is_contractual_unverified'
    );
    const buggySim = createMemoizedHookHarness(buggyDeps);
    const staleWorker = buggySim({
      activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: undefined },
      state: {
        user: { id: 'user-1' },
        profile: { id: 'user-1', custom_ot_rate: null, dearness_allowance: 0 },
      },
      notifyNetworkFailure: noop,
    });
    const staleEmployee = buggySim({
      activeGrade: { basic_wage: sharedBasicWage, is_contractual_unverified: true },
      state: {
        user: { id: 'user-1' },
        profile: { id: 'user-1', custom_ot_rate: null, dearness_allowance: 0 },
      },
      notifyNetworkFailure: noop,
    });
    assert.equal(staleEmployee, staleWorker);
    assert.deepEqual(staleEmployee(2), { hourlyRate: 200, total: 400 });
  });
});
