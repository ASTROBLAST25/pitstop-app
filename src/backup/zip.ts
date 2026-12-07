/**
 * Scrittura e lettura dei file ZIP dei backup (SPEC.md §9.1), senza tenere tutto in memoria.
 *
 * - Scrittura: libreria fflate in modalità "a flusso". Le foto (JPEG, già compresse) sono
 *   salvate così come sono; i file JSON sono compressi.
 * - Lettura: si usa l'indice in fondo al file ZIP (la "directory centrale"), che dice dove sta
 *   ogni file e quanto è grande. Così si può leggere un file alla volta, a pezzi.
 *
 * Il codice lavora su due piccole interfacce (ByteSink, ByteSource): sul telefono sono file
 * veri (src/backup/device-files.ts), nei test sul PC sono semplici array in memoria.
 */
import { inflateSync, strFromU8, strToU8, Zip, ZipDeflate, ZipPassThrough } from 'fflate';

/** Destinazione dei byte scritti (un file aperto in scrittura). */
export interface ByteSink {
  write(bytes: Uint8Array): void;
}

/** Sorgente di byte leggibile da qualsiasi posizione (un file aperto in lettura). */
export interface ByteSource {
  readonly size: number;
  read(offset: number, length: number): Uint8Array;
}

/** Errore per un file che non è uno ZIP valido o è danneggiato. */
export class ZipFormatError extends Error {}

const CHUNK = 512 * 1024;

// ---------------------------------------------------------------- scrittura

export interface ZipWriter {
  /** Aggiunge un file di testo (JSON), compresso. */
  addText(name: string, text: string): void;
  /** Aggiunge un file letto a pezzi da una sorgente, senza comprimerlo (foto JPEG). */
  addStored(name: string, source: ByteSource): void;
  /** Chiude lo ZIP scrivendo l'indice finale. */
  finish(): void;
}

export function createZipWriter(sink: ByteSink): ZipWriter {
  let failure: Error | null = null;
  const zip = new Zip((error, data) => {
    if (error) {
      failure = error;
      return;
    }
    sink.write(data);
  });
  const check = () => {
    if (failure) throw failure;
  };

  return {
    addText(name, text) {
      const entry = new ZipDeflate(name, { level: 6 });
      zip.add(entry);
      entry.push(strToU8(text), true);
      check();
    },
    addStored(name, source) {
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      if (source.size === 0) {
        entry.push(new Uint8Array(0), true);
      } else {
        for (let offset = 0; offset < source.size; offset += CHUNK) {
          const length = Math.min(CHUNK, source.size - offset);
          const bytes = source.read(offset, length);
          if (bytes.length !== length) throw new ZipFormatError(`Lettura incompleta di ${name}`);
          entry.push(bytes, offset + length >= source.size);
          check();
        }
      }
      check();
    },
    finish() {
      zip.end();
      check();
    },
  };
}

// ---------------------------------------------------------------- lettura

export interface ZipEntry {
  name: string;
  /** 0 = non compresso, 8 = compresso (deflate). */
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  /** Posizione dell'intestazione locale del file. */
  headerOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function u16(b: Uint8Array, i: number): number {
  return b[i] | (b[i + 1] << 8);
}
function u32(b: Uint8Array, i: number): number {
  return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
}

/** Legge l'indice dello ZIP. Lancia ZipFormatError se il file non è uno ZIP leggibile. */
export function readZipEntries(source: ByteSource): ZipEntry[] {
  if (source.size < 22) throw new ZipFormatError('Il file non è uno ZIP');
  // Il "record di fine" sta negli ultimi 22 byte, più un eventuale commento (max 65.535 byte).
  const tailLength = Math.min(source.size, 22 + 65535);
  const tailStart = source.size - tailLength;
  const tail = source.read(tailStart, tailLength);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipFormatError('Il file non è uno ZIP');

  const count = u16(tail, eocd + 10);
  const dirSize = u32(tail, eocd + 12);
  const dirOffset = u32(tail, eocd + 16);
  if (dirOffset + dirSize > source.size) throw new ZipFormatError('ZIP danneggiato');

  const dir = source.read(dirOffset, dirSize);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > dir.length || u32(dir, p) !== CENTRAL_SIGNATURE) throw new ZipFormatError('ZIP danneggiato');
    const method = u16(dir, p + 10);
    const crc = u32(dir, p + 16);
    const compressedSize = u32(dir, p + 20);
    const size = u32(dir, p + 24);
    const nameLength = u16(dir, p + 28);
    const extraLength = u16(dir, p + 30);
    const commentLength = u16(dir, p + 32);
    const headerOffset = u32(dir, p + 42);
    const name = strFromU8(dir.subarray(p + 46, p + 46 + nameLength));
    entries.push({ name, method, crc, compressedSize, size, headerOffset });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Posizione dei dati di un file (dopo la sua intestazione locale). */
function dataOffset(source: ByteSource, entry: ZipEntry): number {
  const header = source.read(entry.headerOffset, 30);
  if (header.length < 30 || u32(header, 0) !== LOCAL_SIGNATURE) throw new ZipFormatError('ZIP danneggiato');
  const start = entry.headerOffset + 30 + u16(header, 26) + u16(header, 28);
  if (start + entry.compressedSize > source.size) throw new ZipFormatError('ZIP danneggiato');
  return start;
}

/** Limite per i file letti per intero (manifest e dati): protegge da ZIP malformati. */
const MAX_WHOLE_ENTRY = 128 * 1024 * 1024;

/** Legge per intero un file piccolo (es. manifest.json) e ne controlla l'integrità. */
export function readEntryBytes(source: ByteSource, entry: ZipEntry): Uint8Array {
  if (entry.size > MAX_WHOLE_ENTRY || entry.compressedSize > MAX_WHOLE_ENTRY) {
    throw new ZipFormatError(`File troppo grande nello ZIP: ${entry.name}`);
  }
  const raw = source.read(dataOffset(source, entry), entry.compressedSize);
  let bytes: Uint8Array;
  if (entry.method === 0) bytes = raw;
  else if (entry.method === 8) {
    try {
      bytes = inflateSync(raw, { out: new Uint8Array(entry.size) });
    } catch {
      throw new ZipFormatError(`File danneggiato nello ZIP: ${entry.name}`);
    }
  } else throw new ZipFormatError(`Compressione non supportata: ${entry.name}`);
  if (bytes.length !== entry.size || crc32(bytes) !== entry.crc) {
    throw new ZipFormatError(`File danneggiato nello ZIP: ${entry.name}`);
  }
  return bytes;
}

export function readEntryText(source: ByteSource, entry: ZipEntry): string {
  return strFromU8(readEntryBytes(source, entry));
}

/**
 * Copia un file non compresso (una foto) verso una destinazione, a pezzi,
 * controllando alla fine che i byte siano quelli giusti.
 */
export function copyStoredEntry(source: ByteSource, entry: ZipEntry, sink: ByteSink): void {
  if (entry.method !== 0) {
    sink.write(readEntryBytes(source, entry));
    return;
  }
  const start = dataOffset(source, entry);
  let crc = CRC_INIT;
  for (let offset = 0; offset < entry.size; offset += CHUNK) {
    const length = Math.min(CHUNK, entry.size - offset);
    const bytes = source.read(start + offset, length);
    if (bytes.length !== length) throw new ZipFormatError(`File troncato nello ZIP: ${entry.name}`);
    crc = crcUpdate(crc, bytes);
    sink.write(bytes);
  }
  if (crcFinish(crc) !== entry.crc) throw new ZipFormatError(`File danneggiato nello ZIP: ${entry.name}`);
}

// ---------------------------------------------------------------- CRC-32

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
const CRC_INIT = 0xffffffff;

function crcUpdate(crc: number, bytes: Uint8Array): number {
  let c = crc;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return c;
}
function crcFinish(crc: number): number {
  return (crc ^ 0xffffffff) >>> 0;
}
export function crc32(bytes: Uint8Array): number {
  return crcFinish(crcUpdate(CRC_INIT, bytes));
}

// ---------------------------------------------------------------- memoria (test)

/** Sorgente e destinazione in memoria: per i test e per file piccoli. */
export function memorySource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: (offset, length) => bytes.slice(offset, Math.min(bytes.length, offset + length)),
  };
}

export function memorySink(): ByteSink & { bytes(): Uint8Array } {
  const chunks: Uint8Array[] = [];
  return {
    write: (bytes) => {
      chunks.push(bytes.slice());
    },
    bytes: () => {
      const total = chunks.reduce((sum, c) => sum + c.length, 0);
      const out = new Uint8Array(total);
      let p = 0;
      for (const c of chunks) {
        out.set(c, p);
        p += c.length;
      }
      return out;
    },
  };
}
