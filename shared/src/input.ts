export const Btn = {
  forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32, sprint: 64,
  fire: 128, aim: 256, reload: 512, grenade: 1024, use: 2048,
} as const;

export interface InputCmd {
  seq: number;
  buttons: number;
  yaw: number;
  pitch: number;
  /** Requested weapon slot, 0-3. */
  slot: number;
  /** Server timestamp (ms) the client was rendering other players at; drives lag compensation. */
  viewTime: number;
}

const BYTES = 4 + 2 + 4 + 4 + 1 + 8;

export function encodeInputs(cmds: readonly InputCmd[]): ArrayBuffer {
  const buf = new ArrayBuffer(1 + cmds.length * BYTES);
  const d = new DataView(buf);
  d.setUint8(0, cmds.length);
  let o = 1;
  for (const c of cmds) {
    d.setUint32(o, c.seq); o += 4;
    d.setUint16(o, c.buttons); o += 2;
    d.setFloat32(o, c.yaw); o += 4;
    d.setFloat32(o, c.pitch); o += 4;
    d.setUint8(o, c.slot); o += 1;
    d.setFloat64(o, c.viewTime); o += 8;
  }
  return buf;
}

/** Returns null for anything malformed: the server never trusts packet shape. */
export function decodeInputs(data: unknown): InputCmd[] | null {
  let view: DataView;
  if (data instanceof ArrayBuffer) view = new DataView(data);
  else if (ArrayBuffer.isView(data)) view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  else return null;
  if (view.byteLength < 1) return null;
  const n = view.getUint8(0);
  if (n > 32 || view.byteLength !== 1 + n * BYTES) return null;
  const out: InputCmd[] = [];
  let o = 1;
  for (let i = 0; i < n; i++) {
    const c: InputCmd = {
      seq: view.getUint32(o), buttons: view.getUint16(o + 4), yaw: view.getFloat32(o + 6),
      pitch: view.getFloat32(o + 10), slot: view.getUint8(o + 14), viewTime: view.getFloat64(o + 15),
    };
    o += BYTES;
    if (!Number.isFinite(c.yaw) || !Number.isFinite(c.pitch) || !Number.isFinite(c.viewTime)) return null;
    if (Math.abs(c.pitch) > 1.6 || c.slot > 3) return null;
    out.push(c);
  }
  return out;
}
