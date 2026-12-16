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
import { HARDWARE_ENEMIES } from './hardware.js';
import { cpu, cpucore } from './bosses/cpu.js';
import { gpu } from './bosses/gpu.js';
import { power } from './bosses/power.js';
import { DATABASE_ENEMIES } from './database.js';
import { deadlock, deadtwin } from './bosses/deadlock.js';
import { backup, backupdisk } from './bosses/backup.js';
import { drop } from './bosses/drop.js';
import { kernel } from './bosses/kernel.js';
import { DISPLAY_ENEMIES } from './display.js';
import { mosaic } from './bosses/mosaic.js';
import { vsync } from './bosses/vsync.js';
import { glass } from './bosses/glass.js';
import { ARCADE_ENEMIES } from './arcade.js';
import { crane } from './bosses/crane.js';
import { beat } from './bosses/beat.js';
import { jackpot } from './bosses/jackpot.js';

export { DIFFICULTIES } from './difficulty.js';
export { createDirector } from './director.js';
export * as SUPPORTS from './support.js';

export const ENEMY_TYPES = {
  ...BASIC_ENEMIES, gatekeeper, compressor, root,
  ...VIRUS_ENEMIES, cryptfile, wormbody, egg, decoy, ransomware, wormqueen, zeroday,
  ...NETWORK_ENEMIES, bot, multitask, youtube, ddos,
  ...HARDWARE_ENEMIES, cpucore, cpu, gpu, power,
  ...DATABASE_ENEMIES, deadtwin, backupdisk, deadlock, backup, drop,
  kernel,
  ...DISPLAY_ENEMIES, mosaic, vsync, glass,
  ...ARCADE_ENEMIES, crane, beat, jackpot
};
