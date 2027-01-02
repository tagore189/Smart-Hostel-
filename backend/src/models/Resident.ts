import {scoped} from '../config/scope';
import mongoose, { Document, Schema } from 'mongoose';

export interface IEmergencyContact {
  name: string;
  relation: string;
  phone: string;
}

export interface IResident extends Document {
  user: mongoose.Types.ObjectId;
  name: string;
  phone: string;
  email: string;
  room?: mongoose.Types.ObjectId;
  roomNumber: string;
  bed?: mongoose.Types.ObjectId;
  bedCode: string;
  floorNumber: number;
  wing: string;
  kycVerified: boolean;
  checkedIn: boolean;
  joiningDate: Date;
  agreementStartDate: Date;
  agreementEndDate: Date;
  monthlyRent: number;
  securityDeposit: number;
  agreementType: string;
  emergencyContact: IEmergencyContact;
  bloodGroup: string;
  workOrCollege: string;
  homeAddress: string;
  photo?: string;
  mealPreference?:string;
  remindedFor?:Date;
  checkedOutAt?: Date;
  status: 'ACTIVE' | 'PENDING' | 'VACATED';
  createdAt: Date;
  updatedAt: Date;
}

const ResidentSchema = new Schema<IResident>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    room: { type: Schema.Types.ObjectId, ref: 'Room', index: true },
    roomNumber: { type: String, default: '' },
    bed: { type: Schema.Types.ObjectId, ref: 'Bed' },
    bedCode: { type: String, default: '' },
    floorNumber: { type: Number, default: 0 },
    wing: { type: String, default: 'Wing A' },
    kycVerified: { type: Boolean, default: false },
    checkedIn: { type: Boolean, default: true },
    joiningDate: { type: Date, default: Date.now },
    agreementStartDate: { type: Date, default: Date.now },
    agreementEndDate: { type: Date },
    monthlyRent: { type: Number, default: 8000 },
    securityDeposit: { type: Number, default: 10000 },
    agreementType: { type: String, default: '' },
    emergencyContact: {
      name: { type: String, default: '' },
      relation: { type: String, default: '' },
      phone: { type: String, default: '' },
    },
    workOrCollege: { type: String, default: '' },
    bloodGroup: { type: String, default: '' },
    photo: {type:String,select:false},
    mealPreference:{type:String,enum:["Vegetarian","Non-vegetarian","No preference"]},
    remindedFor:Date,
    checkedOutAt: Date,
    homeAddress: { type: String, default: '' },
    status: { type: String, enum: ['ACTIVE', 'PENDING', 'VACATED'], default: 'ACTIVE' },
  },
  { timestamps: true }
);

scoped(ResidentSchema);
export const Resident = mongoose.model<IResident>('Resident', ResidentSchema);
