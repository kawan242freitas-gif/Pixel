const pkg = require('./package.json');

const identity = {
  identityName: process.env.MS_STORE_IDENTITY_NAME,
  publisher: process.env.MS_STORE_PUBLISHER,
  publisherDisplayName: process.env.MS_STORE_PUBLISHER_DISPLAY_NAME,
};

const missing = Object.entries(identity).filter(([, value]) => !value?.trim()).map(([name]) => name);
if (missing.length) {
  throw new Error(
    `Identidade da Microsoft Store ausente: ${missing.join(', ')}. `
    + 'Copie os valores exatos de Partner Center > Product identity e defina as variáveis MS_STORE_*.',
  );
}

const numericBase = pkg.version.match(/^(\d+)\.(\d+)\.(\d+)/);
const storeVersion = process.env.MS_STORE_VERSION || (numericBase ? `${numericBase[1]}.${numericBase[2]}.${numericBase[3]}.0` : '');
if (!/^\d+\.\d+\.\d+\.\d+$/.test(storeVersion)) {
  throw new Error('MS_STORE_VERSION deve conter quatro números, por exemplo 1.0.1.0.');
}

module.exports = {
  ...pkg.build,
  buildVersion: storeVersion,
  directories: {
    ...pkg.build.directories,
    output: '../dist-1.0.1-beta/store',
  },
  win: {
    ...pkg.build.win,
    target: ['appx'],
    artifactName: 'POLCORD-Store-${version}-${arch}.${ext}',
  },
  appx: {
    applicationId: 'POLCORD',
    ...identity,
    displayName: pkg.productName,
    description: pkg.description,
    backgroundColor: '#000000',
    languages: ['pt-BR'],
    minVersion: '10.0.17763.0',
    capabilities: ['runFullTrust', 'internetClient', 'microphone', 'webcam'],
    addAutoLaunchExtension: true,
    showNameOnTiles: false,
  },
  publish: null,
};
