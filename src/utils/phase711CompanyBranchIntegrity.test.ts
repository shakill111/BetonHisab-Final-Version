import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  type CompanyCloudClient,
  type CompanyWithProvenance,
  createCompanyPersistenceCoordinator,
  executeAddCompanyBranch,
  executeAddCustomCompany,
  mergeUniqueBranches,
} from './companyPersistenceCoordinator';
import { areNamesDuplicate } from './profileValidation';

const ROOT = process.cwd();
const readSource = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const UID_A = '11111111-1111-4111-8111-111111111111';
const UID_B = '22222222-2222-4222-8222-222222222222';
const COMP_UUID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMP_UUID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const COMP_SHARED_UUID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const COMP_FOREIGN_UUID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const COMP_UNVERIFIED_UUID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createStore(initialCompanies: CompanyWithProvenance[]) {
  const state = {
    companies: initialCompanies.map((c) => ({ ...c, branches: [...c.branches] })),
    profileCompanyId: initialCompanies[0]?.id ?? null,
  };
  return {
    state,
    findByName: (name: string) => state.companies.find((c) => areNamesDuplicate(c.name, name)),
    getById: (id: string) => state.companies.find((c) => c.id === id),
    upsertCompany: (company: CompanyWithProvenance, replaceTempId?: string) => {
      const idx = state.companies.findIndex(
        (c) =>
          (replaceTempId && c.id === replaceTempId) ||
          c.id === company.id ||
          areNamesDuplicate(c.name, company.name)
      );
      if (idx >= 0) {
        state.companies[idx] = {
          ...company,
          branches: mergeUniqueBranches(state.companies[idx].branches, company.branches),
        };
      } else {
        state.companies.push({ ...company, branches: [...company.branches] });
      }
      if (replaceTempId && state.profileCompanyId === replaceTempId) {
        state.profileCompanyId = company.id;
      }
    },
    upsertBranches: (companyId: string, branchesToMerge: string[]) => {
      state.companies = state.companies.map((c) =>
        c.id === companyId
          ? { ...c, branches: mergeUniqueBranches(c.branches, branchesToMerge) }
          : c
      );
    },
  };
}

describe('Phase 7.1.1 — Honest company & branch sync status', () => {
  it('returns synced for an actually cloud-confirmed duplicate company without re-inserting', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const row: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'Apex Knitwear',
      branches: ['Gazipur'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([row]);
    const store = createStore([row]);
    let insertCalls = 0;

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => {
        insertCalls += 1;
        return { data: null, error: { message: 'Should not insert' } };
      },
      updateCompanyBranches: async () => ({ error: null }),
    };

    const res = await executeAddCustomCompany({
      coordinator,
      name: '  apex   knitwear  ',
      branch: '',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, 'synced');
    assert.equal(res.dbSynced, true);
    assert.equal(res.company.id, COMP_UUID_1);
    assert.equal(insertCalls, 0);
  });

  it('never reports an unverified UUID company or local-only comp-* company as synced', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    // Intentionally NOT hydrated from cloud!
    const store = createStore([
      {
        id: COMP_UNVERIFIED_UUID,
        name: 'Cached UUID Factory',
        branches: ['Savar'],
        min_wage_grade: 'Grade 4',
        created_by: UID_A,
      },
      {
        id: 'comp-local-1',
        name: 'Offline Local Factory',
        branches: ['Ashulia'],
        min_wage_grade: 'Grade 4',
      },
    ]);

    const resUuid = await executeAddCustomCompany({
      coordinator,
      name: 'cached uuid factory',
      branch: '',
      initiatingUid: UID_A,
      cloudClient: {
        getSessionUser: async () => ({ id: UID_A }),
        insertCompany: async () => {
          throw new Error('Must not duplicate unverified UUID company');
        },
        updateCompanyBranches: async () => {
          throw new Error('Must not update unverified UUID company');
        },
      },
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(resUuid.status, 'local_only');
    assert.equal(resUuid.dbSynced, false);

    // Offline local-only company when offline (cloudClient === null)
    const resLocal = await executeAddCustomCompany({
      coordinator,
      name: 'Offline Local Factory',
      branch: '',
      initiatingUid: UID_A,
      cloudClient: null,
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(resLocal.status, 'local_only');
    assert.equal(resLocal.dbSynced, false);
  });

  it('retries a previously failed local comp-* company without duplicating and repoints temp ID', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const store = createStore([]);
    let failInsert = true;
    const insertedNames: string[] = [];

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async (payload) => {
        insertedNames.push(payload.name);
        if (failInsert) {
          return { data: null, error: { message: 'Temporary outage' } };
        }
        return {
          data: {
            id: COMP_UUID_1,
            name: payload.name,
            branches: payload.branches,
            min_wage_grade: payload.min_wage_grade,
            created_by: UID_A,
          },
          error: null,
        };
      },
      updateCompanyBranches: async () => ({ error: null }),
    };

    const first = await executeAddCustomCompany({
      coordinator,
      name: 'New RMG Ltd',
      branch: 'Unit 1',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
      createTempId: () => 'comp-temp-1',
    });
    assert.equal(first.ok, false);
    assert.equal(first.status, 'cloud_failed');
    assert.equal(first.dbSynced, false);
    assert.equal(first.savedLocally, true);
    assert.equal(store.state.companies.length, 1);
    store.state.profileCompanyId = 'comp-temp-1';

    // Retry succeeds -> replaces temp ID, no duplicate company created, status becomes synced.
    failInsert = false;
    const retry = await executeAddCustomCompany({
      coordinator,
      name: '  new  rmg ltd ',
      branch: 'unit 1',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(retry.ok, true);
    assert.equal(retry.status, 'synced');
    assert.equal(retry.dbSynced, true);
    assert.equal(retry.company.id, COMP_UUID_1);
    assert.deepEqual(retry.company.branches, ['Unit 1']);
    assert.equal(store.state.companies.length, 1);
    assert.equal(store.state.profileCompanyId, COMP_UUID_1);
    assert.deepEqual(insertedNames, ['New RMG Ltd', 'New RMG Ltd']);
  });

  it('does not falsely report a failed local branch as synced; retries safely without duplicates', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const row: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'Owned Garments',
      branches: ['Gazipur'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([row]);
    const store = createStore([row]);

    let failUpdate = true;
    const updatePayloads: string[][] = [];

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async (_id, branches) => {
        updatePayloads.push([...branches]);
        if (failUpdate) {
          return { error: { message: 'Network unavailable' } };
        }
        return { error: null };
      },
    };

    // Attempt 1 fails -> branch preserved locally, NOT confirmed synced.
    const r1 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'Tongi',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(r1.ok, false);
    assert.equal(r1.status, 'cloud_failed');
    assert.equal(r1.dbSynced, false);
    assert.equal(r1.savedLocally, true);
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['Gazipur', 'Tongi']);
    assert.equal(coordinator.isBranchConfirmedSynced(COMP_UUID_1, 'Tongi'), false);

    // Attempt 2 while cloud still fails -> MUST STILL return cloud_failed, NOT synced!
    const r2 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: '  tongi  ',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.status, 'cloud_failed');
    assert.equal(r2.dbSynced, false);
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['Gazipur', 'Tongi']);

    // Attempt 3 succeeds -> syncs once without duplicating Tongi.
    failUpdate = false;
    const r3 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'TONGI',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(r3.ok, true);
    assert.equal(r3.status, 'synced');
    assert.equal(r3.dbSynced, true);
    assert.equal(coordinator.isBranchConfirmedSynced(COMP_UUID_1, 'tongi'), true);
    assert.deepEqual(updatePayloads[updatePayloads.length - 1], ['Gazipur', 'Tongi']);

    // Attempt 4 is now confirmed synced -> returns synced with NO redundant DB call.
    const countBefore = updatePayloads.length;
    const r4 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'tongi',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(r4.status, 'synced');
    assert.equal(updatePayloads.length, countBefore);
  });

  it('protects shared/starter and foreign-owned companies from cloud updates and never reports local branches as synced', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const shared: CompanyWithProvenance = {
      id: COMP_SHARED_UUID,
      name: 'Shared Starter Factory',
      branches: ['Mirpur'],
      min_wage_grade: 'Grade 4',
      created_by: null,
    };
    const foreign: CompanyWithProvenance = {
      id: COMP_FOREIGN_UUID,
      name: 'Foreign Owned Factory',
      branches: ['Narayanganj'],
      min_wage_grade: 'Grade 4',
      created_by: UID_B,
    };
    coordinator.hydrateFromCloudRows([shared, foreign]);
    const store = createStore([shared, foreign]);
    let updateCalls = 0;

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async () => {
        updateCalls += 1;
        return { error: null };
      },
    };

    const s1 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_SHARED_UUID,
      branchName: 'Uttara',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(s1.status, 'local_only');
    assert.equal(s1.dbSynced, false);

    // Repeating the same branch on the shared company must STILL return local_only, NOT synced!
    const s2 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_SHARED_UUID,
      branchName: '  uttara ',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(s2.status, 'local_only');
    assert.equal(s2.dbSynced, false);

    const f1 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_FOREIGN_UUID,
      branchName: 'Fatullah',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(f1.status, 'local_only');
    assert.equal(f1.dbSynced, false);
    assert.equal(updateCalls, 0);
  });
});

describe('Phase 7.1.1 — Concurrent branch updates & account isolation', () => {
  it('serializes concurrent branch additions to the same company so neither branch is lost', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const row: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'Concurrent Factory',
      branches: ['A'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([row]);
    const store = createStore([row]);

    const firstEntered = createDeferred<void>();
    const releaseFirst = createDeferred<{ error: { message: string } | null }>();
    const cloudWrites: string[][] = [];

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async (_id, branches) => {
        cloudWrites.push([...branches]);
        if (cloudWrites.length === 1) {
          firstEntered.resolve();
          return releaseFirst.promise;
        }
        return { error: null };
      },
    };

    const pB = executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'B',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });

    await firstEntered.promise;

    // Enqueue C while B is delayed in flight — also via addCustomCompany branch path!
    const pC = executeAddCustomCompany({
      coordinator,
      name: 'Concurrent Factory',
      branch: 'C',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      findCompanyByName: store.findByName,
      getLatestCompany: store.getById,
      upsertLocalCompany: store.upsertCompany,
      upsertLocalBranches: store.upsertBranches,
    });

    // While B is in flight, C must not have issued a stale overwrite yet.
    assert.equal(cloudWrites.length, 1);

    // Release delayed B; C must run afterward and merge against ['A', 'B'] -> ['A', 'B', 'C'].
    releaseFirst.resolve({ error: null });
    const [resB, resC] = await Promise.all([pB, pC]);

    assert.equal(resB.status, 'synced');
    assert.equal(resC.status, 'synced');
    assert.deepEqual(cloudWrites, [
      ['A', 'B'],
      ['A', 'B', 'C'],
    ]);
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['A', 'B', 'C']);
  });

  it('recovers after a rejected branch write and never blocks subsequent additions', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const row: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'Resilient Factory',
      branches: ['A'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([row]);
    const store = createStore([row]);
    let shouldThrow = true;

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async () => {
        if (shouldThrow) throw new Error('Socket reset');
        return { error: null };
      },
    };

    const rFail = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'B',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(rFail.ok, false);
    assert.equal(rFail.status, 'cloud_failed');
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['A', 'B']);
    assert.equal(coordinator.isBranchConfirmedSynced(COMP_UUID_1, 'B'), false);

    shouldThrow = false;
    const rOk = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'C',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });
    assert.equal(rOk.ok, true);
    assert.equal(rOk.status, 'synced');
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['A', 'B', 'C']);
    assert.equal(coordinator.isBranchConfirmedSynced(COMP_UUID_1, 'B'), true);
    assert.equal(coordinator.isBranchConfirmedSynced(COMP_UUID_1, 'C'), true);
  });

  it('allows concurrent branch additions to different companies without blocking each other', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const row1: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'Factory One',
      branches: ['Main'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    const row2: CompanyWithProvenance = {
      id: COMP_UUID_2,
      name: 'Factory Two',
      branches: ['Main'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([row1, row2]);
    const store = createStore([row1, row2]);

    const c1Entered = createDeferred<void>();
    const releaseC1 = createDeferred<{ error: { message: string } | null }>();
    let c1Done = false;

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: UID_A }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async (companyId) => {
        if (companyId === COMP_UUID_1) {
          c1Entered.resolve();
          return releaseC1.promise;
        }
        return { error: null };
      },
    };

    const p1 = executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'North',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    }).then((res) => {
      c1Done = true;
      return res;
    });

    await c1Entered.promise;

    const r2 = await executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_2,
      branchName: 'South',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === UID_A,
      getLatestCompany: store.getById,
      upsertLocalBranches: store.upsertBranches,
    });

    // Factory Two completed immediately while Factory One is still paused in flight.
    assert.equal(c1Done, false);
    assert.equal(r2.status, 'synced');

    releaseC1.resolve({ error: null });
    const r1 = await p1;
    assert.equal(r1.status, 'synced');
    assert.deepEqual(store.getById(COMP_UUID_1)?.branches, ['Main', 'North']);
    assert.deepEqual(store.getById(COMP_UUID_2)?.branches, ['Main', 'South']);
  });

  it('prevents cross-account state mutation when account switches during an in-flight branch write', async () => {
    const coordinator = createCompanyPersistenceCoordinator();
    const rowA: CompanyWithProvenance = {
      id: COMP_UUID_1,
      name: 'User A Factory',
      branches: ['Old'],
      min_wage_grade: 'Grade 4',
      created_by: UID_A,
    };
    coordinator.hydrateFromCloudRows([rowA]);

    let activeUid = UID_A;
    let userBCompanyBranches = ['UserB-Branch'];
    const updateEntered = createDeferred<void>();
    const releaseUpdate = createDeferred<{ error: { message: string } | null }>();
    let mutatedAfterSwitch = false;
    let failureNotified = false;

    const client: CompanyCloudClient = {
      getSessionUser: async () => ({ id: activeUid }),
      insertCompany: async () => ({ data: null, error: null }),
      updateCompanyBranches: async () => {
        updateEntered.resolve();
        return releaseUpdate.promise;
      },
    };

    const pWrite = executeAddCompanyBranch({
      coordinator,
      companyId: COMP_UUID_1,
      branchName: 'UserA-New',
      initiatingUid: UID_A,
      cloudClient: client,
      isUserActive: (u) => u === activeUid,
      getLatestCompany: () => rowA,
      upsertLocalBranches: () => {
        mutatedAfterSwitch = true;
        userBCompanyBranches = ['CORRUPTED'];
      },
      onFailure: () => {
        failureNotified = true;
      },
    });

    await updateEntered.promise;

    // Account switches from User A to User B before User A's request returns.
    activeUid = UID_B;
    coordinator.invalidateUser(UID_A);

    releaseUpdate.resolve({ error: { message: 'Delayed error from old session' } });
    const res = await pWrite;

    assert.equal(res.ok, false);
    assert.equal(res.status, 'session_changed');
    assert.equal(res.dbSynced, false);
    assert.equal(res.savedLocally, false);
    assert.equal(mutatedAfterSwitch, false);
    assert.equal(failureNotified, false);
    assert.deepEqual(userBCompanyBranches, ['UserB-Branch']);
  });

  it('normalizes whitespace and case-insensitive duplicates across mergeUniqueBranches and distinguishes UI local_only toasts', () => {
    assert.deepEqual(
      mergeUniqueBranches(['  Gazipur   Unit '], ['gazipur unit', 'TONGI', '  tongi  ', '  ']),
      ['Gazipur Unit', 'TONGI']
    );

    const profilePage = readSource('src/pages/ProfilePage.tsx');
    assert.match(profilePage, /res\.status === 'local_only'/);
    assert.match(profilePage, /profile\.companySavedLocallyToast/);
    assert.match(profilePage, /profile\.branchSavedLocallyToast/);

    const onboardingPage = readSource('src/pages/OnboardingPage.tsx');
    assert.match(onboardingPage, /res\.status === 'local_only'/);
    assert.match(onboardingPage, /profile\.companySavedLocallyToast/);
    assert.match(onboardingPage, /profile\.branchSavedLocallyToast/);
  });
});
