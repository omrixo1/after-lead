// Metro for an isolated Expo package that consumes ../packages/shared (not an npm workspace).
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const projectRoot = __dirname
const sharedRoot = path.resolve(projectRoot, '../packages/shared')
const projectAnchor = path.join(projectRoot, 'package.json')

const config = getDefaultConfig(projectRoot)

config.watchFolders = [sharedRoot]
config.resolver.blockList = [new RegExp(`${escapeRe(path.join(sharedRoot, 'node_modules'))}/.*`)]

// Bare imports from shared (zod) must resolve to ops-app's copy: one instance, inside watchFolders.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromShared = context.originModulePath.startsWith(sharedRoot + path.sep)
  if (fromShared && !moduleName.startsWith('.') && !path.isAbsolute(moduleName)) {
    return context.resolveRequest({ ...context, originModulePath: projectAnchor }, moduleName, platform)
  }
  return context.resolveRequest(context, moduleName, platform)
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

module.exports = config
