import { generate, type Job } from './generate';

const port = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage(data: unknown, transfer: Transferable[]): void };
port.onmessage = (e) => {
  const out = generate(e.data);
  port.postMessage(out, [out.buffer as ArrayBuffer]);
};
