import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { Admin } from "./models";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  seeded: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var _mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis._mongooseCache ?? {
  conn: null,
  promise: null,
  seeded: false,
};

globalThis._mongooseCache = cached;

async function ensureKeyIndexes(db: mongoose.mongo.Db) {
  const keysCollection = db.collection("keys");
  const indexes = await keysCollection.indexes();

  // If a legacy unique index `key_1` exists without a partial filter,
  // documents using `keyValue` (without `key`) collide on `{ key: null }`.
  const legacyKeyIndex = indexes.find((idx) => idx.name === "key_1" && idx.unique);
  if (legacyKeyIndex && !legacyKeyIndex.partialFilterExpression) {
    await keysCollection.dropIndex("key_1");
    await keysCollection.createIndex(
      { key: 1 },
      {
        name: "key_1",
        unique: true,
        partialFilterExpression: { key: { $type: "string" } },
      }
    );
  }

  const keyValueIndex = indexes.find((idx) => idx.name === "keyValue_1");
  if (keyValueIndex && !keyValueIndex.partialFilterExpression) {
    await keysCollection.dropIndex("keyValue_1");
  }
  if (!keyValueIndex || !keyValueIndex.partialFilterExpression) {
    await keysCollection.createIndex(
      { keyValue: 1 },
      {
        name: "keyValue_1",
        unique: true,
        partialFilterExpression: { keyValue: { $type: "string" } },
      }
    );
  }
}

export async function connectDB(): Promise<typeof mongoose> {
  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    throw new Error("Please define the MONGODB_URI environment variable");
  }

  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    cached.promise = mongoose.connect(MONGODB_URI).then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
    if (!cached.seeded) {
      cached.seeded = true;
      if (cached.conn.connection.db) {
        await ensureKeyIndexes(cached.conn.connection.db);
      }
      const existingAdmin = await Admin.findOne({ username: "gohan" });
      if (!existingAdmin) {
        const hashedPassword = await bcrypt.hash("joizubben", 10);
        await Admin.create({
          username: "gohan",
          password: hashedPassword,
        });
      }
    }
    return cached.conn;
  } catch (error) {
    cached.promise = null;
    console.error("MongoDB connection error:", error);
    throw error;
  }
}

export { mongoose };
