import React, { useState } from 'react';
import { Alert } from 'react-native';
import {
  Page,
  Row,
  Heading,
  Box,
  Note,
  Button,
  Sheet,
  Reset,
  confirm,
  useList,
  useForm,
  useSave,
} from '../../components/Office';
import { useAuth } from '../_layout';
const scopes = [
  'residents',
  'rooms',
  'payments',
  'notices',
  'mess',
  'emergency',
  'complaints',
  'staff',
  'reports',
];
const money = (n: number) => '₹' + n.toLocaleString('en-IN');
export default function Owner() {
  const { user, switchHostel, refreshUser } = useAuth();
  const overview = useList('owner/overview', user?.role === 'SUPER_ADMIN');
  const [panel, show] = useState('');
  const { d, set, patch, values, field } = useForm();
  const close = () => {
    show('');
    set({});
  };
  const { save, busy } = useSave(() => {
    close();
    void refreshUser();
  });
  const data = overview.data,
    sites: any[] = data?.sites || [];
  const current = sites.find((x) => (x.hostel ?? null) === (user?.hostel ?? null));
  const sum = (key: string) => sites.reduce((n, s) => n + s[key], 0);
  const settings = (s?: any) => {
    set(s ? { ...s, rules: s.rules.join('\n') } : { rules: '' });
    show('Hostel settings');
  };
  const manager = (m?: any) => {
    set({
      ...m,
      role: m?.role || 'WARDEN',
      grants: m?.grants ?? (m ? scopes : []),
      isActive: m?.isActive ?? true,
    });
    show('Manager access');
  };
  if (user?.role !== 'SUPER_ADMIN')
    return (
      <Page title="Owner" queries={[]}>
        <Note>Owner access required.</Note>
      </Page>
    );
  return (
    <Page title="Owner console" queries={[overview]}>
      <Box>
        <Heading>All hostels · {data?.month}</Heading>
        <Heading>{money(sum('revenue'))} collected</Heading>
        <Note>
          {sum('occupied')} of {sum('beds')} beds occupied across {sites.length} properties
        </Note>
        <Button label="+ Add hostel" active onPress={() => settings()} />
      </Box>
      {sites.map((s) => (
        <Box key={s._id}>
          <Heading>{s.hostelName}</Heading>
          <Note>
            {s.locality} · {s.occupied}/{s.beds} beds · {money(s.revenue)}
          </Note>
          <Row>
            <Button
              active={current === s}
              label={current === s ? 'Selected' : 'Switch hostel'}
              onPress={() => {
                if (current !== s)
                  switchHostel(s.hostel ?? null).catch((e) => Alert.alert('Switch failed', e.message));
              }}
            />
            {current === s && <Button label="Edit settings" onPress={() => settings(s)} />}
          </Row>
        </Box>
      ))}
      <Heading>{current?.hostelName} · Access</Heading>
      <Note>Manager rights apply to the selected hostel. Verify identity before resetting credentials.</Note>
      <Button label="+ Appoint admin or warden" active onPress={() => manager()} />
      {data?.managers.map((m: any) => (
        <Box key={m._id}>
          <Heading>{m.name}</Heading>
          <Note>
            {m.role} · {m.isActive ? 'Active' : 'Disabled'}
            {m.recoveryRequested ? ' · Reset requested' : ''}
          </Note>
          <Note>{m.email}</Note>
          <Row>
            <Button label="Manage access" onPress={() => manager(m)} />
            {m.isActive && <Reset name={m.name} path={'owner/managers/' + m._id} save={save} />}
          </Row>
        </Box>
      ))}
      <Box>
        <Heading>Recent activity</Heading>
        {data?.audit.map((a: any) => (
          <Note key={a._id}>
            {new Date(a.createdAt).toLocaleString('en-IN')} · {a.userName || 'Operator'}
            {'\n'}
            {a.action}
          </Note>
        ))}
      </Box>
      {!!panel && (
        <Sheet title={panel} busy={busy} close={close}>
          {panel === 'Hostel settings' ? (
            <>
              <Heading>Identity and address</Heading>
              {field('hostelName', 'Hostel name')}
              {field('tagline', 'Brand tagline')}
              {field('streetName', 'Building and street')}
              {field('locality', 'Locality')}
              {field('city', 'City')}
              {field('state', 'State')}
              {field('pincode', 'PIN code')}
              <Heading>Contacts and pricing</Heading>
              {field('phoneWarden', 'Warden phone')}
              {field('phoneSecurity', 'Security desk phone')}
              {field('emailContact', 'Support email')}
              {field('standardMonthlyRent', 'Default rent (₹)', 'number')}
              {field('securityDepositAmount', 'Default deposit (₹)', 'number')}
              {field('rules', 'House rules, one per line', 'long')}
              <Button
                active
                label={d._id ? 'Save settings' : 'Create hostel'}
                onPress={() =>
                  save(
                    d._id ? 'owner/settings' : 'owner/hostels',
                    {
                      ...values('standardMonthlyRent', 'securityDepositAmount'),
                      rules: d.rules
                        .split('\n')
                        .map((v: string) => v.trim())
                        .filter(Boolean),
                    },
                    !!d._id,
                  )
                }
              />
            </>
          ) : (
            <>
              {d._id ? (
                <>
                  <Heading>
                    {d.name} · {d.role}
                  </Heading>
                  <Button
                    label={d.isActive ? 'Active · tap to disable' : 'Disabled · tap to enable'}
                    active={d.isActive}
                    onPress={() => patch({ isActive: !d.isActive })}
                  />
                </>
              ) : (
                <>
                  {field('name', 'Full name')}
                  {field('email', 'Email')}
                  {field('phone', 'Phone')}
                  <Row>
                    {['WARDEN', 'ADMIN'].map((role) => (
                      <Button
                        key={role}
                        active={d.role === role}
                        label={role}
                        onPress={() => patch({ role })}
                      />
                    ))}
                  </Row>
                </>
              )}
              <Heading>Allowed modules</Heading>
              <Note>
                All managers see the overview. Select Rooms and Residents together for admissions and
                transfers.
              </Note>
              <Row>
                {scopes.map((g) => (
                  <Button
                    key={g}
                    active={d.grants.includes(g)}
                    label={g}
                    onPress={() =>
                      patch({
                        grants: d.grants.includes(g)
                          ? d.grants.filter((v: string) => v !== g)
                          : [...d.grants, g],
                      })
                    }
                  />
                ))}
              </Row>
              <Button
                label={d._id ? 'Save and revoke previous sessions' : 'Create account'}
                active
                onPress={() =>
                  d._id
                    ? confirm('Update access?', 'Previous sessions will end.', () =>
                        save('owner/managers/' + d._id, d),
                      )
                    : save('owner/managers', d, false)
                }
              />
            </>
          )}
        </Sheet>
      )}
    </Page>
  );
}
