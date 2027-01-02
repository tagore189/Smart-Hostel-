import { dispatch, escalate, indiaDay, cutoff } from '../services/delivery';
import { Notification, User, Resident, EmergencyAlert, Complaint } from '../models';
export async function workChecks(
  request: any,
  assert: any,
  admin: string,
  resident: string,
  other: string,
  ticket: string,
  baseUrl: string,
) {
  const call = async (token: string, path: string, data?: any, method = data ? 'POST' : 'GET') =>
    request(path, {
      method,
      headers: { Authorization: 'Bearer ' + token },
      body: data ? JSON.stringify(data) : undefined,
    });
  async function ok(title: string, token: string, path: string, data?: any, method?: string) {
    const result = await call(token, path, data, method);
    assert(result.ok, title, result.data.message);
    if (!result.ok) throw new Error(title);
    return result.data.data;
  }
  const team = '/work/team';
  assert((await call(resident, team)).status === 403, 'Private staff roster');
  const info = {
    name: 'Fixture engineer',
    phone: '9555552111',
    email: 'engineer@example.invalid',
    role: 'Electrician',
    shift: 'DAY',
    department: 'Maintenance',
    grants: ['tasks', 'repairs', 'safety'],
  };
  const issued = await ok('Create service account', admin, team, info);
  const login = await call('', '/auth/login', { identifier: info.email, password: issued.temporaryPassword });
  const change = await call(login.data.token, '/auth/change-password', {
    currentPassword: issued.temporaryPassword,
    newPassword: 'FixLights789',
  });
  const tech = change.data.token;
  const mine = await ok('Staff first login', tech, '/work/mine');
  assert((await call(tech, '/admin/dashboard')).status === 403, 'Staff cannot enter manager dashboard');
  const path = team + '/' + mine.staff._id;
  const job = await ok('Assign daily task', admin, path + '/log', {
    kind: 'task',
    label: 'Fix bulb',
    date: indiaDay(),
    state: 'OPEN',
  });
  await ok('Staff marks assigned work done', tech, '/work/task/' + job._id, { note: 'Replaced' }, 'PUT');
  await ok('Record attendance', admin, path + '/log', {
    kind: 'duty',
    label: 'DAY',
    date: indiaDay(),
    state: 'PRESENT',
  });
  await ok('Schedule leave', admin, path + '/log', {
    kind: 'duty',
    label: 'DAY',
    date: indiaDay(2),
    state: 'LEAVE',
  });
  const file = async (token: string, path: string) =>
    fetch(baseUrl.slice(0, -4) + path, { headers: { Authorization: 'Bearer ' + token } });
  const before = (await Complaint.findById(ticket))!.attachments[0].url;
  assert((await file(tech, before)).status === 404, 'Unassigned employee cannot see repair photo');
  const issue = '/work/ticket/' + ticket;
  assert(
    !(await call(other, issue)).ok && !(await call(tech, issue)).ok,
    'Unrelated residents and staff denied',
  );
  await ok('Resident rates completed job', resident, '/complaints/' + ticket + '/feedback', { rating: 4 });
  await ok('Resident reopens job', resident, issue, { action: 'reopen', note: 'Issue persists' });
  await ok('Assign with ETA', admin, issue, {
    action: 'assign',
    staff: mine.staff._id,
    hours: 2,
    note: 'Please inspect',
  });
  assert((await file(tech, before)).ok, 'Assigned technician may open resident attachment');
  await ok('Upload completion photo', tech, issue, {
    action: 'photo',
    note: 'Replaced fixture',
    jpeg: '/9j/2Q==',
  });
  const after = (await Complaint.findById(ticket))!.attachments.at(-1)!.url;
  assert(
    (await file(resident, after)).ok && !(await file(other, after)).ok,
    'Completion photo limited to the right resident',
  );
  await ok('Assigned staff responds', tech, issue, { action: 'reply', note: 'On the way' });
  await ok('Start assigned work', tech, issue, { action: 'start', note: 'Inspecting' });
  await ok('Resident escalates', resident, issue, { action: 'escalate', note: 'Still unresolved' });
  const detail = await ok('View comments', resident, issue);
  assert(
    detail.comments.length === 1 && detail.ticket.priority === 'URGENT',
    'Message and escalation persisted',
  );
  await ok('Finish work', tech, issue, { action: 'finish', note: 'Done' });
  await ok(
    'Resident saves meal preference',
    resident,
    '/work/preference',
    { mealPreference: 'Vegetarian' },
    'PUT',
  );
  assert(
    !(await call(tech, '/work/preference', { mealPreference: 'Vegetarian' }, 'PUT')).ok,
    'Staff cannot edit resident diet',
  );
  const cook = '/work/kitchen';
  const list = await ok('Get kitchen register', admin, cook);
  assert(
    list.residents.some((r: any) => r.mealPreference === 'Vegetarian'),
    'Kitchen can plan for preferences',
  );
  const person = list.residents[0]._id;
  const mark = { label: 'Breakfast', person, date: indiaDay(), served: true };
  await ok('Mark attendance', admin, cook, mark);
  await ok('Mark attendance twice', admin, cook, mark);
  await ok('Record waste', admin, cook, { ...mark, kind: 'waste', quantity: 1.2 });
  const meal = (await call(admin, cook)).data.data.meals[0];
  assert(meal.served.length === 1 && meal.waste === 1.2, 'Meal register idempotent');
  assert(cutoff('2027-01-01', 'Breakfast') === Date.parse('2027-01-01T01:30:00Z'), 'Indian breakfast cutoff');
  assert(
    (await call(resident, '/mess/opt-out', { mealType: 'Breakfast', dateStr: indiaDay(-1) })).status === 409,
    'Past meal rejected',
  );
  await ok('Skip future meal', resident, '/mess/opt-out', { mealType: 'Dinner', dateStr: indiaDay(1) });
  const next = (await call(admin, cook + '?date=' + indiaDay(1))).data.data;
  assert(next.meals[3].expected === next.residents.length - 1, 'Opt outs reduce headcount');
  const a = await ok('Submit without coordinates', resident, '/emergency/silent-welfare-alert', {});
  await escalate(Date.now() + 130000);
  assert(!!(await EmergencyAlert.findById(a._id))?.escalatedAt, 'Pending request escalates');
  await ok('Authorized backup acknowledges', tech, '/work/welfare/' + a._id, {}, 'PUT');
  const history = await ok('Check private alert status', resident, '/work/welfare');
  assert(
    history.some((e: any) => e._id === a._id && e.acknowledgedAt && !e.latitude),
    'Resident sees acknowledgement',
  );
  assert(!(await call(other, '/work/welfare')).data.data.some((e: any) => e._id === a._id), 'Alerts private');
  await ok('Send technician on leave', admin, path, { ...info, status: 'ON_LEAVE' }, 'PUT');
  assert((await call(tech, '/work/mine')).status === 401, 'Suspended account loses access');
  const u = await User.findOne({ email: 'ananya.sharma@slgluxury.com' });
  const token = 'ExpoPushToken[local_test_only]';
  await ok('Register token', resident, '/auth/push-token', { pushToken: token });
  const rec = await Notification.create({
    recipient: u!._id,
    title: 'Private',
    message: 'Do not expose',
    type: 'SYSTEM',
  });
  process.env.ENABLE_EXPO_PUSH = 'true';
  let safe = true;
  try {
    await dispatch(async (_url, options) => {
      if (String(options?.body).includes('Do not expose')) safe = false;
      return Response.json({ data: { status: 'ok' } });
    });
  } finally {
    delete process.env.ENABLE_EXPO_PUSH;
  }
  assert(
    safe && (await Notification.findById(rec._id))?.delivery === 'accepted',
    'Mock push excludes sensitive content',
  );
  await ok('Read own notification', resident, '/notifications/' + rec._id + '/read', {});
  assert((await Notification.findById(rec._id))?.isRead, 'Read marker persists');
}
