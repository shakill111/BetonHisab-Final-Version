import test from 'node:test';
import assert from 'node:assert/strict';
import { LABOR_LAWS, WAGE_BOARD_2023_GRADES } from '../data/infoHubData';
import { computeWageRowTotal, filterLaborLaws, isValidWageBoardRow } from './infoHubHelpers';

test('filterLaborLaws filters matching English and Bengali topics cleanly', () => {
  assert.equal(filterLaborLaws(LABOR_LAWS, '').length, LABOR_LAWS.length);

  const maternity = filterLaborLaws(LABOR_LAWS, 'Maternity');
  assert.equal(maternity.length, 1);
  assert.equal(maternity[0].id, 'maternity-leave');

  const bnFestival = filterLaborLaws(LABOR_LAWS, 'উৎসব');
  assert.equal(bnFestival.length, 1);
  assert.equal(bnFestival[0].id, 'festival-holidays');

  const none = filterLaborLaws(LABOR_LAWS, 'zzznomatch999');
  assert.equal(none.length, 0);
});

test('2023 RMG Wage Board covers Grades 1 to 7 with exact 50% house rent and gross totals', () => {
  assert.equal(WAGE_BOARD_2023_GRADES.length, 7);
  assert.equal(WAGE_BOARD_2023_GRADES[0].gradeNumber, 1);
  assert.equal(WAGE_BOARD_2023_GRADES[6].gradeNumber, 7);
  assert.equal(WAGE_BOARD_2023_GRADES[6].totalGross, 12500);

  for (const row of WAGE_BOARD_2023_GRADES) {
    assert.equal(computeWageRowTotal(row), row.totalGross);
    assert.equal(isValidWageBoardRow(row), true);
  }
});
