export const diagnosticMessages = {
  'diagnostic.projectInvalid': 'This file is not an Edigraph project.',
  'diagnostic.projectProfile': 'The project has an invalid print profile.',
  'diagnostic.projectFeature': 'The project has an invalid print feature.',
  'diagnostic.projectPalette': 'The project has invalid palette names.',
  'diagnostic.projectColumn': 'The project has an invalid voxel column.',
  'diagnostic.projectDuplicateColumn': 'The project has duplicate voxel columns.',
  'diagnostic.projectRun': 'The project has an invalid voxel color or height.',
  'diagnostic.projectColumnHeight': 'A voxel column exceeds the supported height.',
  'diagnostic.printRange': 'The printable mesh exceeds the supported geometry range.',
  'diagnostic.printTriangle': 'Invalid triangle in the printable mesh.',
  'diagnostic.printFeatureSmall': 'A print feature is too small to triangulate.',
  'diagnostic.printNonManifold': 'The print mesh has a non-manifold edge.',
  'diagnostic.printOpenEdge': 'The print mesh has an open edge.',
  'diagnostic.printInvalidSolid': 'The print geometry could not be joined into a valid solid.',
  'diagnostic.printEmpty': 'Draw at least one voxel to export a model.',
  'diagnostic.printNeedsBase': 'Enable the base to print magnet pockets and keychain loops.',
  'diagnostic.printMagnetDepth': 'Magnet {index} must be shallower than the base thickness.',
  'diagnostic.printMagnetPlacement': 'Move magnet {index} fully inside the base or reduce its size.',
  'diagnostic.printLoopFrame': 'Move keychain loop {index} until its frame overlaps the base.',
  'diagnostic.printLoopBaseClearance': 'Move keychain loop {index} until its hole clears the base and other loops.',
  'diagnostic.printLoopClearance': 'Move keychain loop {index} until its hole clears other loops.',
  'diagnostic.printRounding': 'The rounding settings remove an entire relief layer.',
  'diagnostic.printCorners': 'Corner-only contact at ({x}, {y}). Connect the voxels by an edge or enable relief rounding.',
  'diagnostic.printFaceColor': 'A print face lost its assigned color.',
  'diagnostic.exportBaseDisabled': 'Enable the base in the print profile to export it.',
  'diagnostic.exportBaseRequired': 'Include the base to export magnet holes and keychain loops.',
  'diagnostic.exportEmpty': 'Select the base or voxels to export a model.',
  'diagnostic.exportColorDepth': 'Thin color depth requires voxels and a Multi Part or Multi Extruder 3MF profile.',
  'diagnostic.exportNoParts': 'The print was built without material parts.',
  'diagnostic.exportFilamentLimit': 'Multi Extruder 3MF supports up to 64 filament colors.',
  'diagnostic.exportStlPrecision': 'A feature is below STL precision. Try 3MF or increase its size.',
  'diagnostic.imageEmpty': 'Draw at least one voxel to export a map.',
  'diagnostic.imageIndexedLimit': 'This map uses {count} visible colors. Indexed PNG supports 256 palette entries. Choose RGBA PNG to keep every color.',
  'diagnostic.imageIndexedBackgroundLimit': 'This map uses {count} visible colors plus a transparent background. Indexed PNG supports 256 palette entries. Choose RGBA PNG to keep every color.',
  'diagnostic.imageGray8Limit': 'The tallest column is {height} voxels. 8-bit PNG supports heights up to 255. Choose a 16-bit format to keep every height.',
  'diagnostic.imageGray16Limit': 'The tallest column is {height} voxels. 16-bit height maps support heights up to 65,535.',
  'diagnostic.imageRasterLimit': 'This {width} × {height} map exceeds Edigraph’s 64 MiB limit for the uncompressed raster at this bit depth.',
  'diagnostic.imageJpegLimit': 'JPEG maps support up to 16,384 pixels per side. Choose PNG or PGM for a larger map.',
  'diagnostic.imageCreateJpeg': 'Could not create the JPEG image.',
  'diagnostic.imageEncodeJpeg': 'JPEG encoding is unavailable.',
  'diagnostic.previewRender': 'This device could not render the requested image size. Try a smaller resolution.',
  'diagnostic.previewEncode': 'Could not encode the 3D preview image.',
} as const;

export type DiagnosticKey = keyof typeof diagnosticMessages;
type ParameterNames<Text extends string> =
  Text extends `${string}{${infer Name}}${infer Rest}` ? Name | ParameterNames<Rest> : never;
export type TemplateArgs<Text extends string> = [ParameterNames<Text>] extends [never] ? [] :
  [Record<ParameterNames<Text>, string | number>];

type Values = Readonly<Record<string, string | number>>;
export type Diagnostic = { key: DiagnosticKey; values: Values };

export function diagnostic<Key extends DiagnosticKey>(key: Key, ...[values]: TemplateArgs<typeof diagnosticMessages[Key]>): Diagnostic {
  return { key, values: values ?? {} };
}

export function formatTemplate(template: string, values: Values | undefined, formatNumber: (value: number) => string) {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values?.[name];
    if (typeof value === 'number') return formatNumber(value);
    return value ?? placeholder;
  });
}

export class DiagnosticError<Key extends DiagnosticKey = DiagnosticKey> extends Error {
  readonly diagnostic: Diagnostic;

  constructor(key: Key, ...args: TemplateArgs<typeof diagnosticMessages[Key]>) {
    const detail = diagnostic(key, ...args);
    super(formatTemplate(diagnosticMessages[key], detail.values, String));
    this.diagnostic = detail;
  }
}
