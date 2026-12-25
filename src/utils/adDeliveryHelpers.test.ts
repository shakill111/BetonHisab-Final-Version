import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectAdDeviceType,
  getAdScheduleStatus,
  getEligibleAdsForSlot,
  normalizeAdsConfig,
  selectAdFromEligible,
} from './adDeliveryHelpers';
import type { AdPlacement } from '../types/rmg';

const sampleAds: AdPlacement[] = [
  {
    id: 'ad-low',
    title: 'Low Priority Banner',
    description: 'desc',
    image_url: '',
    target_url: '/info',
    placement: 'dashboard',
    is_active: true,
  },
  {
    id: 'ad-high',
    title: 'High Priority Banner',
    description: 'desc',
    image_url: '',
    target_url: '/calculator',
    placement: 'dashboard',
    is_active: true,
  },
  {
    id: 'ad-scheduled',
    title: 'Future Campaign',
    description: 'desc',
    image_url: '',
    target_url: '/leaves',
    placement: 'dashboard',
    is_active: true,
  },
  {
    id: 'ad-expired',
    title: 'Old Campaign',
    description: 'desc',
    image_url: '',
    target_url: '/reports',
    placement: 'dashboard',
    is_active: true,
  },
  {
    id: 'ad-paused',
    title: 'Paused Banner',
    description: 'desc',
    image_url: '',
    target_url: '/info',
    placement: 'dashboard',
    is_active: false,
  },
];

test('adDeliveryHelpers: normalizes legacy ads_config with safe dynamic defaults', () => {
  const cfg = normalizeAdsConfig({
    enabled: true,
    max_frequency_per_day: 99,
    allowed_devices: ['mobile', 'invalid'],
    show_in_demo: false,
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.max_frequency_per_day, 20);
  assert.deepEqual(cfg.allowed_devices, ['mobile']);
  assert.deepEqual(cfg.allowed_slots, ['dashboard', 'history', 'payslip']);
  assert.equal(cfg.rotation_mode, 'priority');
  assert.equal(cfg.allow_dismiss, false);
  assert.deepEqual(cfg.placement_meta, {});
});

test('adDeliveryHelpers: computes schedule statuses accurately', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  assert.equal(getAdScheduleStatus({ is_active: false }, undefined, now), 'paused');
  assert.equal(
    getAdScheduleStatus({ is_active: true }, { start_at: '2026-12-26T00:00:00Z' }, now),
    'scheduled'
  );
  assert.equal(
    getAdScheduleStatus({ is_active: true }, { end_at: '2026-12-24T00:00:00Z' }, now),
    'expired'
  );
  assert.equal(
    getAdScheduleStatus(
      { is_active: true },
      { start_at: '2026-12-24T00:00:00Z', end_at: '2026-12-26T00:00:00Z' },
      now
    ),
    'live'
  );
});

test('adDeliveryHelpers: enforces enabled, demo, frequency 0, slots, devices, schedules, and priority sort', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const basePolicy = normalizeAdsConfig({
    enabled: true,
    max_frequency_per_day: 3,
    allowed_devices: ['mobile', 'desktop'],
    allowed_slots: ['dashboard'],
    rotation_mode: 'priority',
    show_in_demo: false,
    placement_meta: {
      'ad-low': { priority: 5, devices: ['mobile', 'desktop'] },
      'ad-high': { priority: 50, devices: ['mobile'] },
      'ad-scheduled': { start_at: '2026-12-30T00:00:00Z' },
      'ad-expired': { end_at: '2026-12-20T00:00:00Z' },
    },
  });

  // Disabled global policy
  assert.deepEqual(
    getEligibleAdsForSlot({
      ads: sampleAds,
      policy: { ...basePolicy, enabled: false },
      placement: 'dashboard',
      device: 'mobile',
      isDemoAccount: false,
      nowMs: now,
    }),
    []
  );

  // Demo blocked
  assert.deepEqual(
    getEligibleAdsForSlot({
      ads: sampleAds,
      policy: basePolicy,
      placement: 'dashboard',
      device: 'mobile',
      isDemoAccount: true,
      nowMs: now,
    }),
    []
  );

  // Cap = 0 blocks ads
  assert.deepEqual(
    getEligibleAdsForSlot({
      ads: sampleAds,
      policy: { ...basePolicy, max_frequency_per_day: 0 },
      placement: 'dashboard',
      device: 'mobile',
      isDemoAccount: false,
      nowMs: now,
    }),
    []
  );

  // Disallowed slot
  assert.deepEqual(
    getEligibleAdsForSlot({
      ads: sampleAds,
      policy: basePolicy,
      placement: 'payslip',
      device: 'mobile',
      isDemoAccount: false,
      nowMs: now,
    }),
    []
  );

  // Mobile gets both high and low sorted by priority descending
  const mobileEligible = getEligibleAdsForSlot({
    ads: sampleAds,
    policy: basePolicy,
    placement: 'dashboard',
    device: 'mobile',
    isDemoAccount: false,
    nowMs: now,
  });
  assert.deepEqual(
    mobileEligible.map((a) => a.id),
    ['ad-high', 'ad-low']
  );

  // Desktop only gets ad-low (ad-high targets mobile only)
  const desktopEligible = getEligibleAdsForSlot({
    ads: sampleAds,
    policy: basePolicy,
    placement: 'dashboard',
    device: 'desktop',
    isDemoAccount: false,
    nowMs: now,
  });
  assert.deepEqual(
    desktopEligible.map((a) => a.id),
    ['ad-low']
  );
});

test('adDeliveryHelpers: rotation modes and device detection work deterministically', () => {
  const pair = sampleAds.slice(0, 2);
  assert.equal(selectAdFromEligible({ eligible: pair, rotationMode: 'priority' })?.id, 'ad-low');
  assert.equal(selectAdFromEligible({ eligible: pair, rotationMode: 'round_robin', rotationSeed: 0 })?.id, 'ad-low');
  assert.equal(selectAdFromEligible({ eligible: pair, rotationMode: 'round_robin', rotationSeed: 1 })?.id, 'ad-high');
  assert.equal(selectAdFromEligible({ eligible: pair, rotationMode: 'round_robin', rotationSeed: 2 })?.id, 'ad-low');
  assert.equal(selectAdFromEligible({ eligible: pair, rotationMode: 'random', rotationSeed: 0.75 })?.id, 'ad-high');
  assert.equal(detectAdDeviceType(390), 'mobile');
  assert.equal(detectAdDeviceType(800), 'tablet');
  assert.equal(detectAdDeviceType(1280), 'desktop');
});
