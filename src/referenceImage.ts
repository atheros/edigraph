import type { Bounds } from './core/model.ts';

export type ReferenceImageSettings = {
  scale: number;
  opacity: number;
  placement: 'above' | 'base';
};

export type ReferenceImage = ReferenceImageSettings & {
  image: HTMLImageElement;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export async function readReferenceImage(file: File, bounds: Bounds | undefined, pitch: number): Promise<ReferenceImage> {
  const image = new Image();
  image.src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  await image.decode();

  let x = 0;
  let y = 0;
  let size = 8 * pitch;
  if (bounds) {
    x = (bounds.minX + bounds.maxX + 1) * pitch / 2;
    y = (bounds.minY + bounds.maxY + 1) * pitch / 2;
    size = Math.max(bounds.maxX - bounds.minX + 1, bounds.maxY - bounds.minY + 1, 8) * pitch;
  }
  const factor = size / Math.max(image.naturalWidth, image.naturalHeight);
  return { image, name: file.name, x, y, width: image.naturalWidth * factor, height: image.naturalHeight * factor,
    scale: 100, opacity: 55, placement: 'above' };
}
