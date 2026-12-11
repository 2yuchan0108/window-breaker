// 콘텐츠 진입점.
import { BASIC_ENEMIES } from './enemies.js';
import gatekeeper from './bosses/gatekeeper.js';
import compressor from './bosses/compressor.js';
import root from './bosses/root.js';

export { DIFFICULTIES } from './difficulty.js';
export { createDirector } from './director.js';

export const ENEMY_TYPES = { ...BASIC_ENEMIES, gatekeeper, compressor, root };
