import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clipPathFor } from '../src/render/windowClip.js';
import { erasedLayout } from '../src/core/erased.js';

test('자를 것이 없으면 clip-path 를 쓰지 않는다', () => {
  assert.equal(clipPathFor(null, 960, 720), '');
  assert.equal(clipPathFor({ stageW: 960, stageH: 720, pieces: [] }, 960, 720), '');
});

test('지운 자리는 clip-path 에서 빠진다', () => {
  const layout = erasedLayout([{ x: -480, y: -360, w: 240, h: 180 }], 960, 720);
  const path = clipPathFor(layout, 960, 720);
  assert.equal(path, 'path("M0 180H960V720H0ZM240 0H960V180H240Z")');
});

test('stage 는 화면 가운데에 놓이고 조각은 바깥쪽 정수로 넓힌다', () => {
  const layout = { stageW: 100, stageH: 100, pieces: [{ dst: { x: 0.4, y: 0, w: 49.2, h: 100 } }] };
  assert.equal(clipPathFor(layout, 120, 100), 'path("M10 0H60V100H10Z")');
});
