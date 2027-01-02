import { User, Notification, HostelSettings, Resident, EmergencyAlert, Complaint } from '../models';
import { inProperty, property } from '../config/scope';
import { createNotification } from './notification';
export function managers(area: string) {
  return User.find({
    hostel: property(),
    isActive: true,
    role: { $in: ['WARDEN', 'ADMIN', 'SUPER_ADMIN'] },
    $or: [{ grants: { $exists: false } }, { grants: area }],
  }).select('_id');
}
export async function notify(
  ids: unknown[],
  title: string,
  message: string,
  type: 'SYSTEM' | 'EMERGENCY_ALERT' | 'NEW_NOTICE' | 'COMPLAINT_UPDATE' = 'SYSTEM',
) {
  for (const recipientId of new Set(ids.filter(Boolean).map(String))) {
    await createNotification({ recipientId, title, message, type });
  }
}
export const indiaDay = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000).toISOString().slice(0, 10);
export const meals = ['Breakfast', 'Lunch', 'Snacks', 'Dinner'];
export function cutoff(date: string, meal: string) {
  const hour = [7, 11, 15, 18][meals.indexOf(meal)];
  return Date.parse(date + 'T' + String(hour).padStart(2, '0') + ':00:00+05:30');
}
export async function escalate(now = Date.now()) {
  const alerts = await EmergencyAlert.find({
    type: 'SILENT_WELFARE',
    status: 'TRIGGERED',
    timestamp: { $lte: new Date(now - 120000) },
    escalatedAt: null,
  });
  for (const a of alerts) {
    const users = await managers('emergency');
    const backup = await User.find({ role: 'STAFF', hostel: property(), grants: 'safety', isActive: true });
    const contacts = [...users, ...backup].map((u) => u._id);
    if (!contacts.length) continue;
    const claim = await EmergencyAlert.findOneAndUpdate(
      { _id: a._id, status: 'TRIGGERED', escalatedAt: null },
      { escalatedAt: new Date(now) },
    );
    if (claim)
      await notify(
        contacts,
        'Welfare request still pending',
        'Check the emergency console and acknowledge the request.',
        'EMERGENCY_ALERT',
      );
  }
  const overdue = await Complaint.find({
    dueAt: { $lte: new Date(now) },
    escalatedAt: null,
    status: { $in: ['NEW', 'SUBMITTED', 'ASSIGNED', 'IN_PROGRESS'] },
  });
  for (const c of overdue) {
    const claimed = await Complaint.findOneAndUpdate(
      { _id: c._id, status: c.status, escalatedAt: null },
      { escalatedAt: new Date(now), priority: 'URGENT' },
    );
    if (claimed)
      await notify(
        (await managers('complaints')).map((u) => u._id),
        'Maintenance overdue',
        'Review the overdue ticket for room ' + c.roomNumber,
        'COMPLAINT_UPDATE',
      );
  }
  const ending = await Resident.find({
    status: 'ACTIVE',
    agreementEndDate: { $gte: new Date(now), $lte: new Date(now + 7 * 86400000) },
  });
  if (ending.length) {
    const supervisors = await managers('residents');
    for (const r of ending) {
      const sent = await Resident.findOneAndUpdate(
        { _id: r._id, agreementEndDate: r.agreementEndDate, remindedFor: { $ne: r.agreementEndDate } },
        { remindedFor: r.agreementEndDate },
      );
      if (sent)
        await notify(
          [r.user, ...supervisors.map((u) => u._id)],
          'Agreement ending soon',
          'Room ' + r.roomNumber + ' · ' + r.agreementEndDate.toISOString().slice(0, 10),
        );
    }
  }
}
export async function dispatch(post: typeof fetch = fetch) {
  if (process.env.ENABLE_EXPO_PUSH !== 'true') return;
  const pending = await Notification.find({
    delivery: 'queued',
    nextAttempt: { $lte: new Date() },
    isRead: false,
  })
    .sort({ type: 1, createdAt: 1 })
    .limit(80);
  for (const n of pending) {
    const user = await User.findOne({
      _id: n.recipient,
      isActive: true,
      hostel: property(),
      mustChangePassword: false,
    }).select('pushToken');
    if (!user?.pushToken) {
      await Notification.updateOne({ _id: n._id }, { delivery: 'inbox' });
      continue;
    }
    const claim = await Notification.findOneAndUpdate(
      { _id: n._id, delivery: 'queued', nextAttempt: { $lte: new Date() } },
      { $inc: { attempts: 1 }, $set: { nextAttempt: new Date(Date.now() + 120000) } },
      { new: true },
    );
    if (!claim) continue;
    try {
      const emergency = n.type === 'EMERGENCY_ALERT';
      const r = await post('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.EXPO_ACCESS_TOKEN
            ? { Authorization: 'Bearer ' + process.env.EXPO_ACCESS_TOKEN }
            : {}),
        },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          to: user.pushToken,
          priority: emergency ? 'high' : 'default',
          channelId: 'hostel',
          title: 'Smart Hostel',
          body: emergency ? 'Urgent update. Open the app.' : 'You have a new hostel update.',
          data: { id: String(n._id) },
        }),
      });
      const reply: any = await r.json();
      if (reply?.data?.details?.error === 'DeviceNotRegistered')
        await User.updateOne({ _id: user._id, pushToken: user.pushToken }, { $unset: { pushToken: 1 } });
      if (!r.ok || reply?.data?.status !== 'ok') throw new Error();
      await Notification.updateOne({ _id: n._id }, { delivery: 'accepted' });
    } catch {
      if (claim.attempts >= 4) await Notification.updateOne({ _id: n._id }, { delivery: 'failed' });
    }
  }
}
export function startWorker() {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      for (const s of await HostelSettings.find().select('hostel')) {
        await inProperty(s.hostel ?? null, async () => {
          await escalate();
          await dispatch();
        });
      }
    } catch {
      console.warn('Notification sweep interrupted');
    } finally {
      busy = false;
    }
  };
  void run();
  setInterval(run, 30000).unref();
}
