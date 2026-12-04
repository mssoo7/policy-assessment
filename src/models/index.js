import mongoose from 'mongoose';
import { WEEKDAYS } from '../utils/weeklySchedule.js';

const { Schema, model } = mongoose;
const { ObjectId } = Schema.Types;
const withTimestamps = { timestamps: true };

const agentSchema = new Schema(
  { agentName: { type: String, required: true, unique: true, trim: true } },
  withTimestamps
);

const userSchema = new Schema(
  {
    firstName: { type: String, required: true, trim: true },
    dob: Date,
    address: String,
    phone: String,
    state: String,
    zipCode: String,
    email: { type: String, lowercase: true, trim: true },
    gender: String,
    userType: String,
  },
  withTimestamps
);
// Emails are shared by different people in the sheet, so email + name is the unique key
userSchema.index({ email: 1, firstName: 1 }, { unique: true });
userSchema.index({ firstName: 1 });

const accountSchema = new Schema(
  {
    accountName: { type: String, required: true, trim: true },
    userId: { type: ObjectId, ref: 'User', required: true },
  },
  withTimestamps
);
accountSchema.index({ accountName: 1, userId: 1 }, { unique: true });

const lobSchema = new Schema(
  { categoryName: { type: String, required: true, unique: true, trim: true } },
  withTimestamps
);

const carrierSchema = new Schema(
  { companyName: { type: String, required: true, unique: true, trim: true } },
  withTimestamps
);

const policySchema = new Schema(
  {
    policyNumber: { type: String, required: true, unique: true, trim: true },
    policyStartDate: Date,
    policyEndDate: Date,
    policyCategoryId: { type: ObjectId, ref: 'LOB', required: true },
    companyId: { type: ObjectId, ref: 'Carrier', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    agentId: { type: ObjectId, ref: 'Agent' },
    accountId: { type: ObjectId, ref: 'Account' },
    premiumAmount: Number,
    policyType: String,
    policyMode: Number,
  },
  withTimestamps
);
policySchema.index({ userId: 1 });

// Weekly schedule: send `message` every `day` at `time`
const scheduledMessageSchema = new Schema(
  {
    message: { type: String, required: true, trim: true, maxlength: 5000 },
    day: { type: String, required: true, enum: WEEKDAYS },
    time: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    timeZone: { type: String, required: true },
    nextRunAt: { type: Date, required: true },
    lastRunAt: Date,
    runCount: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  withTimestamps
);
scheduledMessageSchema.index({ active: 1, nextRunAt: 1 });

const messageSchema = new Schema(
  {
    message: { type: String, required: true },
    scheduledFor: Date,
    scheduledMessageId: { type: ObjectId, ref: 'ScheduledMessage' },
  },
  withTimestamps
);
// One message per schedule run, even if the run is retried
messageSchema.index(
  { scheduledMessageId: 1, scheduledFor: 1 },
  { unique: true, partialFilterExpression: { scheduledMessageId: { $exists: true } } }
);

export const Agent = model('Agent', agentSchema);
export const User = model('User', userSchema);
export const Account = model('Account', accountSchema);
export const LOB = model('LOB', lobSchema);
export const Carrier = model('Carrier', carrierSchema);
export const Policy = model('Policy', policySchema);
export const ScheduledMessage = model('ScheduledMessage', scheduledMessageSchema);
export const Message = model('Message', messageSchema);
