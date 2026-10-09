// Run from client/your-extensions: node widgets/mailing-labels/tests/selection.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require(path.resolve(__dirname, '../../../../node_modules/typescript'))
const widgetRoot = path.resolve(__dirname, '..')

class Component {
  constructor(props) { this.props = props }
  setState(updates) { Object.assign(this.state, updates) }
}
const jsx = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) })
class Graphic { constructor(options) { Object.assign(this, options) } }
class GraphicsLayer {
  graphics = []
  constructor(options) { Object.assign(this, options) }
  add(graphic) { this.graphics.push(graphic) }
  remove(graphic) { this.graphics = this.graphics.filter(g => g !== graphic) }
  removeAll() { this.graphics = [] }
}
class SketchViewModel {
  handlers = {}
  constructor(options) { Object.assign(this, options) }
  on(name, callback) { this.handlers[name] = callback }
  create(tool) { this.createdTool = tool }
  cancel() { this.cancelled = true }
}
const bufferCalls = []
const pdfText = []
let csvBlob
class PDF {
  addPage() {}
  setFontSize() {}
  getStringUnitWidth(text) { return text.length / 2 }
  text(value) { pdfText.push(value) }
  save() {}
}
const documentStub = {
  createElement: () => ({ style: {}, setAttribute() {}, click() {} }),
  body: { appendChild() {}, removeChild() {} }
}
const geometryEngine = {
  buffer: (...args) => { bufferCalls.push(args); return { type: 'polygon', buffered: args[0] } },
  geodesicBuffer: (...args) => { bufferCalls.push(args); return [{ type: 'polygon', buffered: args[0] }] }
}
const stubs = {
  'jimu-core': { React: { PureComponent: Component, createElement: jsx }, jsx, css: () => '', WidgetState: {} },
  'jimu-arcgis': { JimuMapViewComponent: 'Map', MapViewManager: {} },
  'jimu-ui': { Button: 'Button', Alert: 'Alert', Switch: 'Switch', Label: 'Label', TextInput: 'TextInput', Select: 'Select' },
  'jimu-ui/advanced/setting-components': { SettingSection: 'SettingSection', SettingRow: 'SettingRow' },
  'esri/Graphic': { default: Graphic },
  'esri/layers/GraphicsLayer': { default: GraphicsLayer },
  'esri/widgets/Sketch/SketchViewModel': { default: SketchViewModel },
  'esri/geometry/geometryEngine': geometryEngine,
  'jspdf': { default: PDF }
}
const cache = new Map()
function load(relative) {
  const filename = path.resolve(widgetRoot, relative)
  if (cache.has(filename)) return cache.get(filename)
  const source = fs.readFileSync(filename, 'utf8')
  const result = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
    reportDiagnostics: true
  })
  assert.equal((result.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0)
  const exports = {}
  const requireStub = name => {
    if (name === '../config') return load('src/config.ts')
    if (name in stubs) return stubs[name]
    if (name.endsWith('.svg')) return name
    return {}
  }
  vm.runInNewContext(result.outputText, {
    exports, require: requireStub, console, setTimeout, clearTimeout, Blob,
    document: documentStub,
    URL: { createObjectURL: blob => { csvBlob = blob; return 'blob:test' }, revokeObjectURL() {} }
  }, { filename })
  cache.set(filename, exports)
  return exports
}
const { getSelectionMode, getSelectionModeUpdates, ADDRESS_FIELDS, getAddressValue } = load('src/config.ts')
const Widget = load('src/runtime/widget.tsx').default
const Setting = load('src/setting/setting.tsx').default
const modes = ['features', 'drawing', 'attributes']
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children || []).flatMap(nodes)]
const fields = { name: 'NAME', address1: 'ADDRESS', city: 'CITY', state: 'STATE', zip: 'ZIP' }

async function makeWidget(mode, options = {}) {
  const queries = []
  const features = [{ attributes: { OBJECTID: 1 }, geometry: { type: 'point' } }]
  const layer = {
    id: 'addresses', title: 'Addresses', visible: true,
    createQuery: () => ({}),
    queryFeatureCount: async query => { queries.push(['count', query]); return options.count ?? 1 },
    queryFeatures: async query => {
      queries.push(['features', query])
      if (options.fail) throw new Error('Query failed')
      return { features: options.empty ? [] : features }
    }
  }
  const view = {
    when: async () => {}, map: { add: () => {} },
    spatialReference: { isWebMercator: !!options.geodesic },
    whenLayerView: async () => ({ highlight: () => ({ remove: () => {} }) })
  }
  const widget = new Widget({ id: 'test', config: {
    ...getSelectionModeUpdates(mode, true), bufferDistance: options.distance || 0, bufferUnit: 'feet',
    useMapWidgetIds: ['map'], selectedFields: fields
  } })
  widget.state.mapView = { view }
  widget.state.selectedLayer = layer
  widget.state.ownerLayer = { ...layer, id: 'owners' }
  widget.state.graphicsLayer = new GraphicsLayer({})
  // A stale selecting layer must never intercept a drawing's query.
  widget.state.selectionLayer = { title: 'Selecting layer', createQuery: () => { throw new Error('Drawing queried selecting layer') } }
  widget.findSelectedLayer = () => {}
  widget.setupGraphicsLayer = () => {}
  await widget.initializeMapFeatures({ view })
  assert.equal(widget.sketchVM.updateOnGraphicClick, false)
  return { widget, queries, features, layer }
}

async function main() {
  // Exercise the real builder handlers and verify only one of the three switches is on.
  const setting = new Setting({ id: 'settings', config: { useMapWidgetIds: ['map'], selectedLayerId: 'addresses', selectedFields: fields }, onSettingChange: () => {} })
  for (const [mode, handler] of [
    ['features', 'onFeatureSelectionToggle'], ['drawing', 'onDrawingSelectionToggle'], ['attributes', 'onAttributeSelectionToggle']
  ]) {
    setting[handler](null, true)
    assert.equal(getSelectionMode(setting.state.config), mode)
    const switches = nodes(setting.render()).filter(node => node.type === 'Switch')
    // Address-type switches are also present; identify selection switches by handler.
    const selectionSwitches = switches.filter(node => [setting.onFeatureSelectionToggle, setting.onDrawingSelectionToggle, setting.onAttributeSelectionToggle].includes(node.props.onChange))
    assert.equal(selectionSwitches.length, 3)
    assert.equal(selectionSwitches.filter(node => node.props.checked).length, 1)
    setting[handler](null, false)
    assert.equal(getSelectionMode(setting.state.config), null)
  }
  assert.equal(getSelectionMode({ enableGeometrySelection: true, selectionMethod: 'both' }), 'features')
  assert.equal(getSelectionMode({ enableGeometrySelection: true, enableAttributeSelection: true }), 'attributes')

  for (const mode of modes) {
    const { widget } = await makeWidget(mode)
    const rendered = nodes(widget.render())
    const drawingButtons = rendered.filter(node => ['Point', 'Line', 'Polygon', 'Rectangle', 'Circle'].includes(node.props.title))
    assert.equal(drawingButtons.length, mode === 'drawing' ? 5 : 0)
    assert.equal(rendered.filter(node => node.props.title === 'Buffer distance').length, mode === 'attributes' ? 0 : 1)
    widget.activateDrawTool('polygon')
    assert.equal(widget.sketchVM.createdTool, mode === 'drawing' ? 'polygon' : undefined)
  }

  for (const type of ['polygon', 'point', 'polyline']) {
    const { widget, queries, features } = await makeWidget('drawing')
    const geometry = { type }
    widget.state.isDrawing = true
    await widget.sketchVM.handlers.create({ state: 'complete', graphic: { geometry } })
    assert.equal(queries.length, 2)
    for (const [, query] of queries) {
      assert.equal(query.geometry, geometry)
      assert.equal(query.spatialRelationship, 'intersects')
    }
    assert.equal(widget.state.selectedGeometries[0], geometry)
    assert.equal(widget.state.selectedFeatures[0], features[0])
    assert.equal(widget.state.selectedFeatureCount, 1)
    assert.equal(widget.state.isDrawing, false)
  }

  for (const geodesic of [false, true]) {
    const { widget, queries } = await makeWidget('drawing', { distance: 75, geodesic })
    widget.state.labelType = 'owner'
    let queriedOwner = false
    const countOwner = widget.state.ownerLayer.queryFeatureCount
    widget.state.ownerLayer.queryFeatureCount = query => { queriedOwner = true; return countOwner(query) }
    const geometry = { type: 'polygon' }
    await widget.sketchVM.handlers.create({ state: 'complete', graphic: { geometry } })
    assert.equal(bufferCalls.at(-1)[0], geometry)
    assert.equal(bufferCalls.at(-1)[1], 75)
    assert.equal(bufferCalls.at(-1)[2], 'feet')
    assert.equal(queries[0][1].geometry.buffered, geometry)
    assert.equal(widget.state.selectedGeometries[0], queries[0][1].geometry)
    assert.equal(queriedOwner, true)
  }

  for (const distance of [0, 100]) {
    const { widget, queries } = await makeWidget('features', { distance })
    const geometry = { type: 'polygon' }
    widget.state.selectionLayer.id = 'selection'
    widget.state.mapView.view.hitTest = async () => ({ results: [{ type: 'graphic', graphic: {
      layer: widget.state.selectionLayer, geometry, attributes: { OBJECTID: 1 }
    } }] })
    widget.updateFeatureCount = () => {}
    await widget.onMapClick({})
    assert.equal(queries.length, 2)
    assert.equal(queries[0][1].geometry, widget.state.selectedGeometries[0])
    if (distance) assert.equal(queries[0][1].geometry.buffered, geometry)
    else assert.equal(queries[0][1].geometry, geometry)
    const previousProps = widget.props
    widget.props = { ...previousProps, config: { ...previousProps.config, ...getSelectionModeUpdates('drawing', true) } }
    await widget.onMapClick({})
    assert.equal(queries.length, 2)
  }

  for (const options of [{ empty: true, count: 0 }, { fail: true }]) {
    const { widget } = await makeWidget('drawing', options)
    widget.state.isDrawing = true
    await widget.sketchVM.handlers.create({ state: 'complete', graphic: { geometry: { type: 'polygon' } } })
    assert.equal(widget.state.isDrawing, false)
    assert.equal(widget.state.selectedFeatureCount, 0)
    if (options.fail) assert.equal(widget.state.userMessage.type, 'error')
  }

  const { widget, queries } = await makeWidget('drawing')
  widget.state.isDrawing = true
  await widget.sketchVM.handlers.create({ state: 'cancel' })
  assert.equal(widget.state.isDrawing, false)
  widget.cancelDrawing()
  assert.equal(widget.sketchVM.cancelled, true)
  const prevProps = widget.props
  widget.state.selectedGeometries = [{ type: 'polygon' }]
  widget.state.selectedAttributeValues = ['Town']
  widget.props = { ...prevProps, config: { ...prevProps.config, ...getSelectionModeUpdates('features', true), bufferDistance: 50 } }
  widget.componentDidUpdate(prevProps)
  assert.equal(widget.state.selectedGeometries.length, 0)
  assert.equal(widget.state.selectedAttributeValues.length, 0)
  assert.equal(widget.state.bufferDistance, 50)
  await widget.sketchVM.handlers.create({ state: 'complete', graphic: { geometry: { type: 'polygon' } } })
  assert.equal(queries.length, 0)

  // Every physical and owner address component supports independent custom text.
  for (const addressType of ['physical', 'owner']) {
    const configKey = addressType === 'physical' ? 'selectedFields' : 'ownerFields'
    for (const field of ADDRESS_FIELDS) {
      setting[ addressType === 'physical' ? 'onPhysicalFieldMapping' : 'onOwnerFieldMapping' ](field, 'SOURCE_' + field)
      setting.onCustomFieldMapping(addressType, field, 'useCustomText', true)
      setting.onCustomFieldMapping(addressType, field, 'customText', 'Custom ' + field)
      const mappings = setting.state.config[configKey]
      assert.equal(getAddressValue({ ['SOURCE_' + field]: 'Layer text' }, mappings, field), 'Custom ' + field)
      const rendered = nodes(setting.renderFieldMappingSection(addressType))
      assert.equal(rendered.filter(node => node.type === 'input' && node.props.type === 'checkbox').length, 8)
      assert.ok(rendered.some(node => node.type === 'TextInput' && node.props.value === 'Custom ' + field))
      setting.onCustomFieldMapping(addressType, field, 'useCustomText', false)
      assert.equal(getAddressValue({ ['SOURCE_' + field]: 'Layer text' }, setting.state.config[configKey], field), 'Layer text')
      assert.equal(setting.state.config[configKey].customText[field], 'Custom ' + field)
    }
  }
  assert.equal(getAddressValue({ NAME: 'Layer name' }, { name: 'NAME', useCustomName: true, nameCustomText: 'Current Resident' }, 'name'), 'Current Resident')
  assert.equal(getAddressValue({ ZIP: 0 }, { zip: 'ZIP' }, 'zip'), '0')
  assert.equal(getAddressValue({ CITY: 'Layer city' }, { city: 'CITY', useCustomText: { city: true }, customText: { city: '' } }, 'city'), '')

  const customMappings = {
    useCustomText: Object.fromEntries(ADDRESS_FIELDS.map(field => [field, true])),
    customText: { name: 'Resident', address1: '123 Main', address2: 'Unit 2', city: 'Austin', state: 'TX', zip: '78701', country: 'USA', company: 'Example Co' }
  }
  const exportWidget = (await makeWidget('features')).widget
  const formatted = Array.from(exportWidget.formatAddressLines({}, customMappings))
  assert.deepEqual(formatted, ['Resident', 'Example Co', '123 Main', 'Unit 2', 'Austin, TX 78701', 'USA'])
  await exportWidget.generatePDF([{ attributes: {} }], customMappings)
  assert.deepEqual(pdfText, formatted)
  assert.equal(exportWidget.state.userMessage.type, 'success')
  exportWidget.generateCSV([{ attributes: {} }], customMappings)
  const csv = await csvBlob.text()
  assert.ok(csv.includes('"Resident","123 Main","Unit 2","Austin","TX","78701","USA","Example Co"'))
  // A custom value only in Address2 prevents blank filtering, and differing Address2 values stay distinct.
  const secondaryOnly = { address2: 'UNIT', useCustomText: { address2: true }, customText: { address2: 'Suite "B"' } }
  exportWidget.generateCSV([{ attributes: {} }], secondaryOnly)
  assert.ok((await csvBlob.text()).includes('"Suite ""B"""'))
  exportWidget.generateCSV([{ attributes: { UNIT: 'A' } }, { attributes: { UNIT: 'B' } }], { address2: 'UNIT' })
  assert.equal((await csvBlob.text()).split('\n').length, 3)
  console.log('Regression checks passed: selection modes and queries, plus all address custom-text controls, legacy names, PDF/CSV output, blank filtering, and deduplication.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
