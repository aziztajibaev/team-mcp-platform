const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

export type ZipFileEntry = {
  path: string;
  content: string | Buffer;
};

function crc32(input: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of input) {
    crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  const dosDate =
    ((year - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();
  return { time, date: dosDate };
}

function writeU16(buf: Buffer, value: number, offset: number): void {
  buf.writeUInt16LE(value & 0xffff, offset);
}

function writeU32(buf: Buffer, value: number, offset: number): void {
  buf.writeUInt32LE(value >>> 0, offset);
}

function normalizePath(path: string): string {
  return path
    .replace(/\\/g, "/")
    .split("/")
    .map(part => part.trim())
    .filter(Boolean)
    .join("/");
}

export function slugFileSegment(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "source"
  );
}

export function createZip(entries: ZipFileEntry[]): Buffer {
  const now = dosDateTime();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const filePath = normalizePath(entry.path);
    if (!filePath) {
      continue;
    }
    const name = Buffer.from(filePath, "utf8");
    const content = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, "utf8");
    const crc = crc32(content);

    const local = Buffer.alloc(30);
    writeU32(local, 0x04034b50, 0);
    writeU16(local, 20, 4);
    writeU16(local, 0x0800, 6);
    writeU16(local, 0, 8);
    writeU16(local, now.time, 10);
    writeU16(local, now.date, 12);
    writeU32(local, crc, 14);
    writeU32(local, content.length, 18);
    writeU32(local, content.length, 22);
    writeU16(local, name.length, 26);
    writeU16(local, 0, 28);
    localParts.push(local, name, content);

    const central = Buffer.alloc(46);
    writeU32(central, 0x02014b50, 0);
    writeU16(central, 20, 4);
    writeU16(central, 20, 6);
    writeU16(central, 0x0800, 8);
    writeU16(central, 0, 10);
    writeU16(central, now.time, 12);
    writeU16(central, now.date, 14);
    writeU32(central, crc, 16);
    writeU32(central, content.length, 20);
    writeU32(central, content.length, 24);
    writeU16(central, name.length, 28);
    writeU16(central, 0, 30);
    writeU16(central, 0, 32);
    writeU16(central, 0, 34);
    writeU16(central, 0, 36);
    writeU32(central, 0, 38);
    writeU32(central, offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + content.length;
  }

  const centralOffset = offset;
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const count = centralParts.length / 2;
  const end = Buffer.alloc(22);
  writeU32(end, 0x06054b50, 0);
  writeU16(end, 0, 4);
  writeU16(end, 0, 6);
  writeU16(end, count, 8);
  writeU16(end, count, 10);
  writeU32(end, centralSize, 12);
  writeU32(end, centralOffset, 16);
  writeU16(end, 0, 20);

  return Buffer.concat([...localParts, ...centralParts, end]);
}
