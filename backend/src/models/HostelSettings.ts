import mongoose, { Document, Schema } from 'mongoose';

export interface IHostelSettings extends Document {
  portfolio?: string|null;
  hostel?: string|null;
  hostelName: string;
  tagline: string;
  doorOrPlotNumber: string;
  streetName: string;
  locality: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
  phonePrimary: string;
  phoneWarden: string;
  phoneSecurity: string;
  emailContact: string;
  standardMonthlyRent: number;
  securityDepositAmount: number;
  breakfastTiming: string;
  lunchTiming: string;
  dinnerTiming: string;
  rules: string[];
}

const HostelSettingsSchema = new Schema<IHostelSettings>(
  {
    portfolio: {type:String,default:null,immutable:true,index:true},
    hostel: {type:String,default:null,unique:true},
    hostelName: { type: String, default: 'Smart Hostel', required: true },
    tagline: { type: String, default: 'Your hostel, in one place' },
    doorOrPlotNumber: { type: String, default: '' },
    streetName: { type: String, default: '' },
    locality: { type: String, default: '' },
    landmark: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pincode: { type: String, default: '' },
    country: { type: String, default: 'India' },
    phonePrimary: { type: String, default: '' },
    phoneWarden: { type: String, default: '' },
    phoneSecurity: { type: String, default: '' },
    emailContact: { type: String, default: '' },
    standardMonthlyRent: { type: Number, default: 8000 },
    securityDepositAmount: { type: Number, default: 10000 },
    breakfastTiming: { type: String, default: '8:00 AM – 10:00 AM' },
    lunchTiming: { type: String, default: '12:30 PM – 2:30 PM' },
    dinnerTiming: { type: String, default: '7:30 PM – 9:30 PM' },
    rules: [
      {
        type: String,
      },
    ],
  },
  { timestamps: true }
);

export const HostelSettings = mongoose.model<IHostelSettings>('HostelSettings', HostelSettingsSchema);
