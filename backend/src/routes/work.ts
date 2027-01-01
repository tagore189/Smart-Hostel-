import { Router, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { property } from '../config/scope';
import {
  User,
  Resident,
  Entry,
  Staff,
  Complaint,
  ComplaintComment,
  EmergencyAlert,
  MealOptOut,
  AuditLog,
} from '../models';
import { authenticate, AuthRequest } from '../middleware/auth';
import { notify, indiaDay, managers, meals, cutoff } from '../services/delivery';
import { revokeSockets } from '../services/socket';
const router = Router();
router.use(authenticate);
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const text = z.string().trim().min(1).max(500);
const mealType = z.enum(['Breakfast', 'Lunch', 'Snacks', 'Dinner']);
const allowed = (q: AuthRequest, module: string) =>
  ['WARDEN', 'ADMIN', 'SUPER_ADMIN'].includes(q.user!.role) &&
  (!q.user!.grants || q.user!.grants.includes(module));
function check(value: unknown, message = 'Access denied'): asserts value {
  if (!value) throw new Error(message);
}
const route =
  (area: string, run: (q: AuthRequest) => Promise<any>): RequestHandler =>
  async (q: AuthRequest, res) => {
    if (area && !allowed(q, area)) {
      res.status(403).json({ success: false, message: 'Access denied' });
      return;
    }
    try {
      const data = await run(q);
      if (area && q.method !== 'GET')
        await AuditLog.create({
          entity: area,
          user: q.user!._id,
          userName: q.user!.name,
          userRole: q.user!.role,
          action: q.method + ' ' + q.route.path,
          entityId: q.params.id,
        });
      res.json({ success: true, data });
    } catch (e: any) {
      const message =
        e instanceof z.ZodError
          ? e.issues[0].path.join(' ') + ' — ' + e.issues[0].message
          : e.code === 11000
            ? 'Already registered'
            : e.constructor === Error
              ? e.message
              : 'Check your input';
      res.status(message === 'Access denied' ? 403 : 400).json({ success: false, message });
    }
  };
const account = async (q: AuthRequest) => {
  const staff = await Staff.findOne({ user: q.user!._id, status: 'ACTIVE' });
  check(q.user!.role === 'STAFF' && staff);
  return staff;
};
router.get(
  '/team',
  route('staff', async () => {
    const roster = await Staff.find().sort({ name: 1 });
    const day = indiaDay();
    const employees = await User.find({ hostel: property(), role: 'STAFF' }).select(
      'grants recoveryRequested',
    );
    return {
      day,
      roster: roster.map((s) => ({ ...s.toObject(), account: employees.find((u) => u._id.equals(s.user)) })),
      entries: await Entry.find({
        kind: { $in: ['duty', 'task'] },
        $or: [{ date: { $gte: indiaDay(-30) } }, { state: 'OPEN' }],
      })
        .sort({ date: -1 })
        .limit(500),
    };
  }),
);
const permissions = z.array(z.enum(['tasks', 'repairs', 'safety'])).refine((a) => a.includes('tasks'));
function canDelegate(q: AuthRequest, grants: string[]) {
  if (grants.includes('repairs')) check(allowed(q, 'complaints'));
  if (grants.includes('safety')) check(allowed(q, 'emergency'));
}
const shift = z.enum(['DAY', 'NIGHT', 'ROTATIONAL']);
async function password() {
  const temporaryPassword = randomBytes(16).toString('base64url');
  return {
    temporaryPassword,
    fields: {
      passwordHash: await bcrypt.hash(temporaryPassword, 12),
      mustChangePassword: true,
      temporaryUntil: new Date(Date.now() + 86400000),
    },
  };
}
router.post(
  '/team',
  route('staff', async (q) => {
    const d = z
      .object({
        name: text,
        phone: z.string().regex(/^\+?\d{10,15}$/),
        email: z.string().email().toLowerCase(),
        role: text,
        department: z.enum(['Security', 'Maintenance', 'Housekeeping', 'Kitchen', 'Administration']),
        shift,
        grants: permissions,
      })
      .parse(q.body);
    canDelegate(q, d.grants);
    const p = await password();
    await mongoose.connection.transaction(async () => {
      const u = await User.create({ ...d, ...p.fields, hostel: property(), role: 'STAFF' });
      await Staff.create({ ...d, user: u._id });
    });
    return { temporaryPassword: p.temporaryPassword };
  }),
);
router.put(
  '/team/:id',
  route('staff', async (q) => {
    const d = z
      .object({
        shift,
        grants: permissions,
        status: z.enum(['ACTIVE', 'ON_LEAVE', 'INACTIVE']),
        reset: z.boolean().optional(),
      })
      .parse(q.body);
    canDelegate(q, d.grants);
    const p = d.reset ? await password() : null;
    await mongoose.connection.transaction(async () => {
      const s = await Staff.findById(id.parse(q.params.id));
      check(s);
      const prior = await User.findOne({ _id: s.user, hostel: property(), role: 'STAFF' });
      check(prior);
      canDelegate(q, prior.grants || []);
      const user = await User.findOneAndUpdate(
        { _id: s.user, hostel: property(), role: 'STAFF' },
        {
          $set: { grants: d.grants, isActive: d.status === 'ACTIVE', ...p?.fields },
          $inc: { version: 1 },
          $unset: { pushToken: 1, ...(p ? { recoveryRequested: 1 } : {}) },
        },
      );
      check(user, 'Manage admins in the owner console');
      s.status = d.status;
      s.shift = d.shift;
      await s.save();
      revokeSockets(String(s.user));
    });
    return { temporaryPassword: p?.temporaryPassword };
  }),
);
router.post(
  '/team/:id/log',
  route('staff', async (q) => {
    const s = await Staff.findById(id.parse(q.params.id));
    check(s);
    const d = z
      .object({
        kind: z.enum(['duty', 'task']),
        date: z.string().date(),
        label: text,
        state: z.enum(['PRESENT', 'ABSENT', 'LEAVE', 'OPEN']),
      })
      .parse(q.body);
    const data = { ...d, author: q.user!.name, person: s._id };
    if (d.kind === 'duty') {
      check(
        d.state !== 'OPEN' && (d.state === 'LEAVE' || d.date <= indiaDay()),
        'Attendance cannot be marked ahead',
      );
      return Entry.findOneAndUpdate(
        { key: 'duty:' + s._id + ':' + d.date },
        { $set: data },
        { new: true, upsert: true },
      );
    }
    check(s.status === 'ACTIVE' && d.state === 'OPEN', 'Select active staff');
    const result = await Entry.create(data);
    await notify([s.user], 'New task', d.label);
    return result;
  }),
);
router.get(
  '/mine',
  route('', async (q) => {
    const s = await account(q);
    return {
      staff: s,
      entries: await Entry.find({ person: s._id, kind: { $in: ['duty', 'task'] } })
        .sort({ createdAt: -1 })
        .limit(100),
      tickets: q.user!.grants?.includes('repairs')
        ? await Complaint.find({ assignedStaff: s._id }).select('title status roomNumber priority dueAt')
        : [],
    };
  }),
);
router.put(
  '/task/:id',
  route('', async (q) => {
    const limited = !allowed(q, 'staff');
    const task = await Entry.findOneAndUpdate(
      {
        _id: id.parse(q.params.id),
        kind: 'task',
        state: 'OPEN',
        ...(limited ? { person: (await account(q))._id } : {}),
      },
      { $set: { state: 'DONE', author: q.user!.name, note: text.parse(q.body.note) } },
      { new: true },
    );
    check(task);
    return task;
  }),
);
router.put(
  '/preference',
  route('', async (q) => {
    check(q.resident);
    const mealPreference = z
      .enum(['Vegetarian', 'Non-vegetarian', 'No preference'])
      .parse(q.body.mealPreference);
    return Resident.findByIdAndUpdate(q.resident._id, { mealPreference }, { new: true }).select(
      'mealPreference',
    );
  }),
);
router.get(
  '/kitchen',
  route('mess', async (q) => {
    const date = z
      .string()
      .date()
      .parse(q.query.date || indiaDay());
    const residents = await Resident.find({ status: 'ACTIVE' }).select('name roomNumber mealPreference');
    const skip = await MealOptOut.find({ dateStr: date });
    const entries = await Entry.find({ kind: { $in: ['waste', 'meal'] }, date });
    return {
      date,
      residents,
      meals: meals.map((label) => {
        const omitted = skip
          .filter((s) => s.mealType === label && residents.some((r) => r._id.equals(s.resident)))
          .map((s) => s.resident);
        return {
          label,
          omitted,
          expected: residents.length - omitted.length,
          served: entries.filter((e) => e.label === label && e.kind === 'meal').map((e) => e.person),
          waste: entries.find((e) => e.label === label && e.kind === 'waste')?.quantity ?? 0,
          cutoff: new Date(cutoff(date, label)),
        };
      }),
    };
  }),
);
router.post(
  '/kitchen',
  route('mess', async (q) => {
    const label = mealType.parse(q.body.label),
      date = z.string().date().parse(q.body.date);
    check(date <= indiaDay(), 'Choose today or a past day');
    const author = q.user!.name;
    if (q.body.kind === 'waste')
      return Entry.findOneAndUpdate(
        { key: date + label + 'waste' },
        {
          $set: {
            kind: 'waste',
            label,
            date,
            quantity: z.number().min(0).max(10000).parse(q.body.quantity),
            author,
          },
        },
        { upsert: true, new: true },
      );
    const person = id.parse(q.body.person);
    check(await Resident.exists({ _id: person, status: 'ACTIVE' }));
    const key = date + label + person;
    if (q.body.served === false) return Entry.deleteOne({ key });
    check(
      !(await MealOptOut.exists({ resident: person, mealType: label, dateStr: date })),
      'Resident skipped this meal',
    );
    return Entry.findOneAndUpdate(
      { key },
      { $set: { person, kind: 'meal', date, label, author } },
      { upsert: true, new: true },
    );
  }),
);
router.get(
  '/welfare',
  route('', async (q) => {
    if (q.resident)
      return EmergencyAlert.find({ resident: q.resident._id, type: 'SILENT_WELFARE' })
        .select('status timestamp acknowledgedAt escalatedAt handledByName resolvedAt')
        .sort({ timestamp: -1 })
        .limit(20);
    check(q.user!.grants?.includes('safety'));
    await account(q);
    return EmergencyAlert.find({ status: { $in: ['TRIGGERED', 'ACKNOWLEDGED', 'IN_PROGRESS'] } })
      .select('roomNumber status timestamp bedCode escalatedAt')
      .sort({ timestamp: -1 });
  }),
);
router.put(
  '/welfare/:id',
  route('', async (q) => {
    check(q.user!.grants?.includes('safety'));
    await account(q);
    const a = await EmergencyAlert.findOneAndUpdate(
      { _id: id.parse(q.params.id), status: 'TRIGGERED' },
      {
        $set: {
          acknowledgedAt: new Date(),
          status: 'ACKNOWLEDGED',
          handledBy: q.user!._id,
          handledByName: q.user!.name,
        },
      },
      { new: true },
    );
    check(a, 'Already handled');
    const r = await Resident.findById(a.resident);
    if (r)
      await notify(
        [r.user],
        'Request acknowledged',
        q.user!.name + ' acknowledged your request.',
        'EMERGENCY_ALERT',
      );
    return { status: a.status };
  }),
);
async function ticket(q: AuthRequest) {
  const c = await Complaint.findById(id.parse(q.params.id));
  check(c);
  if (allowed(q, 'complaints') || q.resident?._id.equals(c.resident)) return c;
  check(q.user!.grants?.includes('repairs') && c.assignedStaff?.equals((await account(q))._id));
  return c;
}
router.get(
  '/ticket/:id',
  route('', async (q) => {
    const c = await ticket(q);
    return {
      ticket: c,
      comments: await ComplaintComment.find({ complaint: c._id }).sort({ createdAt: 1 }),
      technicians: allowed(q, 'complaints')
        ? await Staff.find({
            status: 'ACTIVE',
            user: {
              $in: (
                await User.find({ hostel: property(), role: 'STAFF', grants: 'repairs', isActive: true })
              ).map((u) => u._id),
            },
          }).select('name department')
        : [],
    };
  }),
);
router.post(
  '/ticket/:id',
  route('', async (q) => {
    const c = await ticket(q),
      u = q.user!,
      manager = allowed(q, 'complaints'),
      resident = !!q.resident;
    const d = z
      .object({
        action: z.enum(['assign', 'start', 'finish', 'reopen', 'escalate', 'reply', 'photo']),
        note: text,
        staff: id.optional(),
        hours: z.number().int().min(1).max(720).optional(),
        jpeg: z.string().max(700000).optional(),
      })
      .parse(q.body);
    const done = ['RESOLVED', 'CLOSED', 'REJECTED'].includes(c.status);
    let assigned;
    if (d.action === 'reply') {
      await ComplaintComment.create({
        complaint: c._id,
        user: u._id,
        userName: u.name,
        userRole: u.role,
        message: d.note,
      });
    } else {
      if (d.action === 'assign') {
        check(manager && !done);
        const s = await Staff.findOne({ _id: d.staff, status: 'ACTIVE' });
        check(
          s &&
            (await User.exists({
              _id: s.user,
              hostel: property(),
              role: 'STAFF',
              isActive: true,
              grants: 'repairs',
            })),
        );
        c.assignedStaff = s._id as any;
        c.assignedStaffName = s.name;
        c.dueAt = new Date(Date.now() + (d.hours ?? 24) * 3600000);
        c.status = 'ASSIGNED';
        c.escalatedAt = undefined;
        assigned = s.user;
      } else if (d.action === 'reopen') {
        check((resident || manager) && done);
        c.status = 'NEW';
        c.resolvedAt = undefined;
        c.escalatedAt = undefined;
        c.feedbackRating = undefined;
        c.feedbackComment = undefined;
        c.dueAt = new Date(Date.now() + 86400000);
      } else if (d.action === 'escalate') {
        check(!done && !c.escalatedAt, 'Already escalated or closed');
        c.priority = 'URGENT';
        c.escalatedAt = new Date();
      } else if (d.action === 'photo') {
        check(!resident && c.attachments.length < 10 && d.jpeg);
        const bytes = Buffer.from(d.jpeg, 'base64');
        check(bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])));
        const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db!, {
          bucketName: 'complaintFiles',
        });
        const file = bucket.openUploadStream('repair.jpg', {
          metadata: { contentType: 'image/jpeg', complaint: String(c._id) },
        });
        await new Promise<void>((resolve, reject) => {
          file.once('finish', () => resolve());
          file.once('error', reject);
          file.end(bytes);
        });
        c.attachments.push({
          url: '/api/complaints/files/' + file.id,
          fileType: 'image',
          originalName: 'After repair.jpg',
          size: bytes.length,
        });
      } else {
        check(!resident && !done);
        c.status = d.action === 'start' ? 'IN_PROGRESS' : 'RESOLVED';
        if (c.status === 'RESOLVED') c.resolvedAt = new Date();
      }
      c.timeline.push({
        status: c.status,
        note: d.action + ' · ' + d.note,
        updatedBy: u.name,
        timestamp: new Date(),
      });
      await c.save();
    }
    const r = await Resident.findById(c.resident);
    const worker = c.assignedStaff ? await Staff.findById(c.assignedStaff) : null;
    const recipients = [
      r?.user,
      assigned || worker?.user,
      ...(await managers('complaints')).map((m) => m._id),
    ].filter((v) => v && String(v) !== String(u._id));
    await notify(recipients, 'Maintenance · ' + d.action, 'Room ' + c.roomNumber, 'COMPLAINT_UPDATE');
    return { status: c.status };
  }),
);
export default router;
