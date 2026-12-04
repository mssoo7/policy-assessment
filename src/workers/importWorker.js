// Runs in a worker thread so a big import does not block the API.
import { parentPort, workerData } from 'node:worker_threads';
import mongoose from 'mongoose';
import { parseFile } from '../utils/parseFile.js';
import { mapSheetRow, findMissingFields, getUserKey } from '../utils/transform.js';
import { Agent, User, Account, LOB, Carrier, Policy } from '../models/index.js';

const POLICY_BATCH_SIZE = 1000;

const sendProgress = (stage, details = {}) => parentPort.postMessage({ type: 'progress', stage, ...details });
const unique = (values) => [...new Set(values.filter(Boolean))];

// Inserts missing names and returns a Map of name -> _id
async function upsertNames(Model, field, names) {
  if (names.length) {
    const operations = names.map((name) => ({
      updateOne: { filter: { [field]: name }, update: { $setOnInsert: { [field]: name } }, upsert: true },
    }));
    await Model.bulkWrite(operations, { ordered: false });
  }
  const docs = await Model.find({ [field]: { $in: names } }, { [field]: 1 }).lean();
  return new Map(docs.map((doc) => [doc[field], doc._id]));
}

async function upsertUsers(items) {
  const usersByKey = new Map(items.map((item) => [item.userKey, item.user]));
  const users = [...usersByKey.values()];

  const operations = users.map((user) => ({
    updateOne: { filter: { email: user.email ?? null, firstName: user.firstName }, update: { $set: user }, upsert: true },
  }));
  await User.bulkWrite(operations, { ordered: false });

  const docs = await User.find({ firstName: { $in: users.map((user) => user.firstName) } }, { email: 1, firstName: 1 }).lean();
  return new Map(docs.map((doc) => [getUserKey(doc.email, doc.firstName), doc._id]));
}

async function upsertAccounts(items, userIds) {
  const accountKey = (accountName, userId) => `${accountName}|${userId}`;
  const operations = new Map();

  for (const item of items) {
    const userId = userIds.get(item.userKey);
    if (!item.accountName || !userId) continue;
    operations.set(accountKey(item.accountName, userId), {
      updateOne: {
        filter: { accountName: item.accountName, userId },
        update: { $setOnInsert: { accountName: item.accountName, userId } },
        upsert: true,
      },
    });
  }
  if (operations.size) await Account.bulkWrite([...operations.values()], { ordered: false });

  const docs = await Account.find({ userId: { $in: [...userIds.values()] } }, { accountName: 1, userId: 1 }).lean();
  const accountIds = new Map(docs.map((doc) => [accountKey(doc.accountName, doc.userId), doc._id]));
  return { accountIds, accountKey, count: operations.size };
}

async function importFile({ filePath, mongoUri }) {
  const startedAt = Date.now();
  await mongoose.connect(mongoUri);
  await Promise.all([Agent, User, Account, LOB, Carrier, Policy].map((Model) => Model.init()));

  const rows = await parseFile(filePath);
  sendProgress('parsed', { rows: rows.length });

  const items = [];
  const skipped = [];
  rows.forEach((row, index) => {
    const item = mapSheetRow(row);
    const missing = findMissingFields(item);
    if (missing.length) skipped.push({ line: index + 2, missing }); // +2: header row and 1-based lines
    else items.push(item);
  });

  const [agentIds, lobIds, carrierIds] = await Promise.all([
    upsertNames(Agent, 'agentName', unique(items.map((item) => item.agentName))),
    upsertNames(LOB, 'categoryName', unique(items.map((item) => item.categoryName))),
    upsertNames(Carrier, 'companyName', unique(items.map((item) => item.companyName))),
  ]);
  sendProgress('lookups', { agents: agentIds.size, lobs: lobIds.size, carriers: carrierIds.size });

  const userIds = await upsertUsers(items);
  sendProgress('users', { users: userIds.size });

  const { accountIds, accountKey, count: accountCount } = await upsertAccounts(items, userIds);
  sendProgress('accounts', { accounts: accountCount });

  // Upsert by policy number, so uploading the same file twice does not duplicate anything
  const policyOperations = items.map((item) => {
    const userId = userIds.get(item.userKey);
    return {
      updateOne: {
        filter: { policyNumber: item.policy.policyNumber },
        update: {
          $set: {
            ...item.policy,
            policyCategoryId: lobIds.get(item.categoryName),
            companyId: carrierIds.get(item.companyName),
            userId,
            agentId: agentIds.get(item.agentName),
            accountId: accountIds.get(accountKey(item.accountName, userId)),
          },
        },
        upsert: true,
      },
    };
  });

  let inserted = 0;
  let updated = 0;
  for (let start = 0; start < policyOperations.length; start += POLICY_BATCH_SIZE) {
    const result = await Policy.bulkWrite(policyOperations.slice(start, start + POLICY_BATCH_SIZE), { ordered: false });
    inserted += result.upsertedCount;
    updated += result.modifiedCount;
    sendProgress('policies', { done: Math.min(start + POLICY_BATCH_SIZE, policyOperations.length), total: policyOperations.length });
  }

  await mongoose.disconnect();

  return {
    rowsInFile: rows.length,
    rowsImported: items.length,
    rowsSkipped: skipped.length,
    skipped: skipped.slice(0, 50),
    collections: {
      agents: agentIds.size,
      lobs: lobIds.size,
      carriers: carrierIds.size,
      users: userIds.size,
      accounts: accountCount,
      policiesInserted: inserted,
      policiesUpdated: updated,
    },
    durationMs: Date.now() - startedAt,
  };
}

try {
  parentPort.postMessage({ type: 'done', summary: await importFile(workerData) });
} catch (error) {
  await mongoose.disconnect().catch(() => {});
  parentPort.postMessage({ type: 'error', error: error.message });
}
