const fs = require('fs');
const os = require('os');
const path = require('path');
const { withFinalizedMod } = require('expo/config-plugins');
const withPixelResources = require('../withPixelResources');

jest.mock('expo/config-plugins', () => ({
  withFinalizedMod: jest.fn((config, [platform, action]) => ({ ...config, finalized: { platform, action } })),
}));

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const MOBILE_ROOT = path.resolve(__dirname, '..', '..');
let tempRoots = [];

function makeProject() {
  const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-res-'));
  tempRoots.push(projectRoot);
  return { projectRoot, platformProjectRoot: path.join(projectRoot, 'android') };
}

function write(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function runFinalized(projectRoot, platformProjectRoot) {
  const config = withPixelResources({ name: 'test' });
  return config.finalized.action({ modRequest: { projectRoot, platformProjectRoot } });
}

function pngSize(file) {
  const header = fs.readFileSync(file).subarray(0, 24);
  expect(header.subarray(1, 4).toString('ascii')).toBe('PNG');
  return [header.readUInt32BE(16), header.readUInt32BE(20)];
}

beforeEach(() => {
  withFinalizedMod.mockClear();
});

afterEach(() => {
  tempRoots.forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
  tempRoots = [];
});

test('android finalized mod로 등록해 Expo의 아이콘·스플래시 생성 뒤에 실행된다', () => {
  const config = withPixelResources({ name: 'test' });

  expect(withFinalizedMod).toHaveBeenCalledTimes(1);
  expect(config.finalized.platform).toBe('android');
});

test('오버레이 PNG를 res에 복사하고 같은 이름의 webp만 지운다', async () => {
  const { projectRoot, platformProjectRoot } = makeProject();
  const overlay = path.join(projectRoot, 'assets', 'android-res');
  const res = path.join(platformProjectRoot, 'app', 'src', 'main', 'res');
  write(path.join(overlay, 'mipmap-mdpi', 'ic_launcher.png'), 'pixel-icon');
  write(path.join(overlay, 'drawable-mdpi', 'splashscreen_logo.png'), 'pixel-splash');
  write(path.join(overlay, 'mipmap-mdpi', 'Thumbs.db'), 'ignored');
  write(path.join(res, 'mipmap-mdpi', 'ic_launcher.webp'), 'expo-resampled');
  write(path.join(res, 'mipmap-mdpi', 'ic_launcher_foreground.webp'), 'unrelated');
  write(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), '<adaptive-icon/>');
  write(path.join(res, 'drawable-mdpi', 'splashscreen_logo.png'), 'expo-resampled');

  const result = await runFinalized(projectRoot, platformProjectRoot);

  expect(result.modRequest.projectRoot).toBe(projectRoot);
  expect(fs.readFileSync(path.join(res, 'mipmap-mdpi', 'ic_launcher.png'), 'utf8')).toBe('pixel-icon');
  expect(fs.existsSync(path.join(res, 'mipmap-mdpi', 'ic_launcher.webp'))).toBe(false);
  expect(fs.readFileSync(path.join(res, 'drawable-mdpi', 'splashscreen_logo.png'), 'utf8')).toBe('pixel-splash');
  expect(fs.readFileSync(path.join(res, 'mipmap-mdpi', 'ic_launcher_foreground.webp'), 'utf8')).toBe('unrelated');
  expect(fs.existsSync(path.join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'))).toBe(true);
  expect(fs.existsSync(path.join(res, 'mipmap-mdpi', 'Thumbs.db'))).toBe(false);
});

test('다시 실행해도 결과가 같다', async () => {
  const { projectRoot, platformProjectRoot } = makeProject();
  write(path.join(projectRoot, 'assets', 'android-res', 'mipmap-hdpi', 'ic_launcher_round.png'), 'round');
  const target = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'mipmap-hdpi');

  await runFinalized(projectRoot, platformProjectRoot);
  await runFinalized(projectRoot, platformProjectRoot);

  expect(fs.readdirSync(target)).toEqual(['ic_launcher_round.png']);
  expect(fs.readFileSync(path.join(target, 'ic_launcher_round.png'), 'utf8')).toBe('round');
});

test('오버레이가 없으면 흐린 아이콘으로 빌드되지 않게 설명 가능한 오류로 실패한다', async () => {
  const { projectRoot, platformProjectRoot } = makeProject();

  await expect(runFinalized(projectRoot, platformProjectRoot)).rejects.toThrow(
    'withPixelResources: no PNG overlay',
  );
});

test('커밋된 오버레이에 밀도마다 런처 5종과 스플래시가 정확한 크기로 있다', () => {
  const overlay = path.join(MOBILE_ROOT, 'assets', 'android-res');
  const expected = [];
  for (const [density, scale] of Object.entries(DENSITIES)) {
    for (const name of ['ic_launcher_foreground', 'ic_launcher_background', 'ic_launcher_monochrome']) {
      expected.push([path.join(`mipmap-${density}`, `${name}.png`), 108 * scale]);
    }
    for (const name of ['ic_launcher', 'ic_launcher_round']) {
      expected.push([path.join(`mipmap-${density}`, `${name}.png`), 48 * scale]);
    }
    expected.push([path.join(`drawable-${density}`, 'splashscreen_logo.png'), 288 * scale]);
  }

  const { applyPixelResources } = withPixelResources;
  const { projectRoot, platformProjectRoot } = makeProject();
  fs.cpSync(overlay, path.join(projectRoot, 'assets', 'android-res'), { recursive: true });
  const copied = applyPixelResources(projectRoot, platformProjectRoot);

  expect(copied).toEqual(expected.map(([file]) => file).sort());
  for (const [file, size] of expected) {
    expect(pngSize(path.join(overlay, file))).toEqual([size, size]);
  }
});
