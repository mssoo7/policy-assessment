import { Router } from 'express';
import { z } from 'zod';
import { User, Policy, Account } from '../models/index.js';
import { validate } from '../middleware/validate.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();
const nameMatcher = (name) => new RegExp(RegExp.escape(name), 'i');

const searchSchema = z.object({
  username: z.string({ error: 'username is required' }).trim().min(1, 'username is required').max(100),
});

const aggregateSchema = z.object({
  username: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(20),
});

// "lura" finds "Lura Lucca"
router.get('/search', validate('query', searchSchema), async (req, res) => {
  const { username } = req.valid.query;

  const users = await User.find({ firstName: nameMatcher(username) }).limit(100).lean();
  if (!users.length) throw new HttpError(404, `No user found matching "${username}"`);

  const userIds = users.map((user) => user._id);
  const [policies, accounts] = await Promise.all([
    Policy.find({ userId: { $in: userIds } })
      .populate('policyCategoryId', 'categoryName')
      .populate('companyId', 'companyName')
      .populate('agentId', 'agentName')
      .sort({ policyStartDate: -1 })
      .lean(),
    Account.find({ userId: { $in: userIds } }).lean(),
  ]);

  const policiesByUser = Map.groupBy(policies, (policy) => String(policy.userId));
  const accountsByUser = Map.groupBy(accounts, (account) => String(account.userId));

  const results = users.map((user) => ({
    user,
    accounts: (accountsByUser.get(String(user._id)) ?? []).map((account) => account.accountName),
    policies: (policiesByUser.get(String(user._id)) ?? []).map((policy) => ({
      _id: policy._id,
      policyNumber: policy.policyNumber,
      policyStartDate: policy.policyStartDate,
      policyEndDate: policy.policyEndDate,
      premiumAmount: policy.premiumAmount,
      policyType: policy.policyType,
      category: policy.policyCategoryId?.categoryName,
      carrier: policy.companyId?.companyName,
      agent: policy.agentId?.agentName,
    })),
  }));

  res.json({ count: results.length, results });
});

router.get('/aggregate', validate('query', aggregateSchema), async (req, res) => {
  const { username, page, limit } = req.valid.query;

  const pipeline = [];
  // Filter first so only the matching users' policies are grouped
  if (username) {
    const userIds = await User.find({ firstName: nameMatcher(username) }).distinct('_id');
    pipeline.push({ $match: { userId: { $in: userIds } } });
  }

  pipeline.push(
    { $lookup: { from: 'lobs', localField: 'policyCategoryId', foreignField: '_id', as: 'lob' } },
    { $lookup: { from: 'carriers', localField: 'companyId', foreignField: '_id', as: 'carrier' } },
    { $unwind: { path: '$lob', preserveNullAndEmptyArrays: true } },
    { $unwind: { path: '$carrier', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$userId',
        totalPolicies: { $sum: 1 },
        totalPremium: { $sum: { $ifNull: ['$premiumAmount', 0] } },
        firstPolicyStart: { $min: '$policyStartDate' },
        lastPolicyEnd: { $max: '$policyEndDate' },
        categories: { $addToSet: '$lob.categoryName' },
        carriers: { $addToSet: '$carrier.companyName' },
        policies: {
          $push: {
            policyNumber: '$policyNumber',
            policyStartDate: '$policyStartDate',
            policyEndDate: '$policyEndDate',
            premiumAmount: '$premiumAmount',
            category: '$lob.categoryName',
            carrier: '$carrier.companyName',
          },
        },
      },
    },
    { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
    { $unwind: '$user' },
    {
      $project: {
        _id: 0,
        userId: '$_id',
        firstName: '$user.firstName',
        email: '$user.email',
        totalPolicies: 1,
        totalPremium: { $round: ['$totalPremium', 2] },
        firstPolicyStart: 1,
        lastPolicyEnd: 1,
        categories: 1,
        carriers: 1,
        policies: 1,
      },
    },
    { $sort: { totalPolicies: -1, firstName: 1 } },
    {
      $facet: {
        data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: 'count' }],
      },
    }
  );

  const [result] = await Policy.aggregate(pipeline);
  res.json({ page, limit, totalUsers: result.total[0]?.count ?? 0, data: result.data });
});

export default router;
