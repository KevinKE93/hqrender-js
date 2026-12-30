import { createGallery } from '../lighting.js';

// Local HDR panoramas. Generate the second rig only if the user selects it.
export function dusk() {
  const map = createGallery();
  const { data, width, height } = map;
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sky = Math.exp(-(((y + .5) / height - .54) ** 2) * 180);
    const side = Math.max(0, Math.sin((x + .5) / width * Math.PI * 2));
    data[i] = data[i] * (.1 + side * 2) + sky * 1.8;
    data[i+1] = data[i+1] * (.18 + side * .32) + sky * .28;
    data[i+2] = data[i+2] * (1.4 - side * 1.26) + sky * .11;
    i += 3;
  }
  return map;
}
