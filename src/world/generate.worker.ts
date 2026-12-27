import { obey, type Order } from './generate';

const port = self as unknown as { onmessage: (e: MessageEvent<Order>) => void; postMessage(data: unknown, transfer: Transferable[]): void };
port.onmessage = (e) => {
  const out = obey(e.data);
  port.postMessage(out, [out.buffer as ArrayBuffer]);
};
