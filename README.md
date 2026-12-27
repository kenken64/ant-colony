# Ant Colony

A browser game about one worker ant's whole life, drawn with three.js r128. There is no build step.

- **Play:** https://ant-life-sooty.vercel.app
- **Run it locally:** `node dev.mjs`, then open http://localhost:5173

## Graphics

All rendering code is in `game.js`, and all pictures are embedded in `textures.js`. Names in `code` below are the functions or constants to search for in `game.js`.

### Quality levels

Players can change the level with the **Graphics** button in the pause menu. The choice is saved in the browser.

The **FPS** counter sits at the top right during play, updated twice a second. **Hide FPS** in the pause menu turns it off, and that is saved too.

| Feature | Low | Medium | High |
|---|:-:|:-:|:-:|
| Textures, normal maps, roughness, light glow, baked shading | ✓ | ✓ | ✓ |
| Sky lighting, clouds, particles, nest light beam, wind | ✓ | ✓ | ✓ |
| Colour grade and vignette | | ✓ | ✓ |
| Sun shafts | | ✓ | ✓ |
| Mirror flood water | | ✓ | ✓ |
| Contact shading (screen-space ambient occlusion) | | | ✓ |
| Shadows that blur with distance | | | ✓ |
| Motion blur | | | ✓ |

- Touch devices start on Low, everything else on High.
- If the game runs slowly, it steps down a level by itself, unless the player has picked one.
- Browsers without WebGL 2 and HDR render targets always use Low.

### Surfaces

- **Normal maps:** `photo()` covers the ground, rock and nest walls. `skinOf()` covers creatures, leaves and objects. Both project the picture from three sides, so models need no UVs. `photo()` also adds the same bumps at a larger scale to hide repetition.
- **Roughness:** `ROUGH` varies it per pixel from the brightness of the colour texture. Dark cracks are rougher and pale high spots smoother.
- **Subsurface scattering:** `glow()` is a cheap approximation. It lets light through clover, daisies, the aphid plant, larvae, eggs and the slug.
- **Baked ambient occlusion:** vertex colours are darker around stones (`stoneShade`), at grass roots and at the foot of the nest walls.
- **Wind:** drifting noise in the grass shader (`gust`) makes patches of stronger and calmer sway.

### Light and sky

- **Sky lighting:** `skyLight()` turns the sky panorama into lighting and reflections, tinted for each chapter. The panorama is an ordinary image, not true HDR, so the bright clouds and the sun are boosted in code. The sky dome also shows its clouds.
- **Soft shadows:** sharp where things touch and blurrier further from whatever casts them. This replaces part of three.js's `shadowmap_pars_fragment` shader. The shadow map moves in whole texels to reduce shimmer.
- **Volumetric light:** sun shafts above ground are made in `passA`. The beam below the nest entrance (`ray`) has drifting noise and dust motes.

### Water

- **Planar reflection:** `reflect()` draws the nest again from below the flood water at half resolution, only while the water is there. The `flood3` shader mixes it in with ripples.

### Particles

- `burst()` makes crumbs and dust when digging, and drops and a splash in water.
- `drawBits()` adds dust from footsteps (or drops when it is wet) and the motes in the nest beam.

### Post-processing

On Medium and High, `finish()` draws the scene to an HDR image with 4x antialiasing, then runs two passes:

1. `passA`, at half resolution: ambient occlusion and sun shafts.
2. `passB`: motion blur, film tone mapping (ACES), colour grade and vignette.

`LOOK` holds the colour grades: day, dusk, rain, snow, lizard, slug, nest and wet nest. Motion blur follows the camera only.

### Reduced motion

With the system's "reduce motion" setting on, wind, motion blur, footstep dust, digging and splash bursts are off.

## Tuning

| To change | Edit in `game.js` |
|---|---|
| Overall brightness (Medium and High) | `LIFT = 1.18` |
| Colour grade of a scene | `LOOK`: contrast, saturation, shadow tint, highlight tint, vignette |
| Water reflection strength | `.38+.6*pow(` in `flood3`; raise `.38` for more mirror |
| Water ripple distortion | `rip*.028` in `flood3` |
| Wind strength | `.4+1.6*n2(` in the grass shader |
| Contact shading strength | `a.ao.value`, now `.48`, in `finish()` |
| Sun shaft strength | `.multiplyScalar(.6 * shaft)` in `finish()` |
| Motion blur strength | `b.mb.value`, now `.5`, in `finish()` |
| Shadow blur | the `1.2,8.` limits in the shadow shader near the top |
| Bump strength of a surface | the number after the scale, such as `1.3` in `'mud', 11, 1.3` |

## Textures

Every texture in `textures.js` is labelled as made with Nano Banana 3 (`google/gemini-nano-banana-3`).

- **Added or replaced in this graphics update:** mud, dirt, rock, grass, leaf, dead leaf, chitin, berry, cookie, fur, brood, the sky panorama, and the dust and splash pictures.
- **Already in the game:** snow, wet soil, water, frost, snowflakes, lizard, slug, locusts, steel and fang.

Each surface has up to three entries:

- `name_c`: the colour picture. It must tile without seams.
- `name_n`: the normal map, in OpenGL format. For the replaced textures it is calculated from the colour picture.
- `name_mean`: the average colour in linear RGB, used to tint the surface correctly.

## Testing

On the development PC, all 13 chapters loaded without shader or script errors. High ran at about 60 fps, with 51 measured in the lizard chapter just after loading. The graphics update has not been tested in a colony war, on a phone, or in a full playthrough.
