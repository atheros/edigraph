import assert from 'node:assert/strict';
import { DEFAULT_PROFILE, type Cell, type Color } from '../src/core/model.ts';

export const green = '#197345';
export const red = '#eb404b';
export const gold = '#ffd24a';
export const sharpProfile = { ...DEFAULT_PROFILE, baseEnabled: false, reliefInner: 0, reliefOuter: 0 };

export function column(x: number, y: number, color: Color, count = 1): Cell {
  return { x, y, runs: [{ color, count }] };
}

export function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} ≠ ${expected}`);
}
