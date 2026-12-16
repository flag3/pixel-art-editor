import type { Color, ColorCount } from "../color/types";
import type { TileOrder } from "./types";
import type { Size } from "../pixels/types";
import type { Compression } from "../compression/types";
import { compressGen1 } from "../compression/gen1Compressor";
import { decompressGen1 } from "../compression/gen1Decompressor";
import { compressGen2 } from "../compression/gen2Compressor";
import { decompressGen2 } from "../compression/gen2Decompressor";

export const hexToBytes = (hex: string): Uint8Array => {
  const cleanHex = hex.replaceAll(/\s+/g, "").replace(/^0x/i, "").toUpperCase();
  if (!/^[0-9A-F]*$/.test(cleanHex) || cleanHex.length % 2 !== 0) {
    throw new Error("Invalid hex string");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
};

export const bytesToHex = (data: Uint8Array): string =>
  Array.from(data)
    .map((byte) => byte.toString(16).padStart(2, "0").toUpperCase())
    .join(" ");

const COLOR_BITS: Record<Color, [number, number]> = {
  white: [0, 0],
  lightgray: [1, 0],
  darkgray: [0, 1],
  black: [1, 1],
};

interface BitsToColorMap {
  readonly [bits: string]: Color;
}

const BITS_TO_COLOR: BitsToColorMap = {
  "00": "white",
  "10": "lightgray",
  "01": "darkgray",
  "11": "black",
};

export interface ValidationResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface DecompressionResult extends ValidationResult<Array<Array<Color>>> {
  detectedSize?: Size;
}

export const createInitialPixels = (size: Size): Array<Array<Color>> => {
  return Array.from({ length: size.width }, () =>
    Array.from({ length: size.height }, () => "white" as Color),
  );
};

const bitsToPixel = (bit1: string, bit2: string): Color => {
  const color = BITS_TO_COLOR[`${bit1}${bit2}`];
  if (!color) {
    throw new Error("Invalid bits combination");
  }
  return color;
};

const forEachTile = (
  size: Size,
  tileOrder: TileOrder,
  visit: (xStart: number, yStart: number) => void,
): void => {
  if (tileOrder === "rows") {
    for (let y = 0; y < size.height; y += 8) {
      for (let x = 0; x < size.width; x += 8) {
        visit(x, y);
      }
    }
    return;
  }

  const reversed = tileOrder === "columnsReversed";
  const step = reversed ? -8 : 8;
  for (let x = reversed ? size.width - 8 : 0; x >= 0 && x < size.width; x += step) {
    for (let y = 0; y < size.height; y += 8) {
      visit(x, y);
    }
  }
};

export const pixelsToHex = (
  pixels: Array<Array<Color>>,
  tileOrder: TileOrder,
  colorCount: ColorCount,
  compression: Compression = "none",
): string => {
  const result: Array<string> = [];
  const width = pixels.length;
  const height = pixels[0].length;

  const convertBlockToHex = (x_start: number, y_start: number) => {
    for (let y = y_start; y < y_start + 8; y++) {
      let bin1 = "";
      let bin2 = "";
      for (let x = x_start; x < x_start + 8; x++) {
        const [bit1, bit2] = COLOR_BITS[pixels[x][y]];
        bin1 += bit1;
        bin2 += bit2;
      }
      if (colorCount === 4) {
        result.push(
          Number.parseInt(bin1, 2).toString(16).padStart(2, "0").toUpperCase(),
          Number.parseInt(bin2, 2).toString(16).padStart(2, "0").toUpperCase(),
        );
      } else {
        result.push(Number.parseInt(bin2, 2).toString(16).padStart(2, "0").toUpperCase());
      }
    }
  };

  forEachTile({ width, height }, tileOrder, convertBlockToHex);

  const hexString = result.join(" ");

  if (compression === "none") {
    return hexString;
  }

  try {
    const bytes = hexToBytes(hexString);
    return compression === "gen1"
      ? bytesToHex(compressGen1(bytes))
      : bytesToHex(compressGen2(bytes));
  } catch {
    // ponytail: compression failure (e.g. gen1 on a non-square sprite) silently
    // falls back to uncompressed hex — surface an error if users get confused
    return hexString;
  }
};

export const hexToPixels = (
  hex: string,
  size: Size,
  tileOrder: TileOrder,
  colorCount: ColorCount,
): ValidationResult<Array<Array<Color>>> => {
  const cleanedHexValue = hex.replaceAll(/\s+/g, "");
  if (/[^a-fA-F0-9]/.test(cleanedHexValue)) {
    return { success: false, error: "Invalid characters detected in the HEX string." };
  }
  if (cleanedHexValue.length % 2 !== 0) {
    return { success: false, error: "The HEX string has an odd number of characters." };
  }

  let hexArray: Array<string> = [];
  for (let i = 0; i < cleanedHexValue.length; i += 2) {
    hexArray.push(cleanedHexValue.slice(i, i + 2));
  }

  if (colorCount === 2) {
    hexArray = hexArray.flatMap((n) => [n, n]);
  }

  const expectedLength = (size.width * size.height) / 2;
  while (hexArray.length < expectedLength) {
    hexArray.push("00");
  }

  if (hexArray.length > expectedLength) {
    hexArray = hexArray.slice(0, expectedLength);
  }

  const pixels = createInitialPixels(size);

  let hexIndex = 0;

  const convertHexToBlock = (x_start: number, y_start: number) => {
    for (let y = y_start; y < y_start + 8; y++) {
      const bin1 = Number.parseInt(hexArray[hexIndex], 16).toString(2).padStart(8, "0");
      hexIndex++;

      const bin2 = Number.parseInt(hexArray[hexIndex], 16).toString(2).padStart(8, "0");
      hexIndex++;

      for (let x = x_start; x < x_start + 8; x++) {
        const bit1 = bin1[x - x_start];
        const bit2 = bin2[x - x_start];
        pixels[x][y] = bitsToPixel(bit1, bit2);
      }
    }
  };

  forEachTile(size, tileOrder, convertHexToBlock);

  return { success: true, data: pixels };
};

export const hexToPixelsWithDecompression = (
  hex: string,
  size: Size,
  tileOrder: TileOrder,
  colorCount: ColorCount,
  compression: Compression,
): DecompressionResult => {
  if (compression === "none") {
    return hexToPixels(hex, size, tileOrder, colorCount);
  }

  try {
    let decompressedBytes: Uint8Array;
    let detectedSize: Size | undefined;

    const compressedBytes = hexToBytes(hex);
    if (compression === "gen1") {
      // Gen1 stores the sprite size (in tiles) in the first byte's nybbles
      detectedSize = {
        width: ((compressedBytes[0] >> 4) & 0xf) * 8,
        height: (compressedBytes[0] & 0xf) * 8,
      };
      decompressedBytes = decompressGen1(compressedBytes);
    } else {
      decompressedBytes = decompressGen2(compressedBytes);
    }

    const result = hexToPixels(
      bytesToHex(decompressedBytes),
      detectedSize ?? size,
      tileOrder,
      colorCount,
    );
    return { ...result, detectedSize };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Decompression failed";
    return { success: false, error: errorMessage };
  }
};
