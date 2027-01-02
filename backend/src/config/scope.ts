import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';

// Missing/null belongs to the original property, including legacy documents.
const context = new AsyncLocalStorage<{ hostel: string | null }>();
export const primary = 'primary';
export const property = () => context.getStore()?.hostel ?? null;
export const inProperty = <T>(hostel: string | null, action: () => T) => context.run({ hostel }, action);

export function scoped(schema: mongoose.Schema<any>) {
  schema.add({ hostel: { type: String, immutable: true, default: property, index: true } });
  schema.pre(/^(find|countDocuments|update|delete|replace)/, function (this: any) {
    this.where({ hostel: property() });
  });
  schema.pre('save', function (this: any) {
    if ((this.hostel ?? null) !== property()) throw new Error('Invalid property context');
  });
  schema.pre('aggregate', function () {
    this.pipeline().unshift({ $match: { hostel: property() } });
  });
}
