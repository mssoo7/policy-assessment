import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSheetRow, findMissingFields, getUserKey, toDate } from '../src/utils/transform.js';

const row = {
  agent: 'Alex Watson',
  userType: 'Active Client',
  policy_mode: '12',
  policy_number: 'YEEX9MOIBU7X',
  premium_amount: '1180.83',
  policy_type: 'Single',
  company_name: 'Integon Gen Ins Corp',
  category_name: 'Commercial Auto',
  policy_start_date: '11/02/2018',
  policy_end_date: '11/02/2019',
  account_name: 'Lura Lucca & Owen Dodson',
  email: ' MADLER@yahoo.ca ',
  gender: 'Female',
  firstname: 'Lura Lucca',
  phone: '8677356559',
  address: '170 MATTHEWS STREET',
  state: 'MO',
  zip: '03110-5138',
  dob: '05/30/1977',
};

test('toDate saves sheet dates as UTC midnight', () => {
  assert.equal(toDate('05/30/1977').toISOString(), '1977-05-30T00:00:00.000Z');
  assert.equal(toDate('2018-11-02').toISOString(), '2018-11-02T00:00:00.000Z');
});

test('toDate returns undefined for invalid dates', () => {
  for (const value of ['02/30/2020', 'not a date', '', undefined]) assert.equal(toDate(value), undefined);
});

test('mapSheetRow', () => {
  const item = mapSheetRow(row);
  assert.equal(item.agentName, 'Alex Watson');
  assert.equal(item.categoryName, 'Commercial Auto');
  assert.equal(item.companyName, 'Integon Gen Ins Corp');
  assert.equal(item.accountName, 'Lura Lucca & Owen Dodson');
  assert.equal(item.user.email, 'madler@yahoo.ca');
  assert.equal(item.user.zipCode, '03110-5138');
  assert.equal(item.policy.premiumAmount, 1180.83);
  assert.equal(item.policy.policyMode, 12);
  assert.equal(item.policy.policyStartDate.toISOString(), '2018-11-02T00:00:00.000Z');
  assert.equal(item.userKey, 'madler@yahoo.ca|Lura Lucca');
});

test('findMissingFields', () => {
  assert.deepEqual(findMissingFields(mapSheetRow(row)), []);
  const missing = findMissingFields(mapSheetRow({ ...row, policy_number: '', company_name: ' ' }));
  assert.deepEqual(missing, ['policy_number', 'company_name']);
});

test('getUserKey ignores email case but not the name', () => {
  assert.equal(getUserKey('A@B.com', 'Ann'), getUserKey('a@b.com ', 'Ann'));
  assert.notEqual(getUserKey('a@b.com', 'Ann'), getUserKey('a@b.com', 'Bob'));
});
