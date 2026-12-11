// 설정 저장/불러오기. UI 가 바꾸고 렌더러가 읽는다.
const KEY = 'windowbreaker.settings';

export const DEFAULT_SETTINGS = {
  sfxVolume: 0.8,
  musicVolume: 0.6,
  windowFx: true,
  autoFire: false,
  mouseSense: 0.5,
  screenShake: true
};

let cache = null;

function sanitize(raw) {
  const s = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(s)) {
      if (typeof raw[k] !== typeof s[k]) continue;
      s[k] = typeof raw[k] === 'number' ? Math.min(1, Math.max(0, raw[k])) : raw[k];
    }
  }
  return s;
}

export function loadSettings() {
  if (cache) return cache;
  try {
    cache = sanitize(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    cache = sanitize(null);
  }
  return cache;
}

export function saveSettings(patch) {
  cache = sanitize({ ...loadSettings(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // 저장 불가(사생활 모드 등)여도 이번 실행에는 반영된다
  }
  return cache;
}
