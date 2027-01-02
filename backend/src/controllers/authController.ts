import { inProperty, property } from '../config/scope';
import { HostelSettings } from '../models/HostelSettings';
import { revokeSockets } from '../services/socket';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { User, IUser } from '../models/User';
import { Resident } from '../models/Resident';
import { env } from '../config/env';
import { AuthRequest } from '../middleware/auth';
import bcrypt from 'bcryptjs';

export const generateToken = (user: IUser): string => {
  return jwt.sign(
    {
      id: user._id,
      version: user.version,
      email: user.email,
      role: user.role,
      name: user.name,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
  );
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { identifier, password } = req.body; // identifier can be email or phone
    if (
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      typeof password !== 'string' ||
      !password ||
      Buffer.byteLength(password) > 72
    ) {
      res.status(400).json({ success: false, message: 'Email/Phone and password are required.' });
      return;
    }

    const user = await User.findOne({
      $or: [{ email: identifier.toLowerCase().trim() }, { phone: identifier.trim() }],
    });

    if (!user) {
      res.status(401).json({ success: false, message: 'Invalid credentials.' });
      return;
    }

    if (
      !user.isActive ||
      (user.role === 'STAFF' && !user.grants?.includes('tasks')) ||
      (user.mustChangePassword && user.temporaryUntil && user.temporaryUntil.getTime() <= Date.now())
    ) {
      res.status(401).json({ success: false, message: 'Invalid credentials.' });
      return;
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Invalid credentials.' });
      return;
    }

    user.lastLogin = new Date();
    await user.save();

    const token = generateToken(user);
    const resident =
      !user.mustChangePassword && user.role === 'RESIDENT'
        ? await inProperty(user.hostel ?? null, async () => await Resident.findOne({ user: user._id }))
        : null;

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        avatarUrl: user.avatarUrl,
        mustChangePassword: user.mustChangePassword,
        grants: user.grants,
        hostel: user.hostel,
        settings: user.mustChangePassword
          ? null
          : await HostelSettings.findOne({ hostel: user.hostel ?? null }),
      },
      resident,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const devLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    // Block dev-login in production
    if (env.NODE_ENV === 'production') {
      res.status(403).json({ success: false, message: 'Development login is not available in production.' });
      return;
    }

    const { role } = req.body; // 'RESIDENT' | 'WARDEN' | 'ADMIN'
    const targetRole = role || 'RESIDENT';

    let user: IUser | null = null;
    if (targetRole === 'RESIDENT') {
      user = await User.findOne({ email: 'ananya.sharma@slgluxury.com' });
    } else if (targetRole === 'WARDEN') {
      user = await User.findOne({ email: 'shanti.reddy@slgluxury.com' });
    } else {
      user = await User.findOne({ role: 'ADMIN' });
    }

    if (!user) {
      // Fallback: pick any user matching the role
      user = await User.findOne({ role: targetRole });
    }

    if (!user) {
      res
        .status(404)
        .json({
          success: false,
          message: `No development user found for role ${targetRole}. Please run npm run seed first.`,
        });
      return;
    }

    const token = generateToken(user);
    const resident =
      !user.mustChangePassword && user.role === 'RESIDENT'
        ? await inProperty(user.hostel ?? null, async () => await Resident.findOne({ user: user._id }))
        : null;

    res.json({
      success: true,
      message: `Logged in as ${user.name} (${user.role}) [Development Mode]`,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        avatarUrl: user.avatarUrl,
        mustChangePassword: user.mustChangePassword,
        grants: user.grants,
        hostel: user.hostel,
        settings: user.mustChangePassword
          ? null
          : await HostelSettings.findOne({ hostel: user.hostel ?? null }),
      },
      resident,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Not authenticated' });
      return;
    }

    const resident =
      !req.user.mustChangePassword && req.user.role === 'RESIDENT'
        ? await Resident.findOne({ user: req.user._id })
        : null;

    res.json({
      success: true,
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
        role: req.user.role,
        avatarUrl: req.user.avatarUrl,
        mustChangePassword: req.user.mustChangePassword,
        grants: req.user.grants,
        hostel: property(),
        settings: req.user.mustChangePassword ? null : await HostelSettings.findOne({ hostel: property() }),
      },
      resident,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const changePassword = async (req: AuthRequest, res: Response): Promise<void> => {
  const { currentPassword, newPassword } = req.body || {};
  if (!req.user || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ success: false, message: 'Current and new passwords are required.' });
    return;
  }
  if (
    Buffer.byteLength(currentPassword) > 72 ||
    newPassword === currentPassword ||
    Buffer.byteLength(newPassword) > 72 ||
    newPassword.length < 10 ||
    !/[a-z]/.test(newPassword) ||
    !/[A-Z]/.test(newPassword) ||
    !/\d/.test(newPassword)
  ) {
    res
      .status(400)
      .json({
        success: false,
        message: 'Use at least 10 characters with uppercase, lowercase, and a number.',
      });
    return;
  }
  try {
    if (!(await req.user.comparePassword(currentPassword))) {
      res.status(400).json({ success: false, message: 'Current password is incorrect.' });
      return;
    }
    const updated = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        passwordHash: req.user.passwordHash,
        isActive: true,
        $or: [
          { version: req.user.version },
          ...(req.user.version === 0 ? [{ version: { $exists: false } }] : []),
        ],
      },
      {
        $set: { passwordHash: await bcrypt.hash(newPassword, 12), mustChangePassword: false },
        $inc: { version: 1 },
        $unset: { temporaryUntil: 1, recoveryRequested: 1 },
      },
      { new: true },
    );
    if (!updated) {
      res.status(409).json({ success: false, message: 'Sign in again.' });
      return;
    }
    revokeSockets(String(updated._id));
    res.json({ success: true, token: generateToken(updated), message: 'Password updated.' });
  } catch {
    res.status(500).json({ success: false, message: 'Could not change password.' });
  }
};

export const updatePushToken = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { pushToken } = req.body;
    if (req.user) {
      if(pushToken!==null&&!(typeof pushToken==='string'&&/^(ExponentPushToken|ExpoPushToken)\[[\w-]{8,200}\]$/.test(pushToken))){res.status(400).json({success:false,message:'Invalid push token'});return}
      if(pushToken)await User.updateMany({_id:{$ne:req.user._id},pushToken},{$unset:{pushToken:1}});
      req.user.pushToken = pushToken||undefined;
      await req.user.save();
    }
    res.json({ success: true, message: 'Push token updated successfully.' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
