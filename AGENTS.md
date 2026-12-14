# Edigraph agent guide

- Keep editing, project parsing, and print geometry in the standalone TypeScript core so desktop and headless callers share the same rules.
- Store voxels in sparse, signed XY chunks with gap-free columns that can hold different colors at each height.
- Target the voxel under the cursor, keep editing depth independent of the camera, and make each stroke one undo step.
- Store the applied print profile with each project and use millimeters for physical dimensions.
- Rebuild changed editing chunks in a worker and use the same validated print geometry for the finished preview and exports.
- Use the approved Tabler Outline icons and tool mappings in the [project plan](docs/project-plan.md).
- Write code examples in TypeScript unless the user asks for another language.
- Put temporary files in the repository-root `tmp/` directory. Create it if it is missing.
- Give each UI panel its own component in `src/panels/`, and put reusable controls in `src/components/`. Style shared structure in `src/styles/base.css` and each theme in its own file in `src/styles/`. Branch the markup for a theme (with `useTheme()`) only when CSS alone would cost much more.
- Validate every UI change in each available theme. Capture and review a screenshot of the changed UI in each theme, and verify that the affected feature works as intended in that theme.
- Do not put ternary expressions inside TSX expressions. Build conditional markup in variables with `if` statements before the `return`, or move it into a separate component.
- Use the installed Git with existing noninteractive SSH for GitHub operations, and stop the operation if SSH access is unavailable.
