# Edigraph

Edigraph is a voxel editor for 3D-printable reliefs.
Stack voxels to build raised details, like lettering on a flat-backed fridge magnet.

## Export through MCP

Connect the MCP client to the stdio server with command `node` and the absolute path to `src/mcp.ts` as its argument. Use Node.js 24 or later and install the project dependencies first. Run `npm run --silent mcp` to launch it from the repository.

- `list_export_features` takes `projectPath` and returns whether the base and voxels are available, plus the IDs and dimensions of exportable magnet holes and keychain loops.
- `export_model` takes `projectPath`, `outputPath`, and `format` (`3mf` or `stl`). Set `profile` to `basic`, `multi-part`, or `multi-extruder` for 3MF. Set `units` to `mm` or `in` for STL. The defaults are `basic` and `mm`, respectively. Supply a new output path with the matching extension.
- The optional `features` object accepts `base`, `voxels`, `magnetIds`, and `loopIds`. Omitted fields include everything available. An empty ID array excludes that group. Set `base` to `false` for a voxel-only export. Magnet holes and keychain loops require the base.

## License

[MIT License](LICENSE)
