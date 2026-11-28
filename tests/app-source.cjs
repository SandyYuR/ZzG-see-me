const fs = require('node:fs');
const path = require('node:path');

const canonicalRoot = path.resolve(__dirname, '../../Zhongzhou-Goose');
const localCheckout = path.resolve(__dirname, '../../fx-rime-only');
const appRoot = path.resolve(process.env.FXR_ROOT || (
  fs.existsSync(canonicalRoot) || !fs.existsSync(localCheckout) ? canonicalRoot : localCheckout
));
const appAssets = path.resolve(process.env.FXR_ASSETS || path.join(appRoot, 'app/src/main/assets/bundled'));

module.exports = { appRoot, appAssets };
