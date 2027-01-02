import {portfolios} from './portfolios';
import { User } from '../models';
export async function operationsTests(
  request: any,
  assert: (ok: boolean, title: string, detail?: string) => void,
  warden: string,
  resident: string,
) {
  const login = async (identifier: string, password: string) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) });
  const root = await login('owner@example.invalid', 'Welcome@123');
  const token = root.data.token;
  const call = async (path: string, body?: any, method = body ? 'POST' : 'GET', site?: string, key = token) =>
    request(path, {
      method,
      headers: { Authorization: 'Bearer ' + key, ...(site ? { 'X-Hostel': site } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  const check = async (
    title: string,
    path: string,
    body?: any,
    method?: string,
    site?: string,
    key?: string,
  ) => {
    const r = await call(path, body, method, site, key);
    assert(r.ok, title, String(r.status) + ' ' + (r.data.message || ''));
    return r.data.data;
  };
  const settings = {
    hostelName: 'North Hall',
    locality: 'KPHB',
    streetName: 'Test Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    phoneWarden: '9000000081',
    phoneSecurity: '9000000082',
    tagline: 'Campus housing',
    standardMonthlyRent: 7500,
    securityDepositAmount: 0,
    rules: ['Quiet hours from 10 pm'],
    emailContact: 'test@example.org',
  };
  assert(
    (await call('/admin/owner/overview', undefined, 'GET', undefined, warden)).status === 403,
    'Wardens cannot open owner controls',
  );
  await portfolios(request,assert,token,settings);
  const created = await check('Create second property', '/admin/owner/hostels', settings);
  const site = created.hostel;
  const blank = await call('/admin/owner/settings', { ...settings, standardMonthlyRent: -1 }, 'PUT', site);
  assert(blank.status === 400, 'Reject invalid owner rent');

  const admin = (title: string, path: string, body?: any, method?: string) =>
    check(title, '/admin/' + path, body, method, site);
  await admin('Update property settings', 'owner/settings', { ...settings, tagline: 'Welcome' }, 'PUT');
  assert(
    (await call('/admin/rooms', undefined, 'GET', site, warden)).status === 403,
    'Reject hostel switch by non-owner',
  );
  assert(
    (await call('/residents/me', undefined, 'GET', site, resident)).status === 403,
    'Resident cannot read a different hostel',
  );
  const manager = await admin('Create manager', 'owner/managers', {
    name: 'Office',
    email: 'office@example.org',
    phone: '9000000083',
    role: 'WARDEN',
    grants: ['rooms'],
  });
  const account = await login('office@example.org', manager.temporaryPassword);
  const changed = await call(
    '/auth/change-password',
    { currentPassword: manager.temporaryPassword, newPassword: 'FirstChange123' },
    'POST',
    undefined,
    account.data.token,
  );
  const mgr = changed.data.token;
  assert(
    (await call('/admin/residents', undefined, 'GET', undefined, mgr)).status === 403,
    'Manager grants limit access',
  );
  assert(
    (await call('/auth/me', undefined, 'GET', undefined, account.data.token)).status === 401,
    'Password change revokes old token',
  );
  assert(
    (await call('/complaints', undefined, 'GET', undefined, mgr)).status === 403,
    'Manager cannot use restricted resident API',
  );
  assert(
    (await call('/admin/rooms/assign', {}, 'PUT', undefined, mgr)).status === 403,
    'Room-only account cannot transfer residents',
  );
  const floor = await admin('Add ground floor', 'floors', { floorNumber: 0, name: 'Ground' });
  await admin('Rename floor', 'floors/' + floor._id, { floorNumber: 0, name: 'Ground floor' }, 'PUT');
  const info = {
    floorNumber: 0,
    wing: 'A',
    totalBeds: 2,
    roomNumber: '204',
    monthlyRent: 7500,
    securityDeposit: 0,
    hasAc: true,
  };
  const room = await admin('Room numbers may repeat across properties', 'rooms', info);
  await admin('Expand to four beds', 'rooms/' + room._id + '/edit', { ...info, totalBeds: 4 }, 'PUT');
  const rooms = await check('Manager reads home property', '/admin/rooms', undefined, 'GET', undefined, mgr);
  assert(rooms.length === 1 && rooms[0].beds.length === 4, 'Isolated room capacity');
  const bed = rooms[0].beds.find((b: any) => b.bedCode === 'D');
  await admin(
    'Reserve a bed and change rate',
    'rooms/bed/' + bed._id,
    { status: 'RESERVED', monthlyRent: 8200, reservedFor: 'Incoming guest' },
    'PUT',
  );
  const changeRoom = '/admin/rooms/' + room._id + '/edit';
  assert((await call(changeRoom, info, 'PUT', site)).status === 409, 'Cannot shrink over a reservation');
  await admin(
    'Release reservation',
    'rooms/bed/' + bed._id,
    { status: 'AVAILABLE', monthlyRent: 8200 },
    'PUT',
  );
  const form = {
    name: 'Test resident',
    phone: '9000000021',
    email: 'first@example.org',
    roomNumber: '204',
    bedCode: 'A',
    monthlyRent: 7500,
    securityDeposit: 0,
    joiningDate: '2027-01-01',
    agreementEndDate: '2027-11-30',
    homeAddress: 'Test town',
    emergencyContactName: 'Parent',
    emergencyContactPhone: '9000000022',
    emergencyContactRelation: 'Parent',
    workOrCollege: 'College',
  };
  const second = { ...form, email: 'second@example.org', phone: '9000000023' };
  const race = await Promise.all([form, second].map((b) => call('/admin/residents', b, 'POST', site)));
  assert(
    race.filter((r) => r.ok).length === 1 && race.some((r) => r.status === 409),
    'Simultaneous check-ins yield exactly one winner',
    race.map((r) => r.data.message || r.status).join(','),
  );
  assert(
    (await User.countDocuments({ email: { $in: [form.email, second.email] } })) === 1,
    'No orphan account from losing check-in',
  );
  const winner = race.find((r) => r.ok).data.data;
  const r = winner.resident;
  assert(r.securityDeposit === 0 && !r.kycVerified, 'Zero deposit and unverified KYC preserved');
  const path = 'residents/' + r._id;
  assert(!(await call('/admin/' + path)).ok, 'Cross-property resident id blocked');
  await admin(
    'Edit resident and verify KYC',
    path,
    { ...form, phone: r.phone, email: r.email, kycVerified: true },
    'PUT',
  );
  const forgot = await call('/auth/forgot', { identifier: r.email });
  const record = await admin('View recovery request', path);
  assert(forgot.ok && !!record.recoveryRequested && record.kycVerified, 'Recovery queued for office');
  const reset = await admin('Verified reset', path + '/recover', { verified: true }, 'PUT');
  assert(!(await login(r.email, winner.temporaryPassword)).ok, 'Replaced temporary password refused');
  const sign = await login(r.email, reset.temporaryPassword);
  const session = await call(
    '/auth/change-password',
    { currentPassword: reset.temporaryPassword, newPassword: 'LongChangedPass4' },
    'POST',
    undefined,
    sign.data.token,
  );
  assert(!sign.data.resident && !sign.data.user.settings, 'First login withholds private stay data');
  const bearer = session.data.token;
  const stay = await check(
    'Resident can access own room',
    '/residents/stay',
    undefined,
    'GET',
    undefined,
    bearer,
  );
  assert(stay.room._id === room._id, 'Room lookup scoped to hostel');
  await admin(
    'Transfer resident to D',
    'rooms/assign',
    { residentId: r._id, roomNumber: '204', bedCode: 'D' },
    'PUT',
  );
  const stale = await call(
    '/admin/rooms/vacate',
    { residentId: r._id, roomNumber: '204', bedCode: 'A' },
    'PUT',
    site,
  );
  assert(stale.status === 409, 'Stale checkout cannot release a previous bed');
  const moved = await admin('Read moved resident', path);
  assert(moved.monthlyRent === 8200 && moved.bedCode === 'D', 'Transfer applies destination bed rate');
  const maintenance = 'rooms/' + room._id + '/maintenance';
  assert(
    !(await call('/admin/' + maintenance, { maintenance: true }, 'PUT', site)).ok,
    'Block maintenance on occupied rooms',
  );
  await admin('Checkout', 'rooms/vacate', { residentId: r._id, roomNumber: '204', bedCode: 'D' }, 'PUT');
  assert(
    (await call('/auth/me', undefined, 'GET', undefined, bearer)).status === 401,
    'Checkout revokes sessions',
  );
  const audit = await admin('Occupancy history', 'rooms/history');
  assert(audit.length === 3, 'Check-in, transfer and checkout recorded');
  await admin('Remove beds', 'rooms/' + room._id + '/edit', info, 'PUT');
  await admin('Close room for repairs', maintenance, { maintenance: true }, 'PUT');
  await admin('Reopen room', maintenance, { maintenance: false }, 'PUT');
  await admin('Publish scoped notice', 'notices', {
    title: 'For this building',
    content: 'Scoped notice',
    category: 'Important',
    priority: 'HIGH',
    audienceScope: 'ALL',
  });
  const firstNotices = await call('/notices', undefined, 'GET', undefined, resident);
  assert(
    !firstNotices.data.data.some((x: any) => x.title === 'For this building'),
    'Other property does not receive notice',
  );
  const loggedOut = await call('/auth/logout', {}, 'POST', undefined, mgr);
  assert(
    loggedOut.ok && (await call('/auth/me', undefined, 'GET', undefined, mgr)).status === 401,
    'Logout revokes issued credentials',
  );
  const overview = await admin('Combined portfolio', 'owner/overview');
  assert(
    overview.sites.length === 2 &&
      overview.sites.some((s: any) => s.hostel === site && s.beds === 2 && s.occupied === 0),
    'Correct separate totals',
  );
  const activeManager = (await login('office@example.org', 'FirstChange123')).data.token;
  assert(
    (await call('/admin/rooms', undefined, 'GET', undefined, activeManager)).ok,
    'New login restores access before disable',
  );
  await admin('Disable manager', 'owner/managers/' + manager._id, { grants: [], isActive: false }, 'PUT');
  assert(
    (await call('/admin/rooms', undefined, 'GET', undefined, activeManager)).status === 401,
    'Disabled manager loses access',
  );
  let limited = false;
  for (let n = 0; n <= 20; n++) {
    const reply = await call('/auth/forgot', { identifier: 'unknown@example.invalid' });
    if (reply.status === 429) {
      limited = true;
      break;
    }
  }
  assert(limited, 'Throttle repeated recovery requests');
}
