import { Router, RequestHandler } from 'express';
import { randomBytes, randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { inProperty, property } from '../config/scope';
import {
  AuditLog,
  User,
  Resident,
  HostelSettings,
  EmergencyContact,
  Room,
  Floor,
  Bed,
  Building,
  Payment,
  Staff,
} from '../models';
import { AuthRequest } from '../middleware/auth';
import { revokeSockets } from '../services/socket';

const router = Router();
const text = z.string().trim().min(1).max(120);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ]{10,18}$/)
  .refine((n) => /^\d{10,15}$/.test(n.replace(/\D/g, '')), 'Use 10–15 digits');
const identity = z.object({ name: text, email: z.string().trim().email().max(200).toLowerCase(), phone });
const rent = z.number().int().positive().max(10000000);
const deposit = rent.or(z.literal(0));
const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const number = z.number().int().min(0).max(200);
const grants = z
  .array(
    z.enum([
      'residents',
      'rooms',
      'payments',
      'notices',
      'mess',
      'emergency',
      'complaints',
      'staff',
      'reports',
    ]),
  )
  .max(9);
const owner = (q: AuthRequest) => q.user!.role === 'SUPER_ADMIN';
class Conflict extends Error {}
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Conflict(message);
}
const action =
  (fn: (q: AuthRequest) => Promise<unknown>): RequestHandler =>
  async (req: AuthRequest, res) => {
    try {
      const run = async () => {
        const data = await fn(req);
        if (req.method !== 'GET')
          await AuditLog.create({
            user: req.user!._id,
            userName: req.user!.name,
            userRole: req.user!.role,
            action: req.method + ' ' + req.route.path,
            entity: 'Operations',
            entityId: req.params.id || String((data as any)?._id || ''),
          });
        return data;
      };
      res.locals.audited = true;
      const data = req.method === 'GET' ? await run() : await mongoose.connection.transaction(run);
      res.json({ success: true, data });
    } catch (e: any) {
      if (e instanceof z.ZodError) {
        const issue = e.issues[0];
        res.status(400).json({ success: false, message: issue.path.join(' ') + ' — ' + issue.message });
        return;
      }
      const conflict = e instanceof Conflict || e.code === 11000;
      res
        .status(conflict ? 409 : 400)
        .json({
          success: false,
          message:
            e instanceof Conflict
              ? e.message
              : conflict
                ? 'That account or number is already in use.'
                : 'Unable to save. Check the supplied details.',
        });
    }
  };
export const permissions: RequestHandler = (q: AuthRequest, res, next) => {
  const area = (q.path.split('/')[1] || '').toLowerCase();
  const key = area === 'floors' ? 'rooms' : area;
  const u = q.user!;
  const move = /^\/rooms\/(assign|vacate)\/?$/i.test(q.path) || (q.method === 'POST' && key === 'residents');
  if (
    !owner(q) &&
    (key === 'owner' ||
      (key !== 'dashboard' &&
        u.grants &&
        (!u.grants.includes(key) ||
          (move && (!u.grants.includes('residents') || !u.grants.includes('rooms'))))))
  ) {
    res.status(403).json({ success: false, message: 'Ask the owner for access to this section.' });
    return;
  }
  if (q.method !== 'GET') {
    const h = property();
    res.once('finish', () => {
      if (res.statusCode < 300 && !res.locals.audited)
        void inProperty(h, async () => {
          await AuditLog.create({
            user: u._id,
            userName: u.name,
            userRole: u.role,
            entity: 'Administration',
            action: q.method + ' ' + q.route.path,
            entityId: q.params.id,
          }).catch(() => console.warn('Audit write failed'));
        });
    });
  }
  next();
};

const settings = z.object({
  hostelName: text,
  tagline: text,
  streetName: text,
  locality: text,
  city: text,
  state: text,
  pincode: z.string().regex(/^\d{6}$/),
  phoneWarden: phone,
  phoneSecurity: phone,
  emailContact: z.string().email(),
  standardMonthlyRent: rent,
  securityDepositAmount: deposit,
  rules: z.array(z.string().trim().min(1).max(500)).max(50),
});
async function configure(hostel: string | null, body: unknown, portfolio: string | null) {
  const data = settings.parse(body);
  const saved = await HostelSettings.findOneAndUpdate(
    { hostel, portfolio },
    { $set: data },
    { new: true, upsert: true },
  );
  await inProperty(hostel, async () => {
    for (const [role, name, value] of [
      ['WARDEN', 'Warden', data.phoneWarden],
      ['SECURITY_DESK', 'Security', data.phoneSecurity],
    ]) {
      await EmergencyContact.findOneAndUpdate(
        { role },
        { $set: { name, phone: value, designation: name } },
        { upsert: true },
      );
    }
  });
  return saved;
}
router.post(
  '/owner/hostels',
  action((q) => configure(randomUUID(), q.body, q.user!.hostel ?? null)),
);
router.put(
  '/owner/settings',
  action((q) => configure(property(), q.body, q.user!.hostel ?? null)),
);
router.get(
  '/owner/overview',
  action(async (q) => {
    const sites = await HostelSettings.find({portfolio:q.user!.hostel ?? null}).sort({ createdAt: 1 }).lean();
    const month = new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    const list = await Promise.all(
      sites.map((s) =>
        inProperty(s.hostel ?? null, async () => {
          const [beds, occupied, paid] = await Promise.all([
            Bed.countDocuments(),
            Bed.countDocuments({ status: 'OCCUPIED' }),
            Payment.find({ status: 'PAID', month }).select('amount'),
          ]);
          return { ...s, beds, occupied, revenue: paid.reduce((n, p) => n + p.amount, 0) };
        }),
      ),
    );
    return {
      month,
      sites: list,
      managers: await User.find({ hostel: property(), role: { $in: ['ADMIN', 'WARDEN'] } }).select(
        'name email phone role grants isActive recoveryRequested',
      ),
      audit: await AuditLog.find().sort({ createdAt: -1 }).limit(50),
    };
  }),
);
async function temporary() {
  const temporaryPassword = randomBytes(16).toString('base64url');
  return {
    temporaryPassword,
    fields: {
      passwordHash: await bcrypt.hash(temporaryPassword, 12),
      temporaryUntil: new Date(Date.now() + 86400000),
      mustChangePassword: true,
    },
  };
}
router.post(
  '/owner/managers',
  action(async (q) => {
    const info = identity.extend({ role: z.enum(['ADMIN', 'WARDEN']), grants }).parse(q.body);
    const t = await temporary();
    const account = await User.create({ ...info, ...t.fields, hostel: property() });
    await Staff.create({
      user: account._id,
      name: account.name,
      phone: account.phone,
      role: account.role,
      department: 'Administration',
    });
    return { _id: account._id, temporaryPassword: t.temporaryPassword };
  }),
);
router.put(
  '/owner/managers/:id',
  action(async (q) => {
    const info = z.object({ grants, isActive: z.boolean() }).parse(q.body);
    const id = objectId.parse(q.params.id);
    const account = await User.findOneAndUpdate(
      { _id: id, hostel: property(), role: { $in: ['ADMIN', 'WARDEN'] } },
      { $set: info, $inc: { version: 1 } },
    );
    requireThat(account, 'Manager not found.');
    await Staff.updateOne({ user: id }, { status: info.isActive ? 'ACTIVE' : 'INACTIVE' });
    revokeSockets(id);
    return { _id: id };
  }),
);
router.put(
  '/residents/:id/recover',
  action(async (q) => {
    requireThat(q.body?.verified === true, 'Confirm the identity check.');
    const r = await Resident.findOne({ _id: objectId.parse(q.params.id), status: 'ACTIVE' });
    requireThat(r, 'Active resident required.');
    return reset(String(r.user), ['RESIDENT']);
  }),
);
router.put(
  '/owner/managers/:id/recover',
  action(async (q) => {
    requireThat(q.body?.verified === true, 'Confirm the identity check.');
    return reset(objectId.parse(q.params.id), ['ADMIN', 'WARDEN']);
  }),
);
async function reset(id: string, roles: string[]) {
  const t = await temporary();
  const user = await User.findOneAndUpdate(
    { _id: id, isActive: true, hostel: property(), role: { $in: roles } },
    { $set: t.fields, $unset: { recoveryRequested: 1, pushToken: 1 }, $inc: { version: 1 } },
  );
  requireThat(user, 'Active user required.');
  revokeSockets(id);
  return { _id: id, temporaryPassword: t.temporaryPassword };
}

const floorInfo = z.object({ floorNumber: number, name: text });
router.post(
  '/floors',
  action(async (q) => {
    const d = floorInfo.parse(q.body);
    const s = await HostelSettings.findOne({ hostel: property() });
    const building = await Building.findOneAndUpdate(
      {},
      {
        $setOnInsert: {
          name: s?.hostelName || 'Main building',
          address: s?.streetName || s?.locality || 'Main building',
          totalFloors: 0,
        },
        $inc: { __v: 1 },
      },
      { upsert: true, new: true },
    );
    const floor = await Floor.create({ ...d, building: building._id, totalRooms: 0 });
    await Building.updateOne({ _id: building._id }, { $inc: { totalFloors: 1 } });
    return floor;
  }),
);
router.put(
  '/floors/:id',
  action(async (q) => {
    const d = floorInfo.parse(q.body);
    const floor = await Floor.findByIdAndUpdate(objectId.parse(q.params.id), d, { new: true });
    requireThat(floor, 'Floor not found.');
    await Room.updateMany({ floor: floor._id }, { floorNumber: d.floorNumber });
    const ids = await Room.find({ floor: floor._id }).select('_id');
    await Resident.updateMany(
      { room: { $in: ids.map((i) => i._id) }, status: 'ACTIVE' },
      { floorNumber: d.floorNumber },
    );
    return floor;
  }),
);
const roomNumber = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9-]{1,16}$/)
  .toUpperCase();
const roomInfo = z.object({
  roomNumber,
  floorNumber: number,
  wing: text,
  monthlyRent: rent,
  securityDeposit: deposit,
  hasAc: z.boolean(),
  totalBeds: z.number().int().min(1).max(4),
  wifiSsid: z.string().trim().max(64).optional(),
});
const saveRoom = action(async (q) => {
  const d = roomInfo.parse(q.body);
  const floor = await Floor.findOne({ floorNumber: d.floorNumber });
  requireThat(floor, 'Create the floor first.');
  const existing = q.params.id ? await Room.findById(objectId.parse(q.params.id)) : null;
  requireThat(!q.params.id || existing, 'Room not found.');
  const room = existing || new Room();
  const moving = existing && (!floor._id.equals(room.floor) || room.roomNumber !== d.roomNumber);
  const beds = await Bed.find({ room: room._id });
  if (moving)
    requireThat(
      beds.every((b) => b.status === 'AVAILABLE'),
      'Release or transfer all beds before renaming or moving a room.',
    );
  if (!existing || !floor._id.equals(room.floor)) {
    if (existing) await Floor.updateOne({ _id: room.floor }, { $inc: { totalRooms: -1 } });
    await Floor.updateOne({ _id: floor._id }, { $inc: { totalRooms: 1 } });
  }
  room.set({
    ...d,
    floor: floor._id,
    rentAmount: d.monthlyRent,
    type: ['Single', 'Double', 'Triple', 'Four-Sharing'][d.totalBeds - 1],
    sharingType: d.totalBeds + '-Share',
  });
  await room.save();
  for (const b of beds) {
    if (!'ABCD'.slice(0, d.totalBeds).includes(b.bedCode)) {
      requireThat(b.status === 'AVAILABLE' && !b.currentResident, 'Only available beds can be removed.');
      await Bed.deleteOne({ _id: b._id });
    } else if (b.roomNumber !== d.roomNumber) {
      b.roomNumber = d.roomNumber;
      await b.save();
    }
  }
  for (const code of 'ABCD'.slice(0, d.totalBeds)) {
    if (!beds.some((b) => b.bedCode === code))
      await Bed.create({
        room: room._id,
        roomNumber: d.roomNumber,
        bedCode: code,
        monthlyRent: d.monthlyRent,
        status: room.isActive ? 'AVAILABLE' : 'MAINTENANCE',
      });
  }
  await Resident.updateMany({ room: room._id, status: 'ACTIVE' }, { wing: d.wing });
  return room;
});
router.post('/rooms', saveRoom);
router.put('/rooms/:id/edit', saveRoom);
router.put(
  '/rooms/:id/maintenance',
  action(async (q) => {
    const room = await Room.findById(objectId.parse(q.params.id));
    requireThat(room, 'Room not found.');
    const active = !z.boolean().parse(q.body.maintenance);
    requireThat(room.isActive !== active, 'Refresh room status.');
    requireThat(
      !(await Bed.exists({ room: room._id, status: { $ne: active ? 'MAINTENANCE' : 'AVAILABLE' } })),
      'All beds must be available before maintenance.',
    );
    await Bed.updateMany({ room: room._id }, { status: active ? 'AVAILABLE' : 'MAINTENANCE' });
    room.isActive = active;
    await room.save();
    return room;
  }),
);
router.put(
  '/rooms/bed/:id',
  action(async (q) => {
    const d = z
      .object({
        monthlyRent: rent,
        status: z.enum(['AVAILABLE', 'RESERVED', 'MAINTENANCE', 'OCCUPIED']),
        reservedFor: text.optional(),
      })
      .parse(q.body);
    const b = await Bed.findById(objectId.parse(q.params.id));
    requireThat(b && (await Room.exists({ _id: b.room, isActive: true })), 'Room unavailable.');
    requireThat(
      (b.status === 'OCCUPIED') === (d.status === 'OCCUPIED'),
      'Use transfer or checkout to change occupancy.',
    );
    requireThat(d.status !== 'RESERVED' || d.reservedFor, 'Enter a reservation name.');
    b.reservedFor = d.status === 'RESERVED' ? d.reservedFor : undefined;
    b.monthlyRent = d.monthlyRent;
    b.status = d.status;
    await b.save();
    return b;
  }),
);
const date = z
  .string()
  .date()
  .transform((v) => new Date(v));
const profile = identity.extend({
  monthlyRent: rent,
  securityDeposit: deposit,
  kycVerified: z.boolean().default(false),
  workOrCollege: z.string().trim().max(160),
  homeAddress: text,
  emergencyContactName: text,
  emergencyContactRelation: text,
  emergencyContactPhone: phone,
  joiningDate: date,
  agreementEndDate: date,
  photo: z
    .string()
    .max(700000)
    .regex(/^\/9j\/[A-Za-z0-9+/=]+$/, 'Choose a JPEG under 500 KB')
    .optional(),
});
const destination = z.object({ roomNumber, bedCode: z.enum(['A', 'B', 'C', 'D']) });
function details(body: unknown) {
  const {
    emergencyContactName: name,
    emergencyContactPhone: phone,
    emergencyContactRelation: relation,
    ...p
  } = profile.parse(body);
  requireThat(p.agreementEndDate > p.joiningDate, 'Agreement must end after move-in.');
  return { ...p, agreementStartDate: p.joiningDate, emergencyContact: { name, relation, phone } };
}
async function target(body: unknown) {
  const d = destination.parse(body);
  const room = await Room.findOne({ roomNumber: d.roomNumber, isActive: true });
  const bed =
    room &&
    (await Bed.findOne({ room: room._id, bedCode: d.bedCode, status: 'AVAILABLE', currentResident: null }));
  requireThat(room && bed, 'Bed is unavailable. Refresh and select another.');
  return {
    room,
    bed,
    fields: { ...d, room: room._id, bed: bed._id, wing: room.wing, floorNumber: room.floorNumber },
  };
}
async function occupy(id: unknown, person: any) {
  const b = await Bed.findOneAndUpdate(
    { _id: id, status: 'AVAILABLE', currentResident: null },
    { $set: { status: 'OCCUPIED', currentResident: person._id } },
    { new: true },
  );
  requireThat(b, 'The bed was just taken.');
}
async function history(q: AuthRequest, r: any, event: string, previous?: string) {
  await AuditLog.create({
    user: q.user!._id,
    userName: q.user!.name,
    userRole: q.user!.role,
    entity: 'Occupancy',
    entityId: String(r._id),
    action: event,
    details: { name: r.name, room: r.roomNumber, bed: r.bedCode, previous },
  });
}
router.get(
  '/rooms/history',
  action(async (q) =>
    AuditLog.find({
      entity: 'Occupancy',
      ...(q.query.resident ? { entityId: objectId.parse(q.query.resident) } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(200),
  ),
);
router.post(
  '/residents',
  action(async (q) => {
    const p = details(q.body);
    const { bed, fields } = await target(q.body);
    const t = await temporary();
    const user = await User.create({
      ...identity.parse(p),
      hostel: property(),
      ...t.fields,
      role: 'RESIDENT',
    });
    const r = await Resident.create({ ...p, ...fields, user: user._id, status: 'ACTIVE', checkedIn: true });
    await occupy(bed._id, r);
    await history(q, r, 'CHECK_IN');
    return { _id: r._id, resident: r, temporaryPassword: t.temporaryPassword };
  }),
);
router.get(
  '/residents/:id',
  action(async (q) => {
    const r = await Resident.findById(objectId.parse(q.params.id)).select('+photo').lean();
    requireThat(r, 'Resident not found.');
    const u = await User.findOne({ _id: r.user, hostel: property() }).select('recoveryRequested');
    return { ...r, recoveryRequested: u?.recoveryRequested };
  }),
);
router.put(
  '/residents/:id',
  action(async (q) => {
    const p = details(q.body);
    const r = await Resident.findOne({ _id: objectId.parse(q.params.id), status: 'ACTIVE' });
    requireThat(r, 'Select an active resident.');
    const u = await User.findOneAndUpdate(
      { _id: r.user, hostel: property(), role: 'RESIDENT' },
      identity.parse(p),
    );
    requireThat(u, 'Account missing.');
    r.set(p);
    await r.save();
    return r;
  }),
);
router.put(
  '/rooms/assign',
  action(async (q) => {
    const { bed, fields } = await target(q.body);
    const r = await Resident.findOne({ _id: objectId.parse(q.body.residentId), status: 'ACTIVE' });
    requireThat(r, 'Choose an active resident.');
    const prev = r.roomNumber + ' / ' + r.bedCode;
    const released = await Bed.findOneAndUpdate(
      { _id: r.bed, currentResident: r._id, status: 'OCCUPIED' },
      { $set: { status: 'AVAILABLE' }, $unset: { currentResident: 1 } },
    );
    requireThat(released, 'Refresh the resident’s previous assignment.');
    await occupy(bed._id, r);
    r.set({ ...fields, monthlyRent: bed.monthlyRent });
    await r.save();
    await history(q, r, 'TRANSFER', prev);
    return r;
  }),
);
router.put(
  '/rooms/vacate',
  action(async (q) => {
    const d = destination.extend({ residentId: objectId }).parse(q.body);
    const bed = await Bed.findOneAndUpdate(
      { roomNumber: d.roomNumber, bedCode: d.bedCode, currentResident: d.residentId, status: 'OCCUPIED' },
      { $set: { status: 'AVAILABLE' }, $unset: { currentResident: 1 } },
    );
    requireThat(bed, 'Assignment changed. Refresh before checking out.');
    const r = await Resident.findOneAndUpdate(
      { _id: d.residentId, bed: bed._id, status: 'ACTIVE' },
      {
        $set: { status: 'VACATED', checkedIn: false, checkedOutAt: new Date() },
        $unset: { bed: 1, room: 1 },
      },
      { new: true },
    );
    requireThat(r, 'Resident not found.');
    const u = await User.findOneAndUpdate(
      { _id: r.user, hostel: property(), role: 'RESIDENT' },
      { $set: { isActive: false }, $inc: { version: 1 }, $unset: { pushToken: 1 } },
    );
    requireThat(u, 'Account missing.');
    revokeSockets(String(r.user));
    await history(q, r, 'CHECK_OUT');
    return r;
  }),
);
export default router;
