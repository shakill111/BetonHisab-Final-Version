import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';
import {
  assertAuthenticatedSupabaseMutation,
  buildAccountBackupPayload,
  doesLocalAccountHavePassword,
  extractSupabaseErrorMessage,
  formatBackupFilename,
  shouldRequireCurrentPasswordForChange,
  validateAndPrepareLocalEmailChange,
  validateAndPrepareLocalPasswordChange,
} from './accountSecurityHelpers';
import {
  DEMO_WORKER_EMAIL,
  DEMO_WORKER_ID,
  createDefaultNotificationPrefs,
  type LocalRegisteredAccount,
} from './authSessionHelpers';
import { createBlankProfile } from './profileHydrationHelpers';

const baseAccounts: LocalRegisteredAccount[] = [
  {
    email: DEMO_WORKER_EMAIL,
    role: 'worker',
    hasCompletedProfile: true,
    userId: DEMO_WORKER_ID,
    isLocalDemo: true,
  },
  {
    email: 'sumi@example.com',
    role: 'worker',
    hasCompletedProfile: true,
    userId: 'worker-100',
  },
  {
    email: 'other@example.com',
    role: 'worker',
    hasCompletedProfile: false,
    userId: 'worker-200',
  },
  {
    email: 'google.worker@betonhisab.bd',
    role: 'worker',
    hasCompletedProfile: true,
    userId: 'worker-google-1',
  },
];

describe('validateAndPrepareLocalEmailChange', () => {
  it('blocks email modification on the demo worker account', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalEmailChange({
          currentUserId: DEMO_WORKER_ID,
          currentEmail: DEMO_WORKER_EMAIL,
          newEmail: 'new@example.com',
          currentPassword: '',
          registeredAccounts: baseAccounts,
        }),
      /DEMO_ACCOUNT_IMMUTABLE/
    );
  });

  it('rejects malformed email addresses', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalEmailChange({
          currentUserId: 'worker-100',
          currentEmail: 'sumi@example.com',
          newEmail: 'not-an-email',
          currentPassword: '',
          registeredAccounts: baseAccounts,
        }),
      /INVALID_EMAIL/
    );
  });

  it('rejects changing to the exact same normalized email', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalEmailChange({
          currentUserId: 'worker-100',
          currentEmail: 'sumi@example.com',
          newEmail: '  SUMI@example.com ',
          currentPassword: '',
          registeredAccounts: baseAccounts,
        }),
      /SAME_EMAIL/
    );
  });

  it('blocks duplicate email collision against another registered account', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalEmailChange({
          currentUserId: 'worker-100',
          currentEmail: 'sumi@example.com',
          newEmail: 'OTHER@example.com',
          currentPassword: '',
          registeredAccounts: baseAccounts,
        }),
      /EMAIL_ALREADY_EXISTS/
    );
  });

  it('updates matching local account email cleanly without storing any password', () => {
    const result = validateAndPrepareLocalEmailChange({
      currentUserId: 'worker-100',
      currentEmail: 'sumi@example.com',
      newEmail: ' Sumi.Updated@Example.COM ',
      currentPassword: '',
      registeredAccounts: baseAccounts,
    });

    assert.equal(result.updatedEmail, 'sumi.updated@example.com');
    const updatedAcc = result.updatedAccounts.find((a) => a.userId === 'worker-100');
    assert.equal(updatedAcc?.email, 'sumi.updated@example.com');
    assert.equal('password' in (updatedAcc ?? {}), false);
    assert.equal(result.updatedAccounts.find((a) => a.userId === 'worker-200')?.email, 'other@example.com');
  });
});

describe('local password storage disabled & recovery/reauth policy', () => {
  it('blocks password modification on the demo worker account', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalPasswordChange({
          currentUserId: DEMO_WORKER_ID,
          currentEmail: DEMO_WORKER_EMAIL,
          currentPassword: '',
          newPassword: 'newpassword123',
          registeredAccounts: baseAccounts,
        }),
      /DEMO_ACCOUNT_IMMUTABLE/
    );
  });

  it('rejects short passwords under 6 characters', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalPasswordChange({
          currentUserId: 'worker-100',
          currentEmail: 'sumi@example.com',
          currentPassword: '',
          newPassword: '12345',
          registeredAccounts: baseAccounts,
        }),
      /PASSWORD_TOO_SHORT/
    );
  });

  it('forbids storing plaintext passwords in browser localStorage', () => {
    assert.throws(
      () =>
        validateAndPrepareLocalPasswordChange({
          currentUserId: 'worker-100',
          currentEmail: 'sumi@example.com',
          currentPassword: '',
          newPassword: 'newStrongPass9!',
          registeredAccounts: baseAccounts,
        }),
      /LOCAL_PASSWORD_STORAGE_DISABLED/
    );
    assert.equal(doesLocalAccountHavePassword(baseAccounts, 'worker-100', 'sumi@example.com'), false);
    assert.equal(
      doesLocalAccountHavePassword(baseAccounts, 'worker-google-1', 'google.worker@betonhisab.bd'),
      false
    );
  });

  it('skips current-password check only for PASSWORD_RECOVERY, demo, or OAuth-only users', () => {
    assert.equal(
      shouldRequireCurrentPasswordForChange({
        isPasswordRecovery: true,
        isDemo: false,
        hasEmailIdentity: true,
      }),
      false
    );
    assert.equal(
      shouldRequireCurrentPasswordForChange({
        isPasswordRecovery: false,
        isDemo: false,
        hasEmailIdentity: true,
      }),
      true
    );
    assert.equal(
      shouldRequireCurrentPasswordForChange({
        isPasswordRecovery: false,
        isDemo: false,
        hasEmailIdentity: false,
      }),
      false
    );
    assert.equal(
      shouldRequireCurrentPasswordForChange({
        isPasswordRecovery: false,
        isDemo: true,
        hasEmailIdentity: true,
      }),
      false
    );
  });
});

describe('Supabase mutation guard & error extraction', () => {
  it('requires a valid authenticated UUID for Supabase mutations', () => {
    const validUid = '11111111-1111-4111-8111-111111111111';
    assert.deepEqual(assertAuthenticatedSupabaseMutation(true, validUid), {
      requiresDb: true,
      safeUserId: validUid,
    });
    assert.deepEqual(assertAuthenticatedSupabaseMutation(true, DEMO_WORKER_ID), {
      requiresDb: false,
      safeUserId: DEMO_WORKER_ID,
    });
    assert.throws(
      () => assertAuthenticatedSupabaseMutation(true, 'not-a-uuid'),
      /AUTH_SESSION_REQUIRED/
    );
    assert.throws(() => assertAuthenticatedSupabaseMutation(true, null), /AUTH_SESSION_REQUIRED/);
  });

  it('extracts clean Supabase error messages without silent empty success', () => {
    assert.equal(extractSupabaseErrorMessage({ message: 'permission denied' }, 'fallback'), 'permission denied');
    assert.equal(extractSupabaseErrorMessage({}, 'fallback'), 'fallback');
    assert.equal(extractSupabaseErrorMessage(null, 'fallback'), 'fallback');
  });
});

describe('backup payload & filename helpers', () => {
  it('builds a clean backup payload without any password or registeredAccounts secrets', () => {
    const profile = { ...createBlankProfile('worker-100'), full_name: 'Sumi Begum' };
    const payload = buildAccountBackupPayload({
      userId: 'worker-100',
      email: 'sumi@example.com',
      profile,
      attendance: [],
      overtime: [],
      leaves: [],
      paySlips: [],
      holidayCompensationTarget: 2,
      notificationPrefs: createDefaultNotificationPrefs(),
      exportedAt: '2026-12-12T10:00:00.000Z',
    });

    const serialized = JSON.stringify(payload);
    assert.equal(payload.app, 'BetonHisab');
    assert.equal(payload.account.email, 'sumi@example.com');
    assert.equal(serialized.includes('password'), false);
    assert.equal(serialized.includes('registeredAccounts'), false);
    assert.equal(formatBackupFilename('2026-12-12'), 'BetonHisab_Backup_2026-12-12.json');
  });
});

describe('static SQL migration 010 sanity check (NOT live DB verification)', () => {
  it('contains privilege-escalation trigger, notification is_global guard, and search_path hardening', () => {
    const sqlPath = resolve(
      process.cwd(),
      'supabase/migrations/20261219_010_phase1_security_and_rls_hardening.sql'
    );
    const sql = readFileSync(sqlPath, 'utf8');
    assert.equal(sql.includes('prevent_user_privilege_escalation'), true);
    assert.equal(sql.includes('new.is_banned is distinct from old.is_banned'), true);
    assert.equal(sql.includes('new.role is distinct from old.role'), true);
    assert.equal(sql.includes('is_global = false'), true);
    assert.equal(sql.includes('to authenticated'), true);
    assert.equal(sql.includes('set search_path = public'), true);
  });
});
