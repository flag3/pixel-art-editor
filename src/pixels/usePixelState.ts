import type { Color } from "../color/types";
import type { Size } from "./types";
import { createInitialPixels } from "../hex/pixelHex";
import { useState, useCallback } from "react";

export interface PixelState {
  pixels: Array<Array<Color>>;
  applyChange: (newPixels: Array<Array<Color>>) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

const isSamePixels = (a: Array<Array<Color>>, b: Array<Array<Color>>): boolean =>
  a.length === b.length &&
  a[0]?.length === b[0]?.length &&
  a.every((column, x) => column.every((color, y) => color === b[x][y]));

export const usePixelState = (initialSize: Size): PixelState => {
  const [pixels, setPixels] = useState(() => createInitialPixels(initialSize));
  const [undoStack, setUndoStack] = useState<Array<Array<Array<Color>>>>([]);
  const [redoStack, setRedoStack] = useState<Array<Array<Array<Color>>>>([]);

  const applyChange = useCallback(
    (newPixels: Array<Array<Color>>) => {
      if (isSamePixels(pixels, newPixels)) {
        return;
      }

      setRedoStack([]);
      setUndoStack((prevStack) => [...prevStack, pixels]);
      setPixels(newPixels);
    },
    [pixels],
  );

  const undo = useCallback(() => {
    const lastState = undoStack.at(-1);
    if (!lastState) {
      return;
    }

    setRedoStack((prevStack) => [...prevStack, pixels]);
    setPixels(lastState);
    setUndoStack((prevStack) => prevStack.slice(0, prevStack.length - 1));
  }, [undoStack, pixels]);

  const redo = useCallback(() => {
    const nextState = redoStack.at(-1);
    if (!nextState) {
      return;
    }

    setUndoStack((prevStack) => [...prevStack, pixels]);
    setPixels(nextState);
    setRedoStack((prevStack) => prevStack.slice(0, prevStack.length - 1));
  }, [redoStack, pixels]);

  return {
    pixels,
    applyChange,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
  };
};
