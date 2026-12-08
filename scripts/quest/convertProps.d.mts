export declare const CONVERTER_VERSION: number;
export declare const MAX_TRIANGLES: number;
export declare const PROPS: Readonly<Record<string, { mask?: string }>>;
export interface MlpDecoded {
  vertexCount: number;
  indexCount: number;
  materialCount: number;
  min: number[];
  max: number[];
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  mask: Uint8Array | null;
  indices: Uint16Array;
}
export declare function convert(buf: Uint8Array, name: string, opts?: object): { buf: Uint8Array; summary: Record<string, unknown> };
export declare function decodeMlp(buf: Uint8Array, name?: string): MlpDecoded;
