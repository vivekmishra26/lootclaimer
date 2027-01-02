// css-select 5 (via web-ext -> cheerio) expects domutils 3 to re-export
// isTag. Keep patched domutils 4 and supply the upstream domhandler helper
// to the validator process only. No validator rules or results are changed.
const id = require.resolve('domutils');
const utils = require(id);
if (!utils.isTag) require.cache[id].exports = { ...utils, isTag: require('domhandler').isTag };
