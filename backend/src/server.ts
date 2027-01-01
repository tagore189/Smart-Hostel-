import {startWorker} from './services/delivery';
import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { limit } from './middleware/limits';
import { env } from './config/env';
import { connectDB } from './config/db';
import { initSocket } from './services/socket';
import routes from './routes';
import { errorHandler } from './middleware/errorHandler';

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
initSocket(server);

// Security & utility middleware
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.set('query parser', 'simple');
app.use('/api', limit(600));
app.use(['/api/auth/login', '/api/auth/forgot', '/api/auth/change-password'], limit(20));
app.use('/api/complaints/upload', limit(12));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const send = res.json.bind(res);
  res.json = (body: any) =>
    send(
      res.statusCode >= 500 && env.NODE_ENV === 'production'
        ? { success: false, message: 'Unable to complete the request.' }
        : body,
    );
  next();
});

// API Routes
app.use('/api', routes);

// Global Error Handler
app.use(errorHandler);

const startServer = async () => {
  try {
    await connectDB();

    // Auto-seed sample data if database is empty
    const { User } = await import('./models');
    const userCount = await User.countDocuments();
    if (userCount === 0 && env.NODE_ENV === 'development' && !process.env.MONGODB_URI) {
      console.log('[Server] Database is empty. Seeding initial data for SLG Luxury PG...');
      const { runSeed } = await import('./seed/seed');
      await runSeed(false);
      console.log('[Server] Initial data seeding complete!');
    }

    startWorker();
    server.listen(env.PORT, () => {
      console.log(
        `[Server] SLG Luxury Ladies PG Backend API listening on port ${env.PORT} (${env.NODE_ENV})`,
      );
      console.log(`[Server] Location: ${env.HOSTEL_LOCALITY}, ${env.HOSTEL_CITY}, ${env.HOSTEL_STATE}`);
    });
  } catch (error) {
    console.error('[Server] Failed to start server. Check configuration, database access and indexes.');
    process.exit(1);
  }
};

if (require.main === module) {
  startServer();
}

export { app, server };
