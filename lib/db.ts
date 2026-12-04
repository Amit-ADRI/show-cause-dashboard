import mongoose from "mongoose";
import { migrateLegacyRecords } from "@/lib/models/showcause";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("Please define the MONGODB_URI environment variable in .env.local");
}

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  /** One-time upgrade of older records, run once per server process. */
  migration?: Promise<void>;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? { conn: null, promise: null };
global.mongooseCache = cached;

export async function connectDB(): Promise<typeof mongoose> {
  if (!cached.conn) {
    if (!cached.promise) {
      mongoose.set("strictQuery", true);
      cached.promise = mongoose.connect(MONGODB_URI!);
    }
    cached.conn = await cached.promise;
  }

  cached.migration ??= migrateLegacyRecords().catch((err) => {
    console.error("Record migration failed:", err);
    cached.migration = undefined; // retry on the next request
  });
  await cached.migration;
  return cached.conn;
}
