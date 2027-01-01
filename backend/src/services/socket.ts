import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/User';
import { property } from '../config/scope';

let io: Server | null = null;
export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: env.CLIENT_URL } });
  io.use(async (socket, next) => {
    try {
      const c = jwt.verify(socket.handshake.auth?.token, env.JWT_SECRET, {
        algorithms: ['HS256'],
      }) as jwt.JwtPayload;
      const u = await User.findById(c.id);
      if (!u?.isActive || u.version !== c.version || u.mustChangePassword || !c.exp) throw new Error();
      socket.data = {
        id: String(u._id),
        admin:
          ['ADMIN', 'WARDEN', 'SUPER_ADMIN'].includes(u.role) &&
          (!u.grants || u.grants.includes('emergency')),
        hostel: u.hostel,
        exp: c.exp,
      };
      next();
    } catch {
      next(new Error('Sign in required'));
    }
  });
  io.on('connection', (s) => {
    s.join('user:' + s.data.id);
    if (s.data.admin) s.join('admin:' + (s.data.hostel ?? 'primary'));
    const timer = setTimeout(() => s.disconnect(true), Math.min(2147483647, s.data.exp * 1000 - Date.now()));
    s.once('disconnect', () => clearTimeout(timer));
  });
  return io;
}
export const getIO = () => io;
export const revokeSockets = (id: string) => io?.in('user:' + id).disconnectSockets(true);
// Invalidate only. Clients must pass current HTTP authorization to read details.
export const emitToAdmins = (event: string, _data: unknown) =>
  io?.to('admin:' + (property() ?? 'primary')).emit(event, { refresh: true });
export const emitEmergencyAlert = (data: unknown) => emitToAdmins('emergency:alert', data);
export const emitToUser = (id: string, event: string, _data: unknown) =>
  io?.to('user:' + id).emit(event, { refresh: true });
