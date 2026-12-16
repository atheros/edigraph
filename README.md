# Edigraph

Edigraph is a voxel editor for 3D-printable reliefs.
Stack voxels to build raised details, like lettering on a flat-backed fridge magnet.

**[Try Edigraph online](https://atheros.itch.io/edigraph)**

![The Edigraph Darkroom, Workshop, and Arcade themes showing the same alpine relief in the editor and print preview](docs/screenshots/edigraph-promo.png)

Full-size screenshots · [Darkroom](docs/screenshots/darkroom.png) · [Workshop](docs/screenshots/workshop.png) · [Arcade](docs/screenshots/arcade.png)

## Builds and releases

Install dependencies with `npm ci` using Node.js 24. Desktop builds also require Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the host OS.

| Script | Output |
| --- | --- |
| `npm run build:web` | Static web files in `dist-web/` with relative asset paths, suitable for hosting below any directory. |
| `npm run build:itch` | `dist-itch/edigraph-<version>-itch.zip` with `index.html` at the archive root, ready for itch.io or static hosting after extraction. |
| `npm run build:desktop` | Tauri packages for the current host under `src-tauri/target/release/bundle/`. Use `-- --bundles <type>` to select a package format. |

## Command line

Install the project dependencies with `npm ci` using Node.js 24 or later. Run `npm link` from the checkout to add
`edigraph-cli` to your path. Both commands work on saved projects with the desktop app closed.

```sh
edigraph-cli list-features relief.edigraph
edigraph-cli export relief.edigraph relief.stl
edigraph-cli export relief.edigraph relief.3mf --profile multi-part --no-loops
```

Without linking, run `npm run --silent edigraph-cli -- <command> ...` from the checkout.
`list-features` prints JSON with the available base, voxel relief, magnet holes, and keychain loops.
`export` uses the output extension to choose the format and requires a new output file. By default it includes all
available features. Run `edigraph-cli export --help` for format settings and feature selection by ID.

## MCP

Both transports expose the same tools. Use absolute paths to work with project and export files.

- `new_project`, `load_project`, `get_project`, `update_project`, `save_project`
- `draw_stroke`, `pick_color`, `select_voxels`, `edit_selection`, `edit_palette`, `undo`, `redo`
- `set_print_feature`, `center_print_feature`, `remove_print_feature`
- `get_print_preview`, `list_export_features`, `export_model`, `export_image`

### MCP in the desktop app

Open **Settings → MCP Server** and turn on **Enable local HTTP server**. Connect using **Streamable HTTP** at
`http://127.0.0.1:31358/mcp`. Use **Copy header** for the client’s `Authorization` header, or turn off
**Require authorization** in the same panel. Tool calls use the project open in the editor.

### MCP through stdio

Install the project dependencies and use Node.js 24 or later. Set the MCP client’s command to `node` and pass the
absolute path to `src/mcp.ts` as its argument, or run `npm run --silent mcp` from the repository.
The server process keeps its own open project until it exits.

## License

[MIT License](LICENSE)
