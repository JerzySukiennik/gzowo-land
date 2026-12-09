# Gzowo Land

A cozy, realistic decorating sandbox in the browser. Start in an empty void, drop in rooms, apartments or houses that snap together, then furnish and decorate them with per-part colours, stacking and procedural furniture.

Live: https://land.gzowo.fun

## Run locally

```bash
python3 Niepotrzebne/devserver.py
```

Then open http://localhost:8742. No build step: three.js, N8AO and postprocessing load as ES modules from a CDN.

## Versions

The root is the live build. Every deploy freezes a copy in `vX.Y/`, reachable at `https://land.gzowo.fun/vX.Y/`.

## Credits

- 3D models and PBR textures: [Poly Haven](https://polyhaven.com), CC0.
- Fonts: Fraunces and Figtree via Google Fonts, SIL Open Font License.
