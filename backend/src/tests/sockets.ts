import { io, Socket } from 'socket.io-client';
import { emitEmergencyAlert } from '../services/socket';

export async function socketChecks(
  url: string,
  assert: (ok: boolean, title: string) => void,
  manager: string,
  resident: string,
) {
  const sockets: Socket[] = [];
  function connect(token: string) {
    const s = io(new URL(url).origin, {
      auth: { token },
      forceNew: true,
      transports: ['websocket'],
      reconnection: false,
      timeout: 3000,
    });
    sockets.push(s);
    return new Promise<boolean>((resolve) => {
      s.once('connect', () => resolve(true));
      s.once('connect_error', () => resolve(false));
    });
  }
  try {
    assert(!(await connect('')), 'Socket requires authentication');
    assert(
      (await connect(manager)) && (await connect(resident)),
      'Valid staff and resident sessions connect',
    );
    let seen = false;
    sockets[2].onAny(() => {
      seen = true;
    });
    const received = new Promise<any>((resolve) => {
      const t = setTimeout(() => resolve(null), 1500);
      sockets[1].once('emergency:alert', (v) => {
        clearTimeout(t);
        resolve(v);
      });
    });
    emitEmergencyAlert({ residentName: 'Fixture' });
    const data = await received;
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert(
      data?.refresh === true && Object.keys(data).length === 1 && !seen,
      'Only managers get a private-data-free emergency refresh',
    );
  } finally {
    sockets.forEach((s) => s.disconnect());
  }
}
