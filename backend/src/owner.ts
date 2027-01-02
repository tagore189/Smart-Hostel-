import { inProperty } from './config/scope';
import { connectDB, closeDB } from './config/db';
import { User, HostelSettings, AuditLog } from './models';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import mongoose from 'mongoose';
async function main() {
  // Older Render services start with "npm run owner && npm start".
  // Never create or reset an account implicitly during a web service restart.
  if (process.env.RENDER === 'true' && !process.argv[2]) {
    console.log('Owner signup is in the app. Use npm start as the Render start command.');
    return;
  }
  if (process.argv[2] && !['bootstrap','recover'].includes(process.argv[2])) throw new Error();
  const e = z
    .object({
      MONGODB_URI: z.string().min(1),
      OWNER_EMAIL: z.string().email(),
      OWNER_PHONE: z.string().regex(/^\+?[0-9 ]{10,16}$/),
      OWNER_NAME: z.string().trim().min(2),
      OWNER_TEMP_PASSWORD: z
        .string()
        .min(16)
        .max(64)
        .regex(/^[!-~]+$/),
    })
    .parse(process.env);
  await connectDB();
  await mongoose.connection.transaction(async () => {
    const passwordHash = await bcrypt.hash(e.OWNER_TEMP_PASSWORD, 12);
    const user = await User.findOne({ role: 'SUPER_ADMIN', ...(process.argv[2] === 'recover' ? {email:e.OWNER_EMAIL.toLowerCase()} : {hostel:null}) });
    const temporaryUntil = new Date(Date.now() + 86400000);
    if (user) {
      if (process.argv[2] !== 'recover' || user.email !== e.OWNER_EMAIL.toLowerCase()) throw new Error();
      user.set({ passwordHash, temporaryUntil, mustChangePassword: true, version: user.version + 1 });
      await user.save();
    } else {
      if (process.argv[2] === 'recover') throw new Error();
      await User.create({
        role: 'SUPER_ADMIN',
        name: e.OWNER_NAME,
        email: e.OWNER_EMAIL,
        phone: e.OWNER_PHONE,
        passwordHash,
        temporaryUntil,
        mustChangePassword: true,
      });
    }
    if (!user) await HostelSettings.updateOne({ hostel: null }, { $setOnInsert: { hostel: null } }, { upsert: true });
    await inProperty(user?.hostel ?? null, () => AuditLog.create({ action: user ? 'OWNER_RECOVERY' : 'OWNER_SETUP', entity: 'User' }));
  });
  console.log('Owner password expires in 24 hours. Change it at first sign-in.');
}
main()
  .catch(() => {
    console.error('Owner operation refused. Check setup, account and database settings.');
    process.exitCode = 1;
  })
  .finally(closeDB);
