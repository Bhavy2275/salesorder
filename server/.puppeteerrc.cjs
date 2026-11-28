const path = require('node:path');

module.exports = {
  // Keep Chrome inside the service checkout instead of Render's shared cache,
  // which may retain an incomplete browser download between builds.
  cacheDirectory: path.join(__dirname, '.cache', 'puppeteer'),
};
