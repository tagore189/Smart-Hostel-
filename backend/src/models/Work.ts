import mongoose, { Schema } from 'mongoose';
import { scoped } from '../config/scope';
const entry = new Schema(
  {
    kind: { type: String, required: true, enum: ['duty', 'task', 'meal', 'waste'] },
    date: { type: String, required: true },
    person: Schema.Types.ObjectId,
    label: String,
    state: String,
    note: String,
    quantity: Number,
    author: String,
    key: String,
  },
  { timestamps: true },
);
scoped(entry);
entry.index({ hostel: 1, kind: 1, date: 1 });
entry.index({ hostel: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });
export const Entry = mongoose.model('WorkEntry', entry);
