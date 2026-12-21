# Working with materials

Use `setMaterial(name, patch)` to change every part sharing one material. Call `render()` after applying changes. Each map is optional. Pass a [TexImageSource](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/texImage2D) such as an image bitmap, canvas or ImageData. Keep the sources alive while the renderer may need to restore its WebGL context.

## Apply a packed texture

This function accepts decoded bitmaps. The geometry needs one UV pair per vertex in `part.texcoords`. Texture coordinates use the first source row at V = 0.

```js
function applyFinish(studio, name, { base, normal, orm, glow }) {
  studio.setMaterial(name, {
    color: [1, 1, 1],
    albedo: base,
    normalMap: normal,
    normalScale: 0.8,
    metalness: 1,
    roughness: 1,
    metallicRoughnessMap: orm,
    occlusionMap: orm,
    occlusionStrength: 0.65,
    emissiveMap: glow,
    emissive: glow ? [1, 1, 1] : [0, 0, 0]
  });
  studio.render();
}
```

For linear data from a browser `File` or `Blob`, preserve the encoded channel values when decoding.

```js
const orm = await createImageBitmap(file, {
  colorSpaceConversion: 'none',
  premultiplyAlpha: 'none'
});
studio.setMaterial('housing', {
  occlusionMap: orm, metallicRoughnessMap: orm,
  metalness: 1, roughness: 1
});
studio.render();
```

Bind a shared image to both data slots to use one GPU upload. Separate materials own separate GPU textures. Passing a texture slot again refreshes its pixels, which is useful after drawing into a canvas. A scalar-only patch reuses the existing uploads.

## Choose the right inputs

| Field | Value | Default |
| --- | --- | --- |
| `color` | Linear RGB multiplier, each channel in [0, 1] | Required |
| `albedo` | sRGB base color texture | White |
| `metalness`, `roughness` | Linear multipliers in [0, 1] | 0 and 0.35 |
| `metallicRoughnessMap` | Linear G scales roughness and B scales metalness | White |
| `normalMap` | Linear tangent-space RGB, positive Y along increasing V | Geometry normal |
| `normalScale` | Finite XY multiplier before normalizing. Zero disables normal mapping | 1 |
| `occlusionMap` | Linear red channel. Black blocks ambient and reflected studio light | White |
| `occlusionStrength` | Blend from no occlusion (0) to full map strength (1) | 1 |
| `emissive` | Nonnegative linear RGB emitted by the surface | [0, 0, 0] |
| `emissiveMap` | sRGB texture multiplied by `emissive` | White |

Color textures are decoded to linear RGB by the GPU. All texture alpha channels are ignored. Maps use repeat wrapping and trilinear mipmap filtering. Direct SDK scenes skip maps on parts without `texcoords`. For GLB validation, see the [static importer](GLB.md).

- With textures alone, the SDK's default metalness and emission multipliers are zero. Set them explicitly to reveal those maps. The GLB importer uses [glTF material defaults](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#materials) instead.
- Normal mapping derives tangent and bitangent directions from fragment derivatives. Mirrored UV islands are supported. Singular UVs fall back to the geometry normal. Results may differ from an authored tangent basis along seams.
- The occlusion texture modulates indirect light independently of the screen-space `quality.occlusion` switch. Emissive color contributes to the surface before tone mapping and does not illuminate other parts.
- Use the default `plain` finish to inspect mapped surfaces. Stylized finishes can override terms in the lighting model, including the metallic response. Glass uses an approximate reflected layer.

## Replace or clear maps

A `null` slot removes a texture. Other slots retain their values.

```js
studio.setMaterial('housing', {
  metallicRoughnessMap: null,
  occlusionMap: null,
  roughness: 0.35
});
studio.render();
// After releasing the final reference in all active scenes:
orm.close();
```

The SDK releases its GPU resources on replacement or disposal. Application-provided images remain owned by the application. For images owned by `decodeGLB`, call the decoded model's `dispose()` once all renderers have detached the model. A scene snapshot from `getScene()` shares image references and typed geometry arrays. Before using `encodeScene`, externalize any non-null images and rebind them after decoding.
