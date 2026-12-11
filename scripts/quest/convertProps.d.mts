export declare const CONVERTER_VERSION: number;
export declare const MAX_TRIANGLES: number;
export declare const LANDMARK_MAX_TRIANGLES: number;
export declare const WEBP_QUALITY: number;
export declare const PROPS: Readonly<Record<string, { mask?: string; texture?: boolean; cap: number }>>;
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
  uvs: Float32Array | null;
  indices: Uint16Array;
}
export declare function convert(buf: Uint8Array, name: string, opts?: object): { buf: Uint8Array; summary: Record<string, unknown> };
export declare function decodeMlp(buf: Uint8Array, name?: string): MlpDecoded;
export declare function baseColorImage(buf: Uint8Array, name?: string): { bytes: Uint8Array; mime: string };
export declare function webpOf(buf: Uint8Array, name?: string): Uint8Array;
