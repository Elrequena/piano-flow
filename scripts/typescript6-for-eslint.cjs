// typescript-eslint does not support TypeScript 7 yet. Redirect only its
// `require('typescript')` to the TS 6 API (devDependency `typescript6`).
// The build and type-checking keep using TypeScript 7.
const Module = require('node:module')
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, ...rest) {
  return resolve.call(this, request === 'typescript' ? 'typescript6' : request, ...rest)
}
