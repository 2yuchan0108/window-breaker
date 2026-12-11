// 콘텐츠 진입점.
import { BASIC_ENEMIES } from './enemies.js';
import gatekeeper from './bosses/gatekeeper.js';
import compressor from './bosses/compressor.js';
import root from './bosses/root.js';
import { VIRUS_ENEMIES } from './virus.js';
import { ransomware, cryptfile } from './bosses/ransomware.js';
import { wormqueen, wormbody, egg } from './bosses/wormqueen.js';
import { zeroday, decoy } from './bosses/zeroday.js';
import { NETWORK_ENEMIES } from './network.js';
import { multitask } from './bosses/multitask.js';
import { youtube } from './bosses/youtube.js';
import { ddos, bot } from './bosses/ddos.js';

export { DIFFICULTIES } from './difficulty.js';
export { createDirector } from './director.js';

export const ENEMY_TYPES = {
  ...BASIC_ENEMIES, gatekeeper, compressor, root,
  ...VIRUS_ENEMIES, cryptfile, wormbody, egg, decoy, ransomware, wormqueen, zeroday,
  ...NETWORK_ENEMIES, bot, multitask, youtube, ddos
};
