import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../server/app.js";

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return app(req as never, res as never);
}
