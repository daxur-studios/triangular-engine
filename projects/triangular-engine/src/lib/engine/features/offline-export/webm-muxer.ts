/**
 * A minimal WebM muxer for the packets WebCodecs emits, so an offline export
 * can produce a real file without a `MediaRecorder` or a bundled muxer
 * dependency.
 *
 * It writes one video track, keyframe flags and timecodes. There is no seeking
 * index, which every player tolerates for progressive playback but which means
 * the file cannot be scrubbed precisely; remux with ffmpeg when that matters.
 */

/** One encoded video chunk, as handed back by `VideoEncoder`. */
export interface IWebmPacket {
  readonly data: Uint8Array;
  /** Presentation timestamp in microseconds. */
  readonly timestampUs: number;
  /** Frame duration in microseconds. */
  readonly durationUs: number;
  readonly keyFrame: boolean;
}

/** Maximum span of one Cluster before starting a new one, ms. Keeps the int16 relative timecode valid. */
const MAX_CLUSTER_SPAN_MS = 30_000;

/**
 * Wrap VP8/VP9 WebCodecs packets into a playable WebM file.
 *
 * @param packets Encoded chunks in presentation order.
 * @param width Frame width in pixels.
 * @param height Frame height in pixels.
 * @param codec The WebCodecs codec string that produced the packets (`vp09.…` maps to VP9, anything else to VP8).
 */
export function muxToSimpleWebm(
  packets: readonly IWebmPacket[],
  width: number,
  height: number,
  codec: string,
): Uint8Array {
  const codecId = codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8';
  const durationMs =
    packets.length > 0
      ? Math.round((packets[packets.length - 1].timestampUs + packets[packets.length - 1].durationUs) / 1000)
      : 1000;

  const ebmlHeader = ebmlElement(
    [0x1a, 0x45, 0xdf, 0xa3],
    concatBytes([
      ebmlUint([0x42, 0x86], 1),
      ebmlUint([0x42, 0xf7], 1),
      ebmlUint([0x42, 0xf2], 4),
      ebmlUint([0x42, 0xf3], 8),
      ebmlString([0x42, 0x82], 'webm'),
      ebmlUint([0x42, 0x87], 2),
      ebmlUint([0x42, 0x85], 2),
    ]),
  );

  const segmentInfo = ebmlElement(
    [0x15, 0x49, 0xa9, 0x66],
    concatBytes([ebmlUint([0x2a, 0xd7, 0xb1], 1_000_000), ebmlFloat64([0x44, 0x89], durationMs)]),
  );

  const videoElem = ebmlElement([0xe0], concatBytes([ebmlUint([0xb0], width), ebmlUint([0xba], height)]));
  const trackEntry = ebmlElement(
    [0xae],
    concatBytes([
      ebmlUint([0xd7], 1),
      ebmlUint([0x73, 0xc5], 1),
      ebmlUint([0x83], 1),
      ebmlString([0x86], codecId),
      videoElem,
    ]),
  );
  const tracks = ebmlElement([0x16, 0x54, 0xae, 0x6b], trackEntry);

  const clusters: Uint8Array[] = [];
  let clusterTimeMs = 0;
  let clusterBlocks: Uint8Array[] = [];
  for (const packet of packets) {
    const packetTimeMs = Math.max(0, Math.round(packet.timestampUs / 1000));
    if (clusterBlocks.length > 0 && packetTimeMs - clusterTimeMs >= MAX_CLUSTER_SPAN_MS) {
      clusters.push(
        ebmlElement([0x1f, 0x43, 0xb6, 0x75], concatBytes([ebmlUint([0xe7], clusterTimeMs), ...clusterBlocks])),
      );
      clusterBlocks = [];
      clusterTimeMs = packetTimeMs;
    } else if (clusterBlocks.length === 0) {
      clusterTimeMs = packetTimeMs;
    }
    const relativeMs = Math.max(0, Math.min(0x7fff, packetTimeMs - clusterTimeMs));
    const flags = packet.keyFrame ? 0x80 : 0x00;
    const header = new Uint8Array([0x81, (relativeMs >> 8) & 0xff, relativeMs & 0xff, flags]);
    clusterBlocks.push(ebmlElement([0xa3], concatBytes([header, packet.data])));
  }
  if (clusterBlocks.length > 0 || clusters.length === 0) {
    clusters.push(
      ebmlElement([0x1f, 0x43, 0xb6, 0x75], concatBytes([ebmlUint([0xe7], clusterTimeMs), ...clusterBlocks])),
    );
  }

  const segmentBody = concatBytes([segmentInfo, tracks, ...clusters]);
  const segment = ebmlElement([0x18, 0x53, 0x80, 0x67], segmentBody);
  return concatBytes([ebmlHeader, segment]);
}

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function u16be(value: number): Uint8Array {
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff]);
}

function u32be(value: number): Uint8Array {
  return new Uint8Array([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

function ebmlSize(length: number): Uint8Array {
  return new Uint8Array([0x01, 0, 0, 0, (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff]);
}

function ebmlElement(id: readonly number[], payload: Uint8Array): Uint8Array {
  return concatBytes([new Uint8Array(id), ebmlSize(payload.byteLength), payload]);
}

function ebmlUint(id: readonly number[], value: number): Uint8Array {
  const raw = value <= 0xff ? new Uint8Array([value]) : value <= 0xffff ? u16be(value) : u32be(value);
  return ebmlElement(id, raw);
}

function ebmlString(id: readonly number[], text: string): Uint8Array {
  return ebmlElement(id, ascii(text));
}

function ebmlFloat64(id: readonly number[], value: number): Uint8Array {
  const buffer = new ArrayBuffer(8);
  new DataView(buffer).setFloat64(0, value, false);
  return ebmlElement(id, new Uint8Array(buffer));
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
