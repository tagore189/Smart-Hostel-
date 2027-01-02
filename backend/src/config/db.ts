import mongoose from 'mongoose';
import { env } from './env';

mongoose.set('transactionAsyncLocalStorage', true);
let ephemeral: import('mongodb-memory-server').MongoMemoryReplSet | undefined;
export async function connectDB() {
  if (mongoose.connection.readyState === 1) return mongoose.connection.host;
  if (env.NODE_ENV === 'test' || (env.NODE_ENV === 'development' && !process.env.MONGODB_URI)) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');
    ephemeral = await MongoMemoryReplSet.create({
      replSet: { count: 1, args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
    });
  }
  try {
    await mongoose.connect(ephemeral?.getUri('hostel_test') ?? env.MONGODB_URI);
    const info = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (!info.setName && info.msg !== 'isdbgrid') throw new Error();
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
    console.log('[DB] Connected to MongoDB');
    return mongoose.connection.host;
  } catch {
    await closeDB();
    throw new Error('MongoDB startup failed. Check replica set, indexes and connection settings.');
  }
}
export async function closeDB() {
  await mongoose.disconnect();
  await ephemeral?.stop();
  ephemeral = undefined;
}
