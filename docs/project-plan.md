# Edigraph project plan

Edigraph is a desktop editor for printable pixel-art reliefs. The [revised tree](inspiration/christmas-tree-revised.png) is the first example project. It exercises a thin backing, multiple colors, and raised ornaments.

[Updated desktop mockup](edigraph-editor-design-v4.png)

## Drawing tools

In two-column layouts, order the tools as **Cursor / Move**, **Box Select / Lasso**, **Paint / Deposit**, **Erase / Crush**, **Fill / Pick**, and **Magnet / Keychain**. Each drawing tool acts on the voxel under the cursor. Show a hover highlight for the edit the tool will make.

| Tool | Icon | Behavior |
| --- | --- | --- |
| Paint | Brush | Recolor the voxel under the cursor. Clicking empty space leaves it empty. |
| Deposit | Cube | Add a voxel in the active color immediately above the voxel under the cursor. If that spot is occupied, show a blocked placement preview. Over empty space, place at the ground or active layer plane and fill any gap below with the active color. |
| Erase | Hammer | Remove the voxel under the cursor. Voxels above it settle one level, preserving their order. Highlight the targeted voxel on hover. |
| Crush | Pickaxe | Clear all voxels at the targeted XY cell. Highlight the whole column on hover. |
| Fill | Bucket | Start at the clicked voxel’s height. Recolor four-way connected voxels of the same color at that Z level, including connected voxels under taller columns. Stop at empty cells and mismatched colors. |
| Pick Color | Eyedropper | Sample the voxel under the cursor into the color slot for the mouse button used. |

Start a new document with Deposit selected so the user can draw immediately. Show the targeted cell and height before applying a stroke. Apply height changes once per XY cell per stroke, and make each stroke one undo step.

## Selection tools

Cursor (**V**, `pointer`) selects magnet pockets and keychain loops. Drag an attachment to move it or click an empty part of the workspace to clear the selection.

Box Select (**S**, `marquee`) and Lasso (**L**, `lasso`) trace a footprint on the XY plane. By default they select one layer at the drag's starting height. Limited depth counts downward, including the starting layer. All Layers includes every occupied layer in the footprint. In Arcade, the Selection panel sits between Tools and Palette. In Workshop and Darkroom the options appear in a bar above the canvas.

The workspace bar offers Copy, Cut, Paste, Move (**M**, `arrows-move`), Raise, and Lower. Paste opens a movable preview. Drag in XY, use Raise or Lower to adjust Z, then click Place or press Enter. Moving an existing selection commits on release. Cut compacts the remaining voxels. Moving or pasting inserts voxels at the destination layer and shifts any layers above them upward. When there is space under the destination, the lowest placed color fills the gap. Each committed edit is one undo step.

## Print feature tools

Magnet (**N**, `magnet`) places blind pockets from the underside of the base. The default round pocket has an 8.2 mm diameter and a 1.8 mm depth. This gives an 8 mm magnet 0.2 mm of diametral clearance. Rectangular pockets use independent width and length. Every pocket must fit inside the backing and leave material above it.

Keychain (**K**, `key`) places an inverted-U loop on the clicked base edge. The default round opening is 2.5 mm and the frame is 1.5 mm wide. A slot has straight sides, rounded ends, and separate width and length controls. Rotate the loop clockwise from 0 to 360° around its attachment point. The loop is as thick as the base and shares its color. The frame must overlap the backing and the opening must stay clear.

Both attachment types remain visible in the workspace. The Magnet and Keychain tools each place one attachment using the defaults stored in the Print profile, then return to Cursor and select the new attachment. A selected attachment's properties replace the profile in the sidebar. Use the centering buttons to align it horizontally or vertically with the model's bounds. Magnets can also be centered on both axes at once. Projects save attachment positions and dimensions in millimeters. The print preview and all exports share the same validated feature geometry.

## Color and palette

Left mouse drag uses Color 1 and right mouse drag uses Color 2 on color-writing tools. The swap button or **X** exchanges the assignments. An active stroke keeps its starting color until release. [Aseprite drawing controls](https://aseprite.org/docs/drawing)

- **Indexed color:** Assign a swatch to slot 1 with left click and to slot 2 with right click. Outline assigned swatches and draw **1** and **2** directly on their colors. Show both numbers if both slots use the same swatch. Put the swap button in the palette header and use a swatch-sized **+** tile at the end to add an RGB color with an optional name and description. Keep stable palette IDs so that reordering swatches preserves the artwork.
- **24-bit RGB:** Show two compact color chips labeled **1** and **2**. Clicking a chip opens its picker. Provide the swap button beside them.
- **Number contrast:** Compare black and white against the actual swatch color using the WCAG relative-luminance contrast ratio. Render the number in whichever has the higher contrast. Expose the slot and mapped mouse button in the tooltip and accessible name. [W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)

## Workspace and print preview

The workspace has two independent controls. **Surface / Layer** sets the editing target, while **Flat / Isometric / 3D** sets the camera.

| Control | Behavior |
| --- | --- |
| Surface | Flat view targets the top voxel at the cursor’s XY position. Angled views target the first editable voxel the cursor hits, including visible sidewalls. Deposit can also start a column on the ground plane. |
| Layer | A height selector reveals the chosen layer by hiding everything above it. Hit-test the active layer plane so the cursor targets that height in every camera view. Deposit can place into empty cells on the plane. |
| Flat | Top-down editing with an optional drawing grid. |
| Isometric | Fixed angled view for seeing depth while drawing. |
| 3D | Orbitable editing view. Use Alt + drag or a visible Orbit control so ordinary left and right drags stay available for editing colors. |
| Grid | The toggle beside Fit shows or hides the workspace grid in any camera view. Keep the tool hover highlight visible in both states. |

Use the same XY grid and command rules in every view. Highlight the cell and height under the cursor in angled views before a click. Show Deposit’s placement one level above the highlighted voxel. Keep the **Print preview** camera separate and display the complete model, including its base, while editing a layer. In the preview, drag to orbit, scroll to zoom, and use **Reset view** to return to the default angle.

Use the approved Tabler Outline icons. The drawing tools use `brush`, `cube`, `hammer`, `pick`, `bucket-droplet`, and `color-picker`. The workspace uses `box-align-top`, `stack-2`, `square`, `cube-3d-sphere`, `view-360`, and `grid-3x3`. Use `arrow-back-up`, `arrow-forward-up`, `file-export`, `device-floppy`, `folder-open`, `zoom-scan`, and `settings` for Undo, Redo, Export, Save, Load, Fit, and Settings. [Tabler React library](https://docs.tabler.io/icons/libraries/react)

## Themes

Settings offers three themes, each in light and dark: **Darkroom** (compact icon rail, aqua `#2DD4CF` accent), **Workshop** (blueprint spec sheet with numbered mono headings and an orange `#FF4F00` accent), and **Arcade** (pixel-OS windows with bevelled controls). The appearance mode can follow the system. Store the choice as an app preference, not in the project. Fonts are bundled so the app works offline. Components use CSS tokens per theme and mode, and the 3D views read their grid and hover colors from the same tokens.

## Print profiles

Store the applied, versioned profile with each project. Include its name, base toggle, base thickness, **base offset**, pixel pitch, voxel layer thickness, color mode, palette when applicable, and separate convex and concave XY corner radii for the base and the relief.

| Setting | Default |
| --- | ---: |
| Pixel pitch | 2.5 mm |
| Layer thickness | 0.4 mm |
| Base thickness | 4 mm |
| Base offset | 2.5 mm |

**Base offset** is a nonnegative distance in millimeters applied outward from the artwork footprint. The default adds a one-pixel-width border at the default pitch. The field accepts smaller distances, including zero to start with the artwork footprint itself. Then apply corner rounding, clamping where needed to keep the relief supported. Hide base controls when the base is disabled. Preview dimensions come from the resulting mesh.

## 3D model export

Compile an immutable document and its print profile to a validated, indexed triangle mesh in millimeters. The standalone TypeScript geometry code supplies vertex positions, triangle indices, per-triangle color IDs, and bounds. Exporters serialize that result. The desktop print preview and headless 3D PNG renderer consume the same geometry.

1. **Build the solid.** Derive the merged XY footprints at each height where the shape changes. Offset the bottom footprint for the optional base. Apply the profile’s XY corner radii to the contours, including holes, and clamp radii where needed to preserve support and narrow details. Rebase around a local model origin so canvas coordinates can be large or negative.
2. **Mesh the outside.** Emit contour walls and cap the exposed differences between adjacent heights. Share boundary vertices between walls and caps. Track color boundaries on exposed tops and sidewalls so triangulation preserves a single color per face. Keep buried color runs in the project.
3. **Validate.** Check for open edges, non-manifold joins, degenerate faces, inconsistent winding, and intersections introduced by geometry operations. Flag the affected region for unresolved cases such as corner-only contact. Establish correctness on a sharp-edged mesh first, then add offset and rounding to the same compiler. [3MF core mesh requirements](https://3mf.io/wp-content/uploads/sites/55/2025/02/3MF_Core_Specification_v1.3.0.pdf#page=17)

| Export | Contents |
| --- | --- |
| Binary STL | Triangle geometry with coordinates written in millimeters or converted to inches. Set the same unit on import. [STL format](https://www.loc.gov/preservation/digital/formats/fdd/fdd000505.shtml) |
| Basic 3MF | An exterior mesh with explicit millimeter units and solid sRGB color on each exposed triangle. Slicer support for face colors varies. [3MF specifications](https://3mf.io/spec/) · [Slicer compatibility](https://3mf.io/compatibility-matrix/) |
| Multi Part 3MF | One assembly with a separate `Base` volume and a watertight volume per voxel color for manual filament assignment in slicers such as PrusaSlicer. |
| Multi Extruder 3MF | One assembly with a filament slot per voxel color. The included `Base` has its own pure black (`#000000`) slot even when the relief also uses black. |

The Export menu opens a dialog for 3MF or binary STL. Both dialogs let the user include the base, the voxel relief, and individual magnet holes and keychain loops. All available features start selected. Removing the base excludes its attachments. The 3MF dialog selects a profile, and the STL dialog selects the coordinate units.

## Real-time 3D previews

Use Three.js and WebGL 2 for the angled editing views and the independent print camera. React manages the interface. The renderer owns its buffers and camera state, and redraws on mesh changes or camera movement. Split render vertices at color boundaries to preserve solid face colors. Resolve edit hits against the voxel grid so triangulation, rounding, and preview timing have no effect on which voxel a tool targets. [Three.js geometry buffers](https://threejs.org/docs/pages/BufferGeometry.html) · [WebGL renderer](https://threejs.org/docs/pages/WebGLRenderer.html) · [Orbit controls](https://threejs.org/docs/pages/OrbitControls.html)

| View | Update strategy |
| --- | --- |
| Editing workspace | Send changed chunks to a Web Worker. Rebuild exposed faces in edited chunks and neighbors that share a changed boundary, then transfer typed-array buffers to the renderer. Keep the active layer and hover feedback responsive while meshes update. [Transferable buffers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) |
| Print preview | Show the fast, full-height edit mesh during a stroke and indicate that print geometry is updating. Swap in the exact mesh after the stroke or a short idle period. Keep orbit controls usable while a background worker builds the mesh. Use the exact mesh for print dimensions and for the final base and rounding. |

Cache exact geometry by document revision and print profile. Ignore superseded results in the live pane. Export captures the requested revision and reuses or awaits its validated mesh. This keeps preview and export in sync even when a desktop or MCP edit arrives during a build.

## Implementation and first milestone

- **Core:** Use sparse signed XY chunks with contiguous color runs per column. Erasing a buried voxel removes it from its run and shifts the remaining runs above it. Crush removes the column. Keep commands, project parsing, profile applicators, exporter interfaces, and undo/redo independent of React. Store changed columns for undo/redo with configurable step and memory limits.
- **Desktop and MCP:** Use React and Tauri with a shared command API and one owner for each open document. The standalone MCP CLI uses stdio. The desktop exposes an opt-in Streamable HTTP endpoint on loopback for drawing, loading, saving, previews, and export. The MCP Server setting persists in the app config.
- **Offline images:** Draw flat PNGs from the grid and render isometric PNGs from the compiled print mesh. Add arbitrary camera angles to the same offline renderer as a follow-on.
- **First milestone:** Draw the tree and rotate both angled views while editing. Verify the print preview and exported STL agree on size and shape. Open color 3MF in Bambu Studio and PrusaSlicer and record whether colors survive import and can be assigned to filaments. Include a hole, a diagonal-only join, a one-pixel feature, and negative XY coordinates in the geometry checks. Measure stroke feedback and exact-mesh turnaround separately on a larger project before tuning.
