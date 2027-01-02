import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Page,
  Row,
  Heading,
  Box,
  Note,
  Button,
  Sheet,
  confirm,
  useList,
  useForm,
  useSave,
} from '../../components/Office';
import { useAuth } from '../_layout';

export default function Rooms() {
  const { user } = useAuth(),
    settings = user?.settings;
  const router = useRouter();
  const floors = useList('floors'),
    rooms = useList('rooms');
  const [panel, show] = useState(''),
    [filter, choose] = useState<number | null>(null);
  const history = useList('rooms/history', panel === 'Occupancy history');
  const { d, set, patch, field, values } = useForm();
  const close = () => {
    show('');
    set({});
  };
  const { save, busy } = useSave(() => {
    close();
    choose(null);
  });
  const floor = (f?: any) => {
    set(f || {});
    show('Floor');
  };
  const room = (r?: any) => {
    set(
      r || {
        wing: 'A',
        floorNumber: filter ?? floors.data?.[0]?.floorNumber,
        totalBeds: 2,
        monthlyRent: settings?.standardMonthlyRent,
        securityDeposit: settings?.securityDepositAmount,
        hasAc: false,
      },
    );
    show('Room');
  };
  const list: any[] = rooms.data || [];
  const beds = list.flatMap((r) => r.beds);
  const count = (status: string) => beds.filter((b) => b.status === status).length;
  return (
    <Page title="Rooms & beds" queries={[floors, rooms]}>
      <Box>
        <Heading>
          {count('AVAILABLE')} available · {count('OCCUPIED')} occupied
        </Heading>
        <Note>
          {count('RESERVED')} reserved · {count('MAINTENANCE')} under repair · {beds.length} total
        </Note>
        <Row>
          <Button label="+ Floor" active onPress={() => floor()} />
          <Button label="+ Room" active disabled={!floors.data?.length} onPress={() => room()} />
          <Button label="History" onPress={() => show('Occupancy history')} />
        </Row>
        {!floors.data?.length && <Note>Create your first floor to start adding rooms.</Note>}
      </Box>
      <Row>
        <Button label="All" active={filter === null} onPress={() => choose(null)} />
        {floors.data?.map((f: any) => (
          <Button
            key={f._id}
            label={f.name + ' · ' + f.vacantBeds + ' free'}
            active={filter === f.floorNumber}
            onPress={() => choose(f.floorNumber)}
          />
        ))}
      </Row>
      {floors.data
        ?.filter((f: any) => filter === null || filter === f.floorNumber)
        .map((f: any) => (
          <React.Fragment key={f._id}>
            <Row>
              <Heading>{f.name}</Heading>
              <Button label="Edit floor" onPress={() => floor(f)} />
            </Row>
            {list
              .filter((r) => r.floorNumber === f.floorNumber)
              .map((r) => (
                <Box key={r._id}>
                  <Heading>
                    Room {r.roomNumber} · {r.hasAc ? 'AC' : 'Non-AC'}
                  </Heading>
                  <Note>
                    {r.type} · Wing {r.wing} · ₹{r.monthlyRent} base rent
                  </Note>
                  {r.beds.map((b: any) => (
                    <Button
                      key={b._id}
                      active={b.status === 'OCCUPIED'}
                      disabled={!r.isActive}
                      label={
                        b.bedCode +
                        '  ·  ' +
                        (b.currentResident?.name || b.reservedFor || b.status) +
                        '  ·  ₹' +
                        b.monthlyRent
                      }
                      onPress={() => {
                        set(b);
                        show('Bed ' + b.bedCode);
                      }}
                    />
                  ))}
                  <Row>
                    <Button label="Edit room" onPress={() => room(r)} />
                    <Button
                      label={r.isActive ? 'Close for repairs' : 'Reopen'}
                      disabled={busy}
                      onPress={() =>
                        confirm(
                          'Update room ' + r.roomNumber + '?',
                          r.isActive ? 'Only empty rooms can close.' : 'All beds will become available.',
                          () => save('rooms/' + r._id + '/maintenance', { maintenance: r.isActive }),
                        )
                      }
                    />
                  </Row>
                </Box>
              ))}
          </React.Fragment>
        ))}
      {!!panel && (
        <Sheet title={panel} busy={busy} close={close}>
          {panel === 'Floor' ? (
            <>
              {field('floorNumber', 'Floor number (ground = 0)', 'number')}
              {field('name', 'Display name')}
              <Button
                active
                label="Save floor"
                onPress={() => save(d._id ? 'floors/' + d._id : 'floors', values('floorNumber'), !!d._id)}
              />
            </>
          ) : panel === 'Room' ? (
            <>
              <Note>Floor</Note>
              <Row>
                {floors.data.map((f: any) => (
                  <Button
                    key={f._id}
                    label={f.name}
                    active={d.floorNumber === f.floorNumber}
                    onPress={() => patch({ floorNumber: f.floorNumber })}
                  />
                ))}
              </Row>
              {field('roomNumber', 'Room number')}
              {field('wing', 'Wing')}
              {field('wifiSsid', 'Wi-Fi network (optional)')}
              <Heading>Beds and sharing</Heading>
              <Row>
                {[1, 2, 3, 4].map((n) => (
                  <Button
                    key={n}
                    label={String(n)}
                    active={d.totalBeds === n}
                    onPress={() => patch({ totalBeds: n })}
                  />
                ))}
                <Button
                  label={d.hasAc ? 'AC' : 'Non-AC'}
                  active={d.hasAc}
                  onPress={() => patch({ hasAc: !d.hasAc })}
                />
              </Row>
              <Note>
                Reducing capacity removes available beds from D backwards. Existing bed prices and signed
                agreements stay unchanged.
              </Note>
              {field('monthlyRent', 'Base rent for new beds (₹)', 'number')}
              {field('securityDeposit', 'Default deposit (₹)', 'number')}
              <Button
                label="Save room"
                active
                onPress={() =>
                  save(
                    d._id ? 'rooms/' + d._id + '/edit' : 'rooms',
                    values('monthlyRent', 'securityDeposit'),
                    !!d._id,
                  )
                }
              />
            </>
          ) : panel === 'Occupancy history' ? (
            <>
              <Note>Latest 200 changes, newest first</Note>
              {history.error ? (
                <Note>{history.error.message}</Note>
              ) : history.data?.length ? (
                history.data.map((a: any) => (
                  <Box key={a._id}>
                    <Heading>
                      {a.details.name} · {a.action.replace(/_/g, ' ')}
                    </Heading>
                    <Note>
                      {a.details.previous ? a.details.previous + ' → ' : ''}
                      {a.details.room} / {a.details.bed} · {a.userName}
                    </Note>
                    <Note>{new Date(a.createdAt).toLocaleString('en-IN')}</Note>
                  </Box>
                ))
              ) : (
                <Note>{history.isLoading ? 'Loading…' : 'No history yet.'}</Note>
              )}
            </>
          ) : (
            <>
              {d.currentResident ? (
                <>
                  <Heading>{d.currentResident.name}</Heading>
                  <Note>
                    Current rent ₹{d.currentResident.monthlyRent}. Use Residents to transfer or check out.
                  </Note>
                  <Button
                    label="Manage residents"
                    onPress={() => {
                      close();
                      router.push('/(admin)/residents');
                    }}
                  />
                </>
              ) : (
                <>
                  <Row>
                    {['AVAILABLE', 'RESERVED', 'MAINTENANCE'].map((status) => (
                      <Button
                        key={status}
                        label={status}
                        active={d.status === status}
                        onPress={() => patch({ status })}
                      />
                    ))}
                  </Row>
                  {d.status === 'RESERVED' && field('reservedFor', 'Reserve for')}
                </>
              )}
              {field('monthlyRent', 'Rent for next assignment (₹)', 'number')}
              <Button
                label="Save bed"
                active
                onPress={() =>
                  save('rooms/bed/' + d._id, {
                    ...values('monthlyRent'),
                    reservedFor: d.status === 'RESERVED' ? d.reservedFor : undefined,
                  })
                }
              />
            </>
          )}
        </Sheet>
      )}
    </Page>
  );
}
