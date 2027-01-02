import { RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuditLog, HostelSettings, User } from '../models';
import { inProperty } from '../config/scope';
import { generateToken } from './authController';

const label = z.string().trim().min(2).max(100);
const signup = z.object({
  name: label,
  email: z.string().trim().email().max(200).toLowerCase(),
  phone: z.string().trim().regex(/^\+?\d{10,15}$/, 'Use 10–15 digits, without spaces'),
  password: z.string().min(10).max(72).refine(
    p => Buffer.byteLength(p) <= 72 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /\d/.test(p),
    'Include uppercase, lowercase and a number, up to 72 bytes'
  ),
  hostelName: label,
  city: label,
}).strict();

export const registerOwner: RequestHandler = async (req, res) => {
  const parsed = signup.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    res.status(400).json({success:false,message:(issue.path[0] || 'Details') + ' — ' + issue.message});
    return;
  }
  const {name,email,phone,password,hostelName,city} = parsed.data;
  // A signup always gets a new portfolio. A matching name never claims an existing property.
  const hostel = randomUUID();
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await inProperty(hostel, () => mongoose.connection.transaction(async () => {
      const account = await User.create({name,email,phone,passwordHash,hostel,role:'SUPER_ADMIN'});
      const settings = await HostelSettings.create({hostel,portfolio:hostel,hostelName,city});
      await AuditLog.create({user:account._id,userName:name,userRole:account.role,action:'OWNER_SIGNUP',entity:'Hostel'});
      return {token:generateToken(account),user:{id:account._id,name,email,phone,hostel,role:account.role,settings}};
    }));
    res.status(201).json({success:true,...result});
  } catch (error:any) {
    if(error?.code===11000){
      res.status(409).json({success:false,message:'This email or mobile number is already registered. Sign in instead.'});
      return;
    }
    res.status(500).json({success:false,message:'Could not create the hostel. Try again.'});
  }
};
