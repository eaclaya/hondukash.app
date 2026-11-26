module.exports = function (api) {
  const platform = api.caller((caller) => caller && caller.platform)
  const web = platform === 'web'
  // On web the legacy decorators transform reaches a WatermelonDB model before TypeScript is
  // stripped, and a decorated `field!: T` then fails to compile ("Definitely assigned fields
  // cannot be initialized here"). Strip TypeScript first there, and lower class fields after the
  // decorators, as legacy decorators require. Native keeps its order.
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      ...(web ? [['@babel/plugin-transform-typescript', { isTSX: true, allExtensions: true }]] : []),
      ['@babel/plugin-proposal-decorators', { legacy: true }],
      ...(web ? [['@babel/plugin-transform-class-properties', { loose: true }]] : []),
    ],
  }
}
