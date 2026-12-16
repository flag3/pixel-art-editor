import { useState, useCallback } from "react";
import type { Color, ColorCount } from "../color/types";
import type { TileOrder } from "./types";
import type { Compression } from "../compression/types";
import type { Size } from "../pixels/types";
import { pixelsToHex, hexToPixelsWithDecompression } from "./pixelHex";

interface UseHexConversionProps {
  pixels: Array<Array<Color>>;
  gridSize: Size;
  colorCount: ColorCount;
  onDecodeSuccess: (pixels: Array<Array<Color>>, detectedSize?: Size) => void;
}

export interface HexConversionState {
  tileOrder: TileOrder;
  compression: Compression;
  hexValue: string;
  error: string | null;
  setHexValue: (value: string) => void;
  setError: (error: string | null) => void;
  setTileOrder: (tileOrder: TileOrder) => void;
  setCompression: (compression: Compression) => void;
  handleEncode: () => void;
  handleDecode: () => void;
}

export const useHexConversion = ({
  pixels,
  gridSize,
  colorCount,
  onDecodeSuccess,
}: UseHexConversionProps): HexConversionState => {
  const [tileOrder, setTileOrder] = useState<TileOrder>("rows");
  const [compression, setCompression] = useState<Compression>("none");
  const [hexValue, setHexValue] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleEncode = useCallback(() => {
    setHexValue(pixelsToHex(pixels, tileOrder, colorCount, compression));
  }, [pixels, tileOrder, colorCount, compression]);

  const handleDecode = useCallback(() => {
    const result = hexToPixelsWithDecompression(
      hexValue,
      gridSize,
      tileOrder,
      colorCount,
      compression,
    );
    if (result.success && result.data) {
      onDecodeSuccess(result.data, result.detectedSize);
      setError(null);
    } else {
      setError(result.error ?? "Decode failed");
    }
  }, [hexValue, gridSize, tileOrder, colorCount, compression, onDecodeSuccess]);

  return {
    tileOrder,
    compression,
    hexValue,
    error,
    setHexValue,
    setError,
    setTileOrder,
    setCompression,
    handleEncode,
    handleDecode,
  };
};
