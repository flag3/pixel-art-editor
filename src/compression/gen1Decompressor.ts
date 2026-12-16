export class Gen1Decompressor {
  private curBit = 7;
  private curByte = 0;

  private static readonly DECODE_TABLE: Array<number> = [
    0x00_01, 0x00_03, 0x00_07, 0x00_0f, 0x00_1f, 0x00_3f, 0x00_7f, 0x00_ff, 0x01_ff, 0x03_ff,
    0x07_ff, 0x0f_ff, 0x1f_ff, 0x3f_ff, 0x7f_ff, 0xff_ff,
  ];

  private static readonly UNCOMPRESS_CODES: Array<Array<number>> = [
    [0x0, 0x1, 0x3, 0x2, 0x7, 0x6, 0x4, 0x5, 0xf, 0xe, 0xc, 0xd, 0x8, 0x9, 0xb, 0xa],
    [0xf, 0xe, 0xc, 0xd, 0x8, 0x9, 0xb, 0xa, 0x0, 0x1, 0x3, 0x2, 0x7, 0x6, 0x4, 0x5],
  ];

  private readBit(data: Uint8Array): number {
    if (this.curBit === -1) {
      this.curByte++;
      this.curBit = 7;
    }
    return (data[this.curByte] >> this.curBit--) & 1;
  }

  private readInt(data: Uint8Array, count: number): number {
    let n = 0;
    while (count--) {
      n = (n << 1) | this.readBit(data);
    }
    return n;
  }

  private fillPlane(data: Uint8Array, width: number, height: number): Uint8Array {
    let packetType = this.readBit(data);
    const size = width * height * 0x20;
    const plane = new Uint8Array(size);
    let len = 0;

    while (len < size) {
      if (packetType) {
        while (len < size) {
          const bitGroup = this.readInt(data, 2);
          if (!bitGroup) {
            break;
          }
          plane[len++] = bitGroup;
        }
      } else {
        let w = 0;
        while (this.readBit(data)) {
          w++;
        }
        if (w >= Gen1Decompressor.DECODE_TABLE.length) {
          throw new Error("Invalid compressed data: run length too large");
        }
        const n = Gen1Decompressor.DECODE_TABLE[w] + this.readInt(data, w + 1);
        let count = Math.min(n, size - len);
        while (count-- > 0) {
          plane[len++] = 0;
        }
      }
      packetType ^= 1;
    }

    if (len > size) {
      throw new Error("Invalid compressed data: data overflow");
    }

    const ram = new Uint8Array(size);
    len = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width * 8; x++) {
        for (let i = 0; i < 4; i++) {
          ram[len++] = plane[(y * 4 + i) * width * 8 + x];
        }
      }
    }

    for (let i = 0; i < size - 3; i += 4) {
      ram[i / 4] = (ram[i] << 6) | (ram[i + 1] << 4) | (ram[i + 2] << 2) | ram[i + 3];
    }

    return ram.slice(0, width * height * 8);
  }

  private uncompressPlane(plane: Uint8Array, width: number, height: number): void {
    for (let x = 0; x < width * 8; x++) {
      let bit = 0;
      for (let y = 0; y < height; y++) {
        const i = y * width * 8 + x;
        const nybbleHi = (plane[i] >> 4) & 0xf;
        const codeHi = Gen1Decompressor.UNCOMPRESS_CODES[bit][nybbleHi];
        bit = codeHi & 1;
        const nybbleLo = plane[i] & 0xf;
        const codeLo = Gen1Decompressor.UNCOMPRESS_CODES[bit][nybbleLo];
        bit = codeLo & 1;
        plane[i] = (codeHi << 4) | codeLo;
      }
    }
  }

  private transposeData(data: Uint8Array, width: number, height: number): Uint8Array {
    const size = width * height;
    const transposed = new Uint8Array(data.length);

    for (let i = 0; i < size; i++) {
      const srcTile = i;
      const dstTile = (i * height + Math.floor(i / width)) % size;

      const srcOffset = srcTile * 16;
      const dstOffset = dstTile * 16;

      for (let j = 0; j < 16; j++) {
        transposed[dstOffset + j] = data[srcOffset + j];
      }
    }

    return transposed;
  }

  decompress(data: Uint8Array): Uint8Array {
    this.curBit = 7;
    this.curByte = 0;

    const width = this.readInt(data, 4);
    const height = this.readInt(data, 4);

    if (width === 0 || height === 0) {
      throw new Error("Invalid image size");
    }

    const size = width * height * 8;
    const rams: Array<Uint8Array> = [new Uint8Array(size), new Uint8Array(size)];

    const order = this.readBit(data);

    rams[order] = this.fillPlane(data, width, height);

    let mode = this.readBit(data);
    if (mode) {
      mode += this.readBit(data);
    }

    rams[order ^ 1] = this.fillPlane(data, width, height);

    this.uncompressPlane(rams[order], width, height);
    if (mode !== 1) {
      this.uncompressPlane(rams[order ^ 1], width, height);
    }

    if (mode !== 0) {
      for (let i = 0; i < size; i++) {
        rams[order ^ 1][i] ^= rams[order][i];
      }
    }

    const output = new Uint8Array(size * 2);
    for (let i = 0; i < size; i++) {
      output[i * 2] = rams[0][i];
      output[i * 2 + 1] = rams[1][i];
    }

    return this.transposeData(output, width, height);
  }
}

export function decompressGen1(data: Uint8Array): Uint8Array {
  const decompressor = new Gen1Decompressor();
  return decompressor.decompress(data);
}
