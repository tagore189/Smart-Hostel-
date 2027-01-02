import {scoped} from '../config/scope';
import mongoose, { Document, Schema } from 'mongoose';

export type BedStatus = 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'RESERVED';

export interface IBed extends Document {
  room: mongoose.Types.ObjectId;
  roomNumber: string;
  bedCode: string; // 'A', 'B', 'C', 'D'
  status: BedStatus;
  currentResident?: mongoose.Types.ObjectId;
  monthlyRent: number;
  reservedFor?: string;
}

const BedSchema = new Schema<IBed>(
  {
    room: { type: Schema.Types.ObjectId, ref: 'Room', required: true, index: true },
    roomNumber: { type: String, required: true },
    bedCode: { type: String, required: true },
    status: {
      type: String,
      enum: ['AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'RESERVED'],
      default: 'AVAILABLE',
      index: true,
    },
    currentResident: { type: Schema.Types.ObjectId, ref: 'Resident' },
    reservedFor: String,
    monthlyRent: { type: Number, default: 8000 },
  },
  { timestamps: true }
);

BedSchema.index({ room: 1, bedCode: 1 }, { unique: true });

scoped(BedSchema);
BedSchema.index({currentResident:1},{unique:true,partialFilterExpression:{currentResident:{$type:'objectId'}}});
export const Bed = mongoose.model<IBed>('Bed', BedSchema);
