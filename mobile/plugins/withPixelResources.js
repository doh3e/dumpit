const fs = require('fs');
const path = require('path');
const { withFinalizedMod } = require('expo/config-plugins');

// Expo는 아이콘·스플래시 원본 PNG 하나를 밀도별로 리샘플링해서 도트 칸 경계가 번진다.
// scripts/gen_store_assets.py가 칸당 정수 px로 미리 그린 res 오버레이(assets/android-res)를
// prebuild의 마지막 단계(finalized mod)에서 android/app/src/main/res에 그대로 덮어쓴다.
// android/는 CNG라 EAS 빌드마다 다시 만들어지므로 이 플러그인으로만 반영된다.
// 같은 이름의 다른 확장자 파일(Expo가 만든 ic_launcher*.webp)이 남으면 리소스 중복으로 빌드가 깨져서 지운다.
const OVERLAY_DIR = path.join('assets', 'android-res');
const RES_DIR = path.join('app', 'src', 'main', 'res');
const RASTER_EXTS = ['.png', '.webp', '.jpg', '.jpeg', '.gif'];

function listOverlayFiles(root) {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) =>
      fs
        .readdirSync(path.join(root, dir.name), { withFileTypes: true })
        .filter((entry) => entry.isFile() && RASTER_EXTS.includes(path.extname(entry.name).toLowerCase()))
        .map((entry) => path.join(dir.name, entry.name)),
    )
    .sort();
}

function applyPixelResources(projectRoot, platformProjectRoot) {
  const overlayRoot = path.join(projectRoot, OVERLAY_DIR);
  const files = fs.existsSync(overlayRoot) ? listOverlayFiles(overlayRoot) : [];
  if (files.length === 0) {
    throw new Error(`withPixelResources: no PNG overlay in ${overlayRoot} (run scripts/gen_store_assets.py)`);
  }

  const resRoot = path.join(platformProjectRoot, RES_DIR);
  for (const relative of files) {
    const target = path.join(resRoot, relative);
    const ext = path.extname(relative);
    const base = path.basename(relative, ext);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    for (const other of RASTER_EXTS) {
      if (other !== ext.toLowerCase()) {
        fs.rmSync(path.join(path.dirname(target), base + other), { force: true });
      }
    }
    fs.copyFileSync(path.join(overlayRoot, relative), target);
  }
  return files;
}

module.exports = function withPixelResources(config) {
  return withFinalizedMod(config, [
    'android',
    async (modConfig) => {
      applyPixelResources(modConfig.modRequest.projectRoot, modConfig.modRequest.platformProjectRoot);
      return modConfig;
    },
  ]);
};
module.exports.applyPixelResources = applyPixelResources;
