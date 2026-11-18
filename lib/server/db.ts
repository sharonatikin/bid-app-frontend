// import dns from 'node:dns';
// import mongoose from 'mongoose';
// import { env, assertSafeConfig } from './env';
// import { allModels } from './models';

// if (process.env.MONGO_DNS_OVERRIDE === 'true') dns.setServers(['8.8.8.8', '1.1.1.1']);

// // Cache the connection on globalThis so dev hot-reloads and serverless-style re-imports reuse it.
// const g = globalThis as unknown as { __mongoReady?: Promise<typeof mongoose> };

// export function connect(): Promise<typeof mongoose> {
//   if (!g.__mongoReady) {
//     assertSafeConfig();
//     g.__mongoReady = mongoose
//       .connect(env.mongoUri, {
//         serverSelectionTimeoutMS: 8000,
//         maxPoolSize: 20,
//       })
//       .then(async (m) => {
//         await Promise.all(allModels().map((model) => model.init())); // build indexes once
//         return m;
//       })
//       .catch((err) => {
//         g.__mongoReady = undefined; // allow a retry on the next request
//         throw err;
//       });
//   }
//   return g.__mongoReady;
// }


import mongoose from 'mongoose';

let cached = global as any;

if (!cached.mongoose) {
  cached.mongoose = { conn: null, promise: null };
}

export async function connect() {
  if (cached.mongoose.conn) {
    return cached.mongoose.conn;
  }
  
  if (!cached.mongoose.promise) {
    const opts = {
      bufferCommands: false,
    };
    
    cached.mongoose.promise = mongoose
    .connect('mongodb://127.0.0.1:27017/preowned', opts)
    .then((mongoose) => {
      return mongoose;
    });
  }

  try {
    cached.mongoose.conn = await cached.mongoose.promise;
  } catch (e) {
    cached.mongoose.promise = null;
    throw e;
  }
  
  return cached.mongoose.conn;
}
export const bucketDb = async () => (await connect()).connection.db!;