# Samurai Explorer in AR: a scan-to-view WebAR model

Point your phone at the printed **Samurai** picture ([`target.png`](target.png)), a Kamakura-period warrior on horseback.
When it is recognised, a short how-to panel appears, and on **OK** the whole warrior and his horse float in front of you
in 3D over your live camera view. It is **not anchored** to the picture: turn it with one finger and pinch to zoom.
**Tap any part** (helmet, horns, armour, bow, quiver, sword sheath, saddle, tassels, the horse...) and it lights up
while a panel at the top explains it. It sits in the **Scan to Explore** hub as the fifth picture.

**Play locally:** `powershell -ExecutionPolicy Bypass -File tools/serve.ps1 -Port 8144` then `http://localhost:8144/`
· **Without the picture:** `?demo=1` · **Without any camera:** `?preview=1`

| File | What it is |
|---|---|
| `index.html`, `js/app.js`, `js/scan.js` | The flow (camera, scan, how-to, viewer) and the MindAR image scanner |
| `js/samurai.js` | The model, built procedurally in metres straight from picture pixels (`W(px, py, z)`): 33 touchable parts |
| `js/kit.js` | Procedural textures and small helpers shared with the other projects |
| `js/paint.js` | Projects the painting onto the mesh and fills the gaps with an inflated shell of its outline (every piece stays a touchable part) |
| `js/stage.js` | Lights, shadow, camera, turn / pinch / wheel controls, tap picking and the glow on the touched part |
| `js/data.js` | The sliding notes and the text for every part |
| `assets/samurai-explorer.jpg` | The illustration: the model is built from it and it is the tracking picture |
| `target.png` / `targets.mind` | The cropped picture to scan and its compiled MindAR target |
| `tools/make-target.html`, `tools/serve.ps1` | Rebuild the target (`?build=1`); local server |

**How it hangs off the hub** (`../Scan_To_Explore`): the hub only recognises the picture and redirects to
`https://naomirajwanshi02.github.io/Samurai_Explorer/?demo=1&from=hub`. This project's crosses go back to
`Scan_To_Explore/?scan=1`. To change the picture, rebuild this `targets.mind` **and** the hub's.

Look: [Anatomy](https://github.com/wheresryan22/anatomy) sepia theme in `vendor/anatomy/`.
Version pins: `mind-ar@1.2.5` with `three@0.160.0`. Phones need HTTPS (e.g. GitHub Pages) for the camera.
