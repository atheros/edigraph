# Edigraph

Edigraph is a voxel editor for 3D-printable reliefs.
Stack voxels to build raised details, like lettering on a flat-backed fridge magnet.

![The Edigraph Darkroom, Workshop, and Arcade themes showing the same alpine relief in the editor and print preview](docs/screenshots/edigraph-promo.png)

Full-size screenshots · [Darkroom](docs/screenshots/darkroom.png) · [Workshop](docs/screenshots/workshop.png) · [Arcade](docs/screenshots/arcade.png)

## Builds and releases

Install dependencies with `npm ci` using Node.js 24. Desktop builds also require Rust and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for the host OS.

| Script | Output |
| --- | --- |
| `npm run build:web` | Static web files in `dist-web/` with relative asset paths, suitable for hosting below any directory. |
| `npm run build:itch` | `dist-itch/edigraph-<version>-itch.zip` with `index.html` at the archive root, ready for itch.io or static hosting after extraction. |
| `npm run build:desktop` | Tauri packages for the current host under `src-tauri/target/release/bundle/`. Use `-- --bundles <type>` to select a package format. |

In GitHub Actions, run **Build Edigraph** manually to test all packages before releasing. Manual builds and release runs build the web package and all three desktop targets in parallel. Pull requests run the tests and web build. Run `npm run release:check` to verify the versions and changelog locally, and `npm run release:notes` to print the notes for the current version.

For `v0.1.0`, push an annotated `v0.1.0` tag on the release commit. **Release Edigraph** checks the tag and builds the itch.io ZIP, Windows x64 NSIS installer, universal macOS DMG (Apple Silicon and Intel), and Linux x64 `.deb` and AppImage. When the builds pass, it attaches the files and notes to a draft GitHub release.

For later releases, use Conventional Commit titles such as `fix: preserve palette colors` or `feat: add STL export presets` and keep the title in the squash commit. Release Please updates a single release PR with the proposed version in the npm and Cargo files and generates the [changelog](CHANGELOG.md) entry. Review and merge that PR to build its exact merge commit. After all packages build, the workflow tags it and creates the draft release. If a build fails, rerun the failed jobs in that release run.

To rebuild an existing tag and fill in missing downloads on its GitHub release, run **Release Edigraph** from the default branch and enter the tag in `release_tag`. The workflow builds the tagged commit. GitHub allows assets to be added to a published release only if the release is mutable.

In the GitHub repository's **Settings → Actions → General**, enable **Allow GitHub Actions to create and approve pull requests**. If GitHub asks for approval to run checks on the bot PR, approve those checks before merging.

Smoke-test the draft installers on their target platforms and publish the GitHub release when ready. Upload the matching `edigraph-<version>-itch.zip` as an [HTML game](https://itch.io/docs/creators/html5) and test save and export from the itch.io preview. Set up macOS Developer ID signing and notarization and Windows code signing before a public desktop launch. [Tauri distribution guide](https://v2.tauri.app/distribute/)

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
