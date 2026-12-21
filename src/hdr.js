// RGBE mantissas share one exponent. Exponent zero represents black.
const scales = Float32Array.from({length:256},(_,e) => e ? 2**(e-136) : 0);
function check(ok, reason) {
  if (!ok) throw Error('HDR: ' + reason);
}

export function decodeHDR(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  check(bytes instanceof Uint8Array, 'expected an ArrayBuffer or Uint8Array');
  check(bytes.length <= 64*1024*1024, 'input exceeds 64 MiB');
  let cursor = 0;
  const ascii = new TextDecoder();
  function line() {
    const start = cursor;
    while (cursor<bytes.length && cursor<65536 && bytes[cursor]!==10) cursor++;
    check(cursor<65536 && cursor<bytes.length, 'truncated or oversized header');
    return ascii.decode(bytes.subarray(start,cursor++)).trim();
  }
  check(/^#\?(RADIANCE|RGBE)$/.test(line()), 'expected Radiance RGBE signature');
  let format;
  for (let s=line(); s; s=line()) {
    if (/^FORMAT\s*=/.test(s)) {
      check(!format && /^FORMAT\s*=\s*32-bit_rle_rgbe$/.test(s), 'unsupported or repeated format');
      format = true;
    }
  }
  check(format, 'missing FORMAT');
  const size = /^([+-])([XY])\s+(\d+)\s+([+-])([XY])\s+(\d+)$/.exec(line());
  check(size && size[2]!==size[5], 'invalid resolution line');
  const rows = +size[3], cols = +size[6];
  const vertical = size[2]==='X';
  const [width,height] = vertical ? [rows,cols] : [cols,rows];
  check(width===2*height && height>0 && width<=4096, 'expected a 2:1 panorama up to 4096 by 2048');
  const leftToRight = (vertical ? size[1] : size[4])==='+';
  const topToBottom = (vertical ? size[4] : size[1])==='-';
  // An RLE packet covers at most 128 samples of one channel. Reject tiny
  // files claiming large panoramas before reserving their float buffers.
  if (cols>=8) check(bytes.length-cursor>=rows*(4+8*Math.ceil(cols/128)), 'truncated scanlines');
  const raw = new Uint8Array(4*cols);
  const data = new Float32Array(width*height*3);

  function channel(start) {
    const end = start+cols;
    while (start<end) {
      const code = bytes[cursor++];
      const repeat = code>128;
      const count = repeat ? code-128 : code;
      check(count>0 && start+count<=end && cursor+(repeat?1:count)<=bytes.length,
        'invalid or truncated RLE packet');
      if (repeat) raw.fill(bytes[cursor++],start,start+count);
      else {
        raw.set(bytes.subarray(cursor,cursor+count),start);
        cursor+=count;
      }
      start+=count;
    }
  }

  for (let row=0; row<rows; row++) {
    const planar = cols>=8 && bytes[cursor]===2 && bytes[cursor+1]===2 && bytes[cursor+2]<128;
    if (planar) {
      check(bytes[cursor+2]*256+bytes[cursor+3]===cols, 'RLE scanline width mismatch');
      cursor+=4;
      for (let i=0; i<4; i++) channel(i*cols);
    } else {
      check(cursor+4*cols<=bytes.length, 'truncated flat scanline');
      raw.set(bytes.subarray(cursor,cursor+4*cols));
      cursor+=4*cols;
    }
    // Normalize both scanline orders and all four orientations to top-left RGB.
    const step = planar ? cols : 1;
    const stride = vertical ? (topToBottom ? width : -width) : (leftToRight ? 1 : -1);
    const x = vertical ? row : 0, y = vertical ? 0 : row;
    let dst = 3*((topToBottom ? y : height-1-y)*width + (leftToRight ? x : width-1-x));
    for (let i=0; i<cols; i++,dst+=3*stride) {
      const p = planar ? i : 4*i, scale = scales[raw[p+3*step]];
      data[dst] = raw[p]*scale;
      data[dst+1] = raw[p+step]*scale;
      data[dst+2] = raw[p+2*step]*scale;
    }
  }
  check(cursor===bytes.length,'unexpected trailing data');
  return {width,height,data};
}
