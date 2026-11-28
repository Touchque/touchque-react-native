// The library lives one folder up (not in node_modules): link its native code from there.
const path = require('path');

module.exports = {
  dependencies: {
    '@touchque/react-native': { root: path.join(__dirname, '..') },
  },
};
