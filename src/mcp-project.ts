import { DEFAULT_PALETTE, type Color, type PaletteChange, type Profile, type Project, type VoxelModel, type VoxelSpan } from './core/model.ts';

export type ProjectSnapshot = { project: Project; key?: string };
export type OpenProject = ProjectSnapshot & { documentKey: string; dirty: boolean };
export type ProjectEdit = {
  model: VoxelModel;
  profile: Profile;
  primaryColor: Color;
  setName: (name: string) => void;
  setProfile: (profile: Profile) => void;
  paletteChanged: (change: PaletteChange, side: 'before' | 'after') => void;
  voxelsChanged: (chunks: Set<string>, placed?: readonly VoxelSpan[]) => void;
};
export type ProjectEditor = {
  snapshot: () => OpenProject;
  markSaved: (documentKey: string) => void | Promise<void>;
  load: (project: Project, replaceUnsaved: boolean) => void | Promise<void>;
  inspect: () => VoxelModel;
  edit: <T>(operation: (context: ProjectEdit) => T) => T;
};

export function projectFromModel(model: VoxelModel, name: string, profile: Profile): Project {
  const features = model.features();
  return {
    version: 1, name, profile, cells: model.cells(),
    palette: model.palette.map(entry => entry.color),
    paletteNames: Object.fromEntries(model.palette.map(entry => [entry.color, entry.name])),
    ...(features.length && { features }),
  };
}

export function primaryColor(model: VoxelModel) {
  return model.palette[0]?.color ?? DEFAULT_PALETTE[0];
}
