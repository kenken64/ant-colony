# Ant Colony

A browser game about one worker ant's whole life, drawn with three.js r128. There is no build step.

- **Play:** https://ant-life-sooty.vercel.app
- **Run it locally:** `node dev.mjs`, then open http://localhost:5173

## Graphics

All rendering code is in `game.js`, and the pictures are WebP files in `tex/`, listed in `textures.js`. Names in `code` below are the functions or constants to search for in `game.js`.

### Quality levels

Players can change the level under **Settings**. The choice is saved in the browser. **Automatic** goes back to the default.

The **FPS** counter sits at the top right during play, updated twice a second. A switch in Settings turns it off, and that is saved too.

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

### Day and night

`DAY` in `game.js` holds the sky, sun and light colours for each hour, and `hour()` picks the hour. Forager starts at dawn, Defender runs from dusk into moonlight, and the final colony chapter goes through a full day every 9 minutes (`YEARLONG`, in seconds). A colony war follows its own clock, so all players see the same hour. Stars and the moon are drawn in the sky shader.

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

## Loading

- **First room first:** Hatch is ready once the sky, nest walls, ants and brood have arrived (`ANT_FIRST` in `textures.js`, about 600 KB). The rest (about 4 MB) follows in the background, with a progress bar along the top.
- **Order:** the garden comes next. A chapter moves the pictures it needs to the front (`NEEDS` in `game.js`). Until a picture arrives, its surface has a flat average colour.
- **Shaders:** `warmUp()` builds them side by side. three.js r128 would build them one by one and freeze the page. The title and nest come before Hatch; every other creature, weather effect and the colony war follow in the background, so a chapter does not stutter when it starts.
- **Colony war:** `getReady()` builds the wide garden and sends pictures, shaders and shapes to the graphics card in small pieces after each frame, starting on the title screen. The garden comes out the same on every machine, however far this got.
- **Caching:** each picture's file name carries a hash of its contents, so `vercel.json` lets browsers keep it for a year.
- The game needs a web server: it no longer runs from `index.html` opened straight from disk.

## Settings

The Settings screen is on the title and in both pause menus: game volume, music volume, look sensitivity, inverted look, graphics level and the FPS counter. Sensitivity and invert cover mouse, touch and gamepad. Game volume does not change party voices.

## Sound

`sounds.js` lists the MP3 files in `snd/`. Effects are made with Seed Audio 1.5 and music with Lyria 4, both through OpenRouter.

- `mix()` in `game.js` sets the background for the scene: nest, birds, rain, wind, dripping water, music, and footsteps for soil, mud or snow. `play()` plays single effects.
- Music plays for the spider, lizard, slug and colony war. The calm piece plays now and then, with quiet gaps.
- Files are fetched when first wanted (about 3 MB in all). Until one arrives, or if it fails, the simple beeps in `sfx` play instead.
- To change a sound, put all the raw recordings in a folder and run `python tools/pack-sounds.py FOLDER`. It makes the loops seamless and evens out the loudness.

## Field journal

Open it from the title, the pause menus or with **J**. Each stage of life has a page, and `FINDS` in `game.js` holds the discoveries: stage, what earns it, title and fact. `DEED` links an action's label to a discovery, so keep the two in step when renaming an action. **Show every page** opens everything, for use in class. The facts have not been checked by an expert.

Each discovery has a picture (`tex/j-*.webp`, about 840 KB in all, loaded only when its page opens), listed in `ANT_PICS` in `textures.js`. `ALT` holds the descriptions for screen readers. To replace one, put `j-NAME.png` in a folder and run `python tools/pack-journal.py FOLDER`. The pictures are computer-made illustrations, not scientific drawings.

**Quiz** opens in the journal after three discoveries and asks up to five questions about what the player has found. Questions are in `QUIZ`; when a fact in `FINDS` changes, check its question too.

## Languages

English and Simplified Chinese. The switch is on the title screen and in Settings, and is saved in the browser. A browser set to Chinese starts in Chinese, and `?lang=zh` or `?lang=en` in the address chooses for that visit.

The game itself writes English. `lang.js` watches the page and swaps in Chinese, so **after changing any English text, change its key in `lang.js` too**, or that text stays English. `STORY` holds the chapters, discoveries and quiz in the same order as `game.js`, `WORDS` the short texts and `FORMS` the texts with numbers or names. To compare what an element shows, use `textOf()` in `game.js`, not `textContent`.

## Stars, difficulty and improvements

- **Stars:** each of the 12 chapters has three goals: finish in time (`PAR`), stay unhurt or keep energy up (`SAFE`, `REST`), and make every discovery. The **Chapters** screen shows them and starts any chapter. Stars are saved in the browser as `ant-stars`.
- **Difficulty:** Easy, Normal or Hard, on the Chapters and Settings screens and the card that opens a chapter. `TUNE` sets enemy strength and time limits.
- **Improvements:** the first time a chapter is finished, the player picks one of three (`UPS`, two levels each). They are saved with the colony and count in a colony war, where each player's improvements are sent to the others.

## Ending

When the colony reaches 60 ants, `seasons()` shows it through spring, summer, autumn, winter and spring again, followed by a summary of what the player did. It can be skipped, and watched again from the Chapters screen. With "reduce motion" on, the camera stays still.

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
- `wing_c` is a mask, not a colour picture: black is outside the wing, dark grey is the clear skin and white is a vein. It is worked out from a Nano Banana 3 picture of an ant wing, and `wingMat` in `game.js` colours it.
- `name_mean`: the average colour in linear RGB, used to tint the surface correctly.

To replace a picture, put `name_c` and `name_n` in a folder and run `python tools/pack-textures.py FOLDER`. It writes the WebP files and updates `textures.js`, including the average colour.

## Testing

On the development PC, a script played all 12 chapters to the end on Easy, Normal and Hard without errors, and a colony war was started on Low, Medium and High. Not tested: a real phone, a gamepad with the newer screens, or a colony war between real players.
