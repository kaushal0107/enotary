import fs from "node:fs/promises";
import path from "node:path";

export interface StorageDriver {
  name: string;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
}

const localRoot = process.env.UPLOAD_DIR ?? "./uploads";

const localDriver: StorageDriver = {
  name: "local",
  async put(key, body) {
    const target = path.join(localRoot, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body);
  },
  async get(key) {
    return fs.readFile(path.join(localRoot, key));
  },
};

function s3Driver(): StorageDriver {
  const bucket = process.env.S3_BUCKET!;
  const region = process.env.S3_REGION ?? "auto";
  const endpoint = process.env.S3_ENDPOINT;

  let clientPromise: Promise<{ client: unknown; commands: Record<string, unknown> }> | null = null;

  async function connect() {
    if (!clientPromise) {
      clientPromise = (async () => {
        const sdk = (await import(/* @vite-ignore */ "@aws-sdk/client-s3" as string)) as any;
        const client = new sdk.S3Client({
          region,
          ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
          credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY_ID!,
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
          },
        });
        return { client, commands: { Put: sdk.PutObjectCommand, Get: sdk.GetObjectCommand } };
      })();
    }
    return clientPromise;
  }

  return {
    name: "s3",
    async put(key, body, contentType) {
      const { client, commands } = await connect();
      const Put = commands.Put as new (input: unknown) => unknown;
      await (client as { send: (c: unknown) => Promise<unknown> }).send(
        new Put({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }),
      );
    },
    async get(key) {
      const { client, commands } = await connect();
      const Get = commands.Get as new (input: unknown) => unknown;
      const response = (await (client as { send: (c: unknown) => Promise<unknown> }).send(
        new Get({ Bucket: bucket, Key: key }),
      )) as { Body: { transformToByteArray: () => Promise<Uint8Array> } };
      return Buffer.from(await response.Body.transformToByteArray());
    },
  };
}

export const storage: StorageDriver = process.env.S3_BUCKET ? s3Driver() : localDriver;
