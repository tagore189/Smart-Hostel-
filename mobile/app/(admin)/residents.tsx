import React, { useState } from 'react';
import { Alert, Image, Linking } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  Page,
  Row,
  Heading,
  Box,
  Note,
  Field,
  Button,
  Sheet,
  Reset,
  confirm,
  useList,
  useForm,
  useSave,
} from '../../components/Office';
import { api } from '../../services/api';
import { useAuth } from '../_layout';

const day = (v: string) => v?.slice(0, 10) || '';
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export default function Residents() {
  const { user } = useAuth();
  const [search, find] = useState(''),
    [page, go] = useState(1),
    [filter, choose] = useState('ACTIVE'),
    [panel, show] = useState('');
  const people = useList(
    'residents?status=' + filter + '&page=' + page + '&limit=20&search=' + encodeURIComponent(search),
  );
  const rooms = useList('rooms', panel === 'Check in' || panel === 'Transfer');
  const { d, set, field, patch, values } = useForm();
  const close = () => {
    show('');
    set({});
  };
  const { save, busy } = useSave(close);
  const add = () => {
    set({ joiningDate: today(), workOrCollege: '', kycVerified: false });
    show('Check in');
  };
  async function details(id: string) {
    try {
      const r = (await api.get('/admin/residents/' + id)).data;
      set({
        ...r,
        joiningDate: day(r.joiningDate),
        agreementEndDate: day(r.agreementEndDate),
        emergencyContactName: r.emergencyContact?.name,
        emergencyContactRelation: r.emergencyContact?.relation,
        emergencyContactPhone: r.emergencyContact?.phone,
      });
      show('Resident file');
    } catch (e: any) {
      Alert.alert('Unable to open file', e.message);
    }
  }
  async function photo(camera: boolean) {
    try {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        Alert.alert('Camera permission required');
        return;
      }
      const options: ImagePicker.ImagePickerOptions = {
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.35,
        base64: true,
        mediaTypes: ['images'],
      };
      const result = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)(
        options,
      );
      if (result.canceled) return;
      const value = result.assets[0].base64;
      if (!value?.startsWith('/9j/') || value.length > 700000) {
        Alert.alert('Choose a smaller JPEG portrait', 'Crop more tightly or choose an image below 500 KB.');
        return;
      }
      patch({ photo: value });
    } catch (e: any) {
      Alert.alert('Photo unavailable', e.message);
    }
  }
  const available = (rooms.data || [])
    .filter((r: any) => r.isActive)
    .flatMap((r: any) =>
      r.beds
        .filter((b: any) => b.status === 'AVAILABLE')
        .map((b: any) => ({ ...b, deposit: r.securityDeposit })),
    );
  const selected = available.find((b: any) => b.roomNumber === d.roomNumber && b.bedCode === d.bedCode);
  const path = 'residents/' + d._id;
  const picker = (
    <Box>
      <Heading>Available beds</Heading>
      <Note>Room / bed · new rent</Note>
      {rooms.error ? (
        <Note>{rooms.error.message}</Note>
      ) : available.length ? (
        <Row>
          {available.map((b: any) => (
            <Button
              key={b._id}
              label={b.roomNumber + ' / ' + b.bedCode + ' · ₹' + b.monthlyRent}
              active={selected?._id === b._id}
              onPress={() =>
                patch({
                  roomNumber: b.roomNumber,
                  bedCode: b.bedCode,
                  monthlyRent: b.monthlyRent,
                  securityDeposit: b.deposit,
                })
              }
            />
          ))}
        </Row>
      ) : (
        <Note>
          {rooms.isLoading ? 'Loading…' : 'No free beds. Add capacity or release a reservation in Rooms.'}
        </Note>
      )}
    </Box>
  );
  const canMove = !user?.grants || user.grants.includes('rooms');
  return (
    <Page title="Residents" queries={[people]}>
      <Box>
        <Row>
          <Heading>Resident directory</Heading>
          <Button label="+ Check in & invite" disabled={!canMove} active onPress={add} />
        </Row>
        <Field
          label="Search by name, room or phone"
          value={search}
          change={(v) => {
            find(v);
            go(1);
          }}
        />
        <Row>
          {['ACTIVE', 'INACTIVE', 'ALL'].map((v) => (
            <Button
              key={v}
              label={v === 'INACTIVE' ? 'Former' : v === 'ACTIVE' ? 'Active' : 'All'}
              active={v === filter}
              onPress={() => {
                choose(v);
                go(1);
              }}
            />
          ))}
        </Row>
      </Box>
      {people.data?.map((r: any) => (
        <Box key={r._id}>
          <Heading>{r.name}</Heading>
          <Note>
            {r.roomNumber} / {r.bedCode} · {r.status} · ₹{r.monthlyRent} per month
          </Note>
          <Note>
            {r.kycVerified ? 'Identity verified' : 'Identity check pending'}
            {r.recoveryRequested ? ' · Password reset requested' : ''}
          </Note>
          <Row>
            <Button label="Open file" active onPress={() => details(r._id)} />
            <Button
              label="Call"
              onPress={() => Linking.openURL('tel:' + r.phone).catch(() => Alert.alert('Call', r.phone))}
            />
          </Row>
        </Box>
      ))}
      {!people.data?.length && <Note>No matching residents on this page.</Note>}
      <Row>
        <Button label="Previous" disabled={page === 1} onPress={() => go(page - 1)} />
        <Note>Page {page}</Note>
        <Button label="Next" disabled={people.data?.length !== 20} onPress={() => go(page + 1)} />
      </Row>
      {!!panel && (
        <Sheet title={panel} busy={busy} close={close}>
          {panel === 'Resident file' ? (
            <>
              {d.photo && (
                <Image
                  source={{ uri: 'data:image/jpeg;base64,' + d.photo }}
                  style={{ height: 128, width: 128, borderRadius: 22 }}
                />
              )}
              <Heading>
                {d.name} · {d.status}
              </Heading>
              <Box>
                <Note>
                  {d.phone} · {d.email}
                </Note>
                <Note>
                  {d.homeAddress || 'No address supplied'}
                  {'\n'}
                  {d.workOrCollege}
                </Note>
                <Note>{d.kycVerified ? 'Identity verified' : 'Identity check pending'}</Note>
                <Heading>
                  Room {d.roomNumber} / {d.bedCode}
                </Heading>
                <Note>
                  Rent ₹{d.monthlyRent} · Deposit ₹{d.securityDeposit}
                </Note>
                <Note>
                  {d.joiningDate} to {d.agreementEndDate || 'unspecified'}
                </Note>
                <Heading>Emergency contact</Heading>
                <Note>
                  {d.emergencyContactName} · {d.emergencyContactRelation} · {d.emergencyContactPhone}
                </Note>
              </Box>
              {d.status === 'ACTIVE' && (
                <>
                  <Row>
                    <Button label="Edit details" active onPress={() => show('Edit resident')} />
                    <Button label="Transfer" disabled={!canMove} onPress={() => show('Transfer')} />
                  </Row>
                  {d.recoveryRequested && <Note>Password reset requested</Note>}
                  <Reset name={d.name} path={path} save={save} />
                  <Button
                    danger
                    disabled={!canMove}
                    label="Check out and deactivate"
                    onPress={() =>
                      confirm(
                        'Check out ' + d.name + '?',
                        'This frees the bed and revokes access immediately. The stay history is retained.',
                        () =>
                          save('rooms/vacate', {
                            roomNumber: d.roomNumber,
                            bedCode: d.bedCode,
                            residentId: d._id,
                          }),
                      )
                    }
                  />
                </>
              )}
            </>
          ) : panel === 'Transfer' ? (
            <>
              <Heading>{d.name}</Heading>
              {picker}
              <Note>The new bed rate replaces the monthly rent. The existing deposit stays unchanged.</Note>
              <Button
                active
                disabled={!selected}
                label="Confirm transfer"
                onPress={() =>
                  confirm(
                    'Transfer ' + d.name + '?',
                    d.roomNumber + ' / ' + d.bedCode + ' · ₹' + d.monthlyRent + ' monthly',
                    () =>
                      save('rooms/assign', {
                        residentId: d._id,
                        roomNumber: d.roomNumber,
                        bedCode: d.bedCode,
                      }),
                  )
                }
              />
            </>
          ) : (
            <>
              {panel === 'Check in' && <><Note>After check-in, share the temporary password privately. The resident can join using their registered email or phone within 24 hours.</Note>{picker}</>}
              <Heading>Personal details</Heading>
              {field('name', 'Full name')}
              {field('email', 'Email')}
              {field('phone', 'Mobile number')}
              {field('workOrCollege', 'Employer or college (optional)')}
              {field('homeAddress', 'Permanent address', 'long')}
              {d.photo && (
                <Image
                  source={{ uri: 'data:image/jpeg;base64,' + d.photo }}
                  style={{ height: 96, width: 96, borderRadius: 16 }}
                />
              )}
              <Row>
                <Button label="Take portrait" onPress={() => photo(true)} />
                <Button label="Choose photo" onPress={() => photo(false)} />
              </Row>
              <Note>Only add a portrait with consent. Do not upload identity documents.</Note>
              <Button
                active={d.kycVerified}
                label={d.kycVerified ? 'Identity verified ✓' : 'Mark identity as verified'}
                onPress={() => patch({ kycVerified: !d.kycVerified })}
              />
              <Heading>Emergency contact</Heading>
              {field('emergencyContactName', 'Contact name')}
              {field('emergencyContactRelation', 'Relationship')}
              {field('emergencyContactPhone', 'Contact phone')}
              <Heading>Stay agreement</Heading>
              {field('joiningDate', 'Move-in date (YYYY-MM-DD)')}
              {field('agreementEndDate', 'Agreement end (YYYY-MM-DD)')}
              {field('monthlyRent', 'Monthly rent (₹)', 'number')}
              {field('securityDeposit', 'Deposit (₹)', 'number')}
              <Button
                active
                label={d._id ? 'Save changes' : 'Create resident and issue password'}
                disabled={!d._id && !selected}
                onPress={() =>
                  save(d._id ? path : 'residents', values('monthlyRent', 'securityDeposit'), !!d._id)
                }
              />
            </>
          )}
        </Sheet>
      )}
    </Page>
  );
}
