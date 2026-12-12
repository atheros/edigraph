# Edigraph

Edigraph is a voxel editor for 3D-printable reliefs.
Stack voxels to build raised details, like lettering on a flat-backed fridge magnet.

![The Edigraph Darkroom, Workshop, and Arcade themes showing the same alpine relief in the editor and print preview](docs/screenshots/edigraph-promo.png)

Full-size screenshots · [Darkroom](docs/screenshots/darkroom.png) · [Workshop](docs/screenshots/workshop.png) · [Arcade](docs/screenshots/arcade.png)

With Node.js 24 or later, run `npm ci` once and then use `npm run screenshots` to refresh all three screenshots and the banner in `docs/screenshots/`. The script starts Vite and uses Chromium installed by Playwright, Chrome, or Edge. If you need a browser, run `npx playwright install chromium` once.

## Export image maps

Choose **Color map** or **Height map** from the Export menu. Both maps use the same top-down bounds and one pixel per voxel column. Color maps store the top voxel’s color and use transparency for empty pixels. Height maps store the number of voxels in each column, with zero for empty pixels.

Color maps support indexed and RGBA PNG. Height maps support 8-bit and 16-bit grayscale PNG, plus 16-bit PGM. Edigraph shows the model’s actual color count or height when the selected format cannot store it exactly.

## Export through MCP

Connect the MCP client to the stdio server with command `node` and the absolute path to `src/mcp.ts` as its argument. Use Node.js 24 or later and install the project dependencies first. Run `npm run --silent mcp` to launch it from the repository.

- `list_export_features` takes `projectPath` and returns whether the base and voxels are available, plus the IDs and dimensions of exportable magnet holes and keychain loops.
- `export_model` takes `projectPath`, `outputPath`, and `format` (`3mf` or `stl`). Set `profile` to `basic`, `multi-part`, or `multi-extruder` for 3MF. Set `units` to `mm` or `in` for STL. The defaults are `multi-extruder` and `mm`, respectively. Supply a new output path with the matching extension.
- The optional `features` object accepts `base`, `voxels`, `magnetIds`, and `loopIds`. Omitted fields include everything available. An empty ID array excludes that group. Set `base` to `false` for a voxel-only export. Magnet holes and keychain loops require the base.
- `export_image` takes `projectPath`, a new `outputPath`, and `format`. Use `indexed-png` or `rgba-png` for color maps and `gray8-png`, `gray16-png`, or `gray16-pgm` for height maps.

## License

[MIT License](LICENSE)
