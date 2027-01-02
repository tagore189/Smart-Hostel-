import {registerOwner} from '../controllers/onboarding';
import {limit} from '../middleware/limits';
import { User } from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { revokeSockets } from '../services/socket';
import { Router } from 'express';
import { login, devLogin, getMe, updatePushToken, changePassword } from '../controllers/authController';
import { authenticate } from '../middleware/auth';
import { env } from '../config/env';

const router = Router();

router.post('/register-owner', limit(5), registerOwner);
router.post('/login', login);
router.post('/forgot', async (req, res, next) => {
  try {
    const id = req.body?.identifier;
    if (typeof id === 'string' && id.trim())
      await User.updateOne(
        {
          isActive: true,
          role: { $ne: 'SUPER_ADMIN' },
          $or: [{ email: id.trim().toLowerCase() }, { phone: id.trim() }],
        },
        { $set: { recoveryRequested: new Date() } },
      );
    res.json({
      success: true,
      message:
        'For registered accounts, visit the hostel office with ID for a temporary password. Owners use the operator recovery command.',
    });
  } catch (e) {
    next(e);
  }
});
router.post('/logout', authenticate, async (req: AuthRequest, res, next) => {
  try {
    await User.updateOne({ _id: req.user!._id }, { $inc: { version: 1 }, $unset: { pushToken: 1 } });
    revokeSockets(String(req.user!._id));
    res.json({ success: true });
  } catch (e) {
    next(e);
  }
});
if (env.NODE_ENV === 'test' || (env.NODE_ENV === 'development' && !process.env.MONGODB_URI)) {
  router.post('/dev-login', devLogin);
}
router.get('/me', authenticate, getMe);
router.post('/change-password', authenticate, changePassword);
router.post('/push-token', authenticate, updatePushToken);

export default router;
