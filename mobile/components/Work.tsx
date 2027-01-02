import React, { useState } from 'react';
import { Alert, Image, View, Linking } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { useAuth } from '../app/_layout';
import { Button, Box, Row, Note, Heading, Field, Page, Sheet, useForm, confirm } from './Office';
import * as Camera from 'expo-image-picker';
import * as Files from 'expo-file-system';
import * as Share from 'expo-sharing';
import { getToken } from '../services/storage';
import { API_BASE_URL } from '../constants/Config';
export const day = (offset = 0) =>
  new Date(Date.now() + 19800000 + offset * 86400000).toISOString().slice(0, 10);
export function useWork(path: string, interval = 0, enabled = true) {
  return useQuery({
    queryKey: ['work', path],
    queryFn: async () => (await api.get(path)).data,
    enabled,
    refetchInterval: interval || false,
    retry: 1,
  });
}
export function useAction(done?: () => void) {
  const cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ path, body, put }: { path: string; body: any; put: boolean }) =>
      (await (put ? api.put : api.post)(path, body)).data,
    onSuccess(data) {
      void cache.invalidateQueries();
      done?.();
      if (data?.temporaryPassword)
        Alert.alert(
          'Temporary password',
          data.temporaryPassword + '\n\nShare privately after checking identity. Expires in 24 hours.',
          [{ text: 'Done' }],
          { cancelable: false },
        );
    },
    onError: (e: Error) => Alert.alert('Unable to save', e.message),
  });
  return {
    busy: mutation.isPending,
    send: (path: string, body: any, put = false) => {
      if (!mutation.isPending) mutation.mutate({ path, body, put });
    },
  };
}
export function Choices({
  options,
  value,
  choose,
}: {
  options: string[];
  value: string;
  choose: (v: string) => void;
}) {
  return (
    <Row>
      {options.map((o) => (
        <Button key={o} label={o.replace(/_/g, ' ')} active={value === o} onPress={() => choose(o)} />
      ))}
    </Row>
  );
}
function Attachment({ file }: { file: any }) {
  const { user } = useAuth();
  const [uri, set] = useState(''),
    [busy, wait] = useState(false);
  React.useEffect(
    () => () => {
      if (uri) void Files.deleteAsync(uri, { idempotent: true });
    },
    [uri],
  );
  async function open() {
    if (!/^\/api\/complaints\/files\/[a-f0-9]{24}$/i.test(file.url) || !Files.cacheDirectory)
      return Alert.alert('Attachment unavailable');
    const ext = String(file.originalName).split('.').pop()?.toLowerCase();
    const suffix =
      ext && /^(jpg|jpeg|png|gif|webp|pdf|txt|doc|docx|mp4|webm|mov|avi)$/.test(ext) ? ext : 'bin';
    const path = Files.cacheDirectory + 'repair-' + Date.now() + '.' + suffix;
    wait(true);
    try {
      const result = await Files.downloadAsync(API_BASE_URL + file.url.slice(4), path, {
        headers: {
          Authorization: 'Bearer ' + (await getToken()),
          ...(user?.role === 'SUPER_ADMIN' && user.hostel ? { 'X-Hostel': user.hostel } : {}),
        },
      });
      if (result.status !== 200) throw Error('File is unavailable or access was revoked.');
      if (file.fileType === 'image') {
        set(path);
        return;
      }
      if (await Share.isAvailableAsync()) await Share.shareAsync(path);
      else Alert.alert('No compatible viewer');
      await Files.deleteAsync(path, { idempotent: true });
    } catch (e: any) {
      await Files.deleteAsync(path, { idempotent: true });
      Alert.alert('Could not open file', e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <View>
      {uri ? (
        <>
          <Image source={{ uri }} style={{ width: '100%', height: 230 }} resizeMode="contain" />
          <Button label="Hide photo" onPress={() => set('')} />
        </>
      ) : (
        <Button label={busy ? 'Opening…' : 'Open · ' + file.originalName} onPress={open} disabled={busy} />
      )}
    </View>
  );
}
export function Ticket({ id }: { id: string }) {
  const path = '/work/ticket/' + id;
  const query = useWork(path, 20000);
  const { user } = useAuth();
  const [note, write] = useState(''),
    [hours, time] = useState('24');
  const { send, busy } = useAction(() => write(''));
  const c = query.data?.ticket;
  if (!c) return <Note>{query.error?.message || 'Loading ticket…'}</Note>;
  const admin = ['ADMIN', 'SUPER_ADMIN', 'WARDEN'].includes(user?.role);
  const resident = user?.role === 'RESIDENT';
  const done = ['CLOSED', 'RESOLVED', 'REJECTED'].includes(c.status);
  const run = (action: string, extra = {}) => send(path, { action, note: note.trim() || action, ...extra });
  async function after() {
    try {
      if (!(await Camera.requestCameraPermissionsAsync()).granted)
        return Alert.alert('Allow the camera to take a repair photo.');
      const shot = await Camera.launchCameraAsync({ allowsEditing: true, quality: 0.25, base64: true });
      if (!shot.canceled) run('photo', { jpeg: shot.assets[0].base64 });
    } catch (e: any) {
      Alert.alert('Camera unavailable', e.message);
    }
  }
  return (
    <Box>
      <Heading>
        {c.status.replace(/_/g, ' ')} · {c.priority}
      </Heading>
      <Note>{c.description}</Note>
      <Note>
        {c.assignedStaffName || 'Unassigned'}
        {c.dueAt && !done ? ' · Due ' + new Date(c.dueAt).toLocaleString('en-IN') : ''}
        {c.escalatedAt ? ' · Escalated' : ''}
      </Note>
      {c.attachments.map((file: any) => (
        <Attachment file={file} key={file.url} />
      ))}
      {query.data.comments.map((m: any) => (
        <Note key={m._id}>
          {m.userName} · {m.message}
        </Note>
      ))}
      <Field label="Message or action note" value={note} change={write} long />
      <Row>
        <Button active label="Send reply" disabled={busy || !note.trim()} onPress={() => run('reply')} />
        {!done && !c.escalatedAt && (
          <Button
            danger
            label="Escalate"
            disabled={busy}
            onPress={() =>
              confirm('Escalate this issue?', 'The office will see it as urgent.', () => run('escalate'))
            }
          />
        )}
        {resident && done && <Button label="Reopen" disabled={busy} onPress={() => run('reopen')} />}
        {!resident && <Button label="After photo" disabled={busy} onPress={after} />}
        {!resident && !done && (
          <>
            <Button label="Start repair" onPress={() => run('start')} />
            <Button label="Mark resolved" onPress={() => run('finish')} />
          </>
        )}
      </Row>
      {admin && !done && (
        <>
          <Field label="Time to repair (hours)" numeric value={hours} change={time} />
          {!query.data.technicians.length && <Note>Enable repairs for an active employee in Staff.</Note>}
          {query.data.technicians.map((s: any) => (
            <Button
              key={s._id}
              label={'Assign · ' + s.name}
              onPress={() => run('assign', { staff: s._id, hours: Number(hours) })}
            />
          ))}
        </>
      )}
      {c.feedbackRating && (
        <Note>
          Resident rating · {c.feedbackRating}/5 {c.feedbackComment}
        </Note>
      )}
      {resident && done && (
        <>
          <Note>Rate the resolution</Note>
          <Row>
            {[1, 2, 3, 4, 5].map((n) => (
              <Button
                key={n}
                active={n === c.feedbackRating}
                label={n + ' ★'}
                onPress={() => send('/complaints/' + id + '/feedback', { rating: n, comment: note })}
              />
            ))}
          </Row>
        </>
      )}
    </Box>
  );
}
export function Kitchen() {
  const [open, show] = useState(false),
    [date, setDate] = useState(day()),
    [label, select] = useState('Breakfast'),
    [waste, setWaste] = useState('');
  const q = useWork('/work/kitchen?date=' + date, 0, open);
  const m = q.data?.meals.find((x: any) => x.label === label);
  const { send, busy } = useAction(() => setWaste(''));
  return (
    <>
      <Button label="Kitchen · headcount, attendance and waste" active onPress={() => show(true)} />
      {open && (
        <Sheet title="Kitchen register" close={() => show(false)} busy={busy}>
          <Row>
            {[-1, 0, 1, 2, 3, 4, 5, 6].map((n) => (
              <Button
                key={n}
                label={n === 0 ? 'Today' : day(n).slice(5)}
                active={day(n) === date}
                onPress={() => {
                  setDate(day(n));
                  setWaste('');
                }}
              />
            ))}
          </Row>
          <Choices
            options={['Breakfast', 'Lunch', 'Snacks', 'Dinner']}
            value={label}
            choose={(v) => {
              select(v);
              setWaste('');
            }}
          />
          {m ? (
            <>
              <Heading>
                {m.expected} expected · {m.served.length} served
              </Heading>
              <Note>
                {m.omitted.length} skipped · {m.waste} kg waste · Cutoff{' '}
                {new Date(m.cutoff).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </Note>
              {date <= day() && (
                <>
                  <Field label="Total waste (kg)" value={waste} change={setWaste} />
                  <Button
                    label="Save waste"
                    disabled={!waste.trim() || !Number.isFinite(Number(waste))}
                    onPress={() =>
                      send('/work/kitchen', { date, label, kind: 'waste', quantity: Number(waste) })
                    }
                  />
                </>
              )}
              {q.data.residents.map((r: any) => (
                <Button
                  key={r._id}
                  disabled={date > day() || m.omitted.includes(r._id)}
                  active={m.served.includes(r._id)}
                  label={
                    r.roomNumber +
                    ' · ' +
                    r.name +
                    ' · ' +
                    (r.mealPreference || 'No preference') +
                    (m.omitted.includes(r._id) ? ' · skipped' : m.served.includes(r._id) ? ' · served ✓' : '')
                  }
                  onPress={() =>
                    send('/work/kitchen', {
                      label,
                      date,
                      kind: 'meal',
                      person: r._id,
                      served: !m.served.includes(r._id),
                    })
                  }
                />
              ))}
            </>
          ) : (
            <Note>{q.error?.message || 'Loading…'}</Note>
          )}
        </Sheet>
      )}
    </>
  );
}
export function Team() {
  const q = useWork('/work/team');
  const { field, set, patch, d } = useForm();
  const [mode, display] = useState('');
  const close = () => {
    set({});
    display('');
  };
  const { send, busy } = useAction(close);
  const path = '/work/team' + (d._id ? '/' + d._id : '');
  const add = (s?: any) => {
    set({
      name: s?.name,
      phone: s?.phone,
      _id: s?._id,
      shift: s?.shift || 'DAY',
      status: s?.status || 'ACTIVE',
      department: s?.department || 'Maintenance',
      grants: s?.account?.grants || ['tasks'],
      date: day(),
    });
    display(s ? 'Manage employee' : 'New employee');
  };
  return (
    <Page title="Staff & duty roster" queries={[q]}>
      <Button active label="+ Add employee" onPress={() => add()} />
      {q.data?.roster.map((s: any) => (
        <Box key={s._id}>
          <Heading>
            {s.name} · {s.shift}
          </Heading>
          <Note>
            {s.role} · {s.department} · {s.status}
            {s.account?.recoveryRequested ? ' · Reset requested' : ''}
          </Note>
          <Row>
            <Button
              label="Call"
              onPress={() => Linking.openURL('tel:' + s.phone).catch(() => Alert.alert('Call', s.phone))}
            />
            {s.account && <Button label="Manage" active onPress={() => add(s)} />}
          </Row>
          {q.data.entries
            .filter((e: any) => e.person === s._id)
            .slice(0, 15)
            .map((e: any) => (
              <Note key={e._id}>
                {e.date} · {e.label} · {e.state} {e.note}
              </Note>
            ))}
        </Box>
      ))}
      {!!mode && (
        <Sheet title={mode} close={close} busy={busy}>
          {d._id ? (
            <>
              <Heading>{d.name}</Heading>
              <Choices
                options={['ACTIVE', 'ON_LEAVE', 'INACTIVE']}
                value={d.status}
                choose={(status) => patch({ status })}
              />
            </>
          ) : (
            <>
              {field('name', 'Full name')}
              {field('phone', 'Mobile number')}
              {field('email', 'Email')}
              {field('role', 'Job title')}
              <Choices
                options={['Maintenance', 'Kitchen', 'Housekeeping', 'Security', 'Administration']}
                value={d.department}
                choose={(department) => patch({ department })}
              />
            </>
          )}
          <Heading>Shift</Heading>
          <Choices
            options={['DAY', 'NIGHT', 'ROTATIONAL']}
            value={d.shift}
            choose={(shift) => patch({ shift })}
          />
          <Heading>Access</Heading>
          <Note>Tasks included. Safety access includes room and bed details for active alerts.</Note>
          <Row>
            {['repairs', 'safety'].map((g) => (
              <Button
                key={g}
                active={d.grants.includes(g)}
                label={g}
                onPress={() =>
                  patch({
                    grants: d.grants.includes(g) ? d.grants.filter((v: string) => v !== g) : [...d.grants, g],
                  })
                }
              />
            ))}
          </Row>
          <Button
            active
            label={d._id ? 'Save and end old sessions' : 'Issue login'}
            onPress={() => send(path, d, !!d._id)}
          />
          {d._id && (
            <>
              <Button
                label="Reset password"
                danger
                onPress={() =>
                  confirm(
                    'Identity verified?',
                    'Saves the chosen access and issues a temporary password.',
                    () => send(path, { ...d, reset: true }, true),
                  )
                }
              />
              <Heading>Attendance & tasks</Heading>
              {field('date', 'Date (YYYY-MM-DD)')}
              <Row>
                {['PRESENT', 'ABSENT', 'LEAVE'].map((state) => (
                  <Button
                    key={state}
                    label={state}
                    onPress={() => send(path + '/log', { kind: 'duty', date: d.date, state, label: d.shift })}
                  />
                ))}
              </Row>
              {field('label', 'Task description')}
              <Button
                label="Assign task"
                onPress={() =>
                  send(path + '/log', { kind: 'task', state: 'OPEN', date: d.date, label: d.label })
                }
              />
            </>
          )}
        </Sheet>
      )}
    </Page>
  );
}
export function Welfare() {
  const q = useWork('/work/welfare', 15000);
  const { user } = useAuth();
  const { send } = useAction();
  return (
    <Box>
      <Heading>Welfare requests</Heading>
      {q.error ? (
        <Note>Unable to verify status. Call directly.</Note>
      ) : !q.data?.length ? (
        <Note>{q.isLoading ? 'Checking…' : 'No requests to show'}</Note>
      ) : (
        q.data.map((v: any) => (
          <Box key={v._id}>
            <Heading>
              {v.roomNumber ? 'Room ' + v.roomNumber + ' / ' + v.bedCode + ' · ' : ''}
              {v.status}
            </Heading>
            <Note>
              {new Date(v.timestamp).toLocaleString('en-IN')} {v.escalatedAt ? ' · Escalated' : ''}
              {v.acknowledgedAt
                ? ' · Acknowledged ' + new Date(v.acknowledgedAt).toLocaleString('en-IN')
                : ''}{' '}
              {v.handledByName}
            </Note>
            {user.role === 'STAFF' && v.status === 'TRIGGERED' && (
              <Button label="Acknowledge" onPress={() => send('/work/welfare/' + v._id, {}, true)} />
            )}
          </Box>
        ))
      )}
    </Box>
  );
}
export function Duty() {
  const { user, signOut } = useAuth();
  const q = useWork('/work/mine', 30000);
  const { send } = useAction();
  const [ticket, choose] = useState('');
  return (
    <Page title="My shift" queries={[]}>
      <Row>
        <Heading>
          {user?.name} · {q.data?.staff.shift}
        </Heading>
        <Button label="Sign out" onPress={signOut} />
      </Row>
      {q.error && <Note>{q.error.message}</Note>}
      {user?.grants?.includes('safety') && <Welfare />}
      {q.data?.tickets.map((t: any) => (
        <Button
          key={t._id}
          label={t.roomNumber + ' · ' + t.title + ' · ' + t.status}
          onPress={() => choose(t._id)}
        />
      ))}
      {q.data?.entries.map((e: any) => (
        <Box key={e._id}>
          <Heading>{e.label}</Heading>
          <Note>
            {e.date} · {e.state}
          </Note>
          {e.state === 'OPEN' && (
            <Button
              label="Mark completed"
              onPress={() => send('/work/task/' + e._id, { note: 'Completed' }, true)}
            />
          )}
        </Box>
      ))}
      {ticket && (
        <Sheet title="Repair" busy={false} close={() => choose('')}>
          <Ticket id={ticket} />
        </Sheet>
      )}
    </Page>
  );
}

export function Diet() {
  const { resident, refreshUser } = useAuth();
  const { busy, send } = useAction(() => void refreshUser());
  return (
    <Box>
      <Heading>Meal preference</Heading>
      <Note>Shared with the kitchen for planning. Confirm allergies directly with staff.</Note>
      <Row>
        {['Vegetarian', 'Non-vegetarian', 'No preference'].map((mealPreference) => (
          <Button
            key={mealPreference}
            label={mealPreference}
            active={mealPreference === (resident?.mealPreference || 'No preference')}
            disabled={busy}
            onPress={() => send('/work/preference', { mealPreference }, true)}
          />
        ))}
      </Row>
    </Box>
  );
}
