import mongoose from 'mongoose';
import { env, assertSafeConfig } from './env';
import { allModels } from './models';

// Cache the connection on globalThis so dev hot-reloads and serverless-style re-imports reuse it.
const g = globalThis as unknown as { __mongoReady?: Promise<typeof mongoose> };

export function connect(): Promise<typeof mongoose> {
  if (!g.__mongoReady) {
    assertSafeConfig();
    g.__mongoReady = mongoose
      .connect(env.mongoUri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 20 })
      .then(async (m) => {
        await Promise.all(allModels().map((model) => model.init())); // build indexes once
        return m;
      })
      .catch((err) => {
        g.__mongoReady = undefined; // allow a retry on the next request
        throw err;
      });
  }
  return g.__mongoReady;
}

export const bucketDb = async () => (await connect()).connection.db!;
