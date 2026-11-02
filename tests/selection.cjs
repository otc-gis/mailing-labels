// Run from client/your-extensions: node widgets/mailing-labels/tests/selection.cjs
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require(path.resolve(__dirname, '../../../../node_modules/typescript'))
const widgetRoot = path.resolve(__dirname, '..')

class Component {
  constructor(props) { this.props = props }
  setState(updates, callback) { Object.assign(this.state, updates); callback?.() }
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
const { getSelectionMode, getSelectionModeUpdates, ADDRESS_FIELDS, getAddressValue, getEmptyRecordFields, hasEmptyRecordFieldData } = load('src/config.ts')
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

  // Native radio grouping must stay independent across mounted controller popups.
  const { JSDOM } = require(path.resolve(__dirname, '../../../../node_modules/jsdom'))
  const radioDOM = new JSDOM('<!doctype html><body></body>')
  const radioInstances = []
  for (const id of ['mailing-one', 'mailing-two']) {
    const instance = new Widget({ id, config: { useMapWidgetIds: ['map'], enabledAddressTypes: { physical: true, owner: true } } })
    const panel = radioDOM.window.document.createElement('div')
    radioDOM.window.document.body.appendChild(panel)
    const inputs = nodes(instance.render()).filter(n => n.type === 'input' && n.props.type === 'radio')
    assert.equal(inputs.length, 2)
    for (const node of inputs) {
      const input = radioDOM.window.document.createElement('input')
      input.type = 'radio'
      input.name = node.props.name
      input.value = node.props.value
      panel.appendChild(input)
      input.checked = node.props.checked
      input.addEventListener('change', () => {
        node.props.onChange({ target: input })
        for (const updated of nodes(instance.render()).filter(n => n.type === 'input' && n.props.type === 'radio')) {
          panel.querySelector('input[value="' + updated.props.value + '"]').checked = updated.props.checked
        }
      })
    }
    radioInstances.push({ instance, panel })
  }
  const [firstRadio, secondRadio] = radioInstances
  const selected = panel => panel.querySelector('input:checked')?.value
  assert.equal(selected(firstRadio.panel), 'physical')
  assert.equal(selected(secondRadio.panel), 'physical')
  const retainedGeometry = { type: 'polygon' }
  const retainedFeatures = [{ attributes: { OBJECTID: 123 } }]
  const retainedHighlight = { remove() { throw new Error('Label type switch removed highlight') } }
  Object.assign(firstRadio.instance.state, {
    selectedGeometries: [retainedGeometry], selectedFeatureCount: 1,
    selectedFeatureIds: new Set(['selection-123']), selectedAttributeValues: ['Lake'],
    selectedFeatures: retainedFeatures, highlightHandles: [retainedHighlight]
  })
  firstRadio.panel.querySelector('input[value="owner"]').click()
  assert.equal(firstRadio.instance.state.labelType, 'owner')
  assert.equal(selected(firstRadio.panel), 'owner')
  assert.equal(selected(secondRadio.panel), 'physical')
  assert.equal(firstRadio.instance.state.selectedGeometries[0], retainedGeometry)
  assert.equal(firstRadio.instance.state.selectedFeatureCount, 1)
  assert.equal(firstRadio.instance.state.selectedFeatureIds.has('selection-123'), true)
  assert.deepEqual(Array.from(firstRadio.instance.state.selectedAttributeValues), ['Lake'])
  assert.equal(firstRadio.instance.state.selectedFeatures, retainedFeatures)
  assert.equal(firstRadio.instance.state.highlightHandles[0], retainedHighlight)
  assert.ok(!firstRadio.instance.state.userMessage.text.includes('cleared'))
  // Explicit Clear Selection still removes the retained selection.
  retainedHighlight.remove = () => {}
  firstRadio.instance.clearSelection()
  assert.equal(firstRadio.instance.state.selectedGeometries.length, 0)
  assert.equal(firstRadio.instance.state.selectedAttributeValues.length, 0)
  assert.equal(firstRadio.instance.state.selectedFeatureCount, 0)
  firstRadio.instance.handleWidgetClose()
  firstRadio.panel.hidden = true
  secondRadio.panel.querySelector('input[value="owner"]').click()
  assert.equal(selected(firstRadio.panel), 'owner', 'A hidden instance retains its checked radio')
  firstRadio.instance.handleWidgetReopen()
  firstRadio.panel.hidden = false
  firstRadio.panel.querySelector('input[value="physical"]').click()
  assert.equal(firstRadio.instance.state.labelType, 'physical')
  assert.equal(selected(firstRadio.panel), 'physical', 'Reopened instance updates with a single click')
  assert.equal(selected(secondRadio.panel), 'owner')
  const notice = nodes(firstRadio.instance.render()).find(n => n.type === 'Alert')
  assert.equal(notice.props.style.pointerEvents, 'none')
  radioDOM.window.close()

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
      assert.equal(rendered.filter(node => node.type === 'input' && node.props.id?.endsWith('-custom')).length, 8)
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
  exportWidget.state.filterBlankRecords = false
  const formatted = Array.from(exportWidget.formatAddressLines({}, customMappings))
  assert.deepEqual(formatted, ['Resident', 'Example Co', '123 Main', 'Unit 2', 'Austin, TX 78701', 'USA'])
  await exportWidget.generatePDF([{ attributes: {} }], customMappings)
  assert.deepEqual(pdfText, formatted)
  assert.equal(exportWidget.state.userMessage.type, 'success')
  exportWidget.generateCSV([{ attributes: {} }], customMappings)
  const csv = await csvBlob.text()
  assert.ok(csv.includes('"Resident","123 Main","Unit 2","Austin","TX","78701","USA","Example Co"'))
  // Custom text still exports when Remove empty records is turned off.
  const secondaryOnly = { address2: 'UNIT', useCustomText: { address2: true }, customText: { address2: 'Suite "B"' } }
  exportWidget.generateCSV([{ attributes: {} }], secondaryOnly)
  assert.ok((await csvBlob.text()).includes('"Suite ""B"""'))
  exportWidget.state.filterBlankRecords = true
  exportWidget.generateCSV([{ attributes: { UNIT: 'A' } }, { attributes: { UNIT: 'B' } }], { address2: 'UNIT' })
  assert.equal((await csvBlob.text()).split('\n').length, 3)
  // Blank-record checks default to mapped non-custom fields and can be narrowed independently.
  const defaultMappings = { name: 'NAME', address1: 'ADDRESS', city: 'CITY', useCustomText: { city: true }, customText: { city: 'Fixed City' } }
  assert.deepEqual(Array.from(getEmptyRecordFields(defaultMappings)), ['name', 'address1'])
  assert.equal(hasEmptyRecordFieldData({ NAME: 'Owner only' }, defaultMappings), true)
  assert.equal(hasEmptyRecordFieldData({ NAME: 'Owner only', CITY: 'Hidden mapped city' }, { ...defaultMappings, emptyRecordFields: ['address1'] }), false)
  assert.equal(hasEmptyRecordFieldData({ NAME: '  ', ADDRESS: null, OBJECTID: 1 }, defaultMappings), false)
  assert.equal(hasEmptyRecordFieldData({ ZIP: 0 }, { zip: 'ZIP' }), true)
  assert.equal(hasEmptyRecordFieldData({}, { useCustomName: true, nameCustomText: 'Resident' }), false)
  assert.equal(hasEmptyRecordFieldData({}, customMappings), false)
  assert.equal(hasEmptyRecordFieldData({ NAME: 'Owner' }, { name: 'NAME', emptyRecordFields: [] }), false)

  const emptySetting = new Setting({ id: 'empty-settings', config: { selectedFields: defaultMappings, ownerFields: { name: 'OWNER', address1: 'OWNER_ADDRESS' } }, onSettingChange() {} })
  for (const type of ['physical', 'owner']) {
    const key = type === 'physical' ? 'selectedFields' : 'ownerFields'
    emptySetting.onEmptyRecordFieldToggle(type, 'name', false)
    assert.deepEqual(Array.from(emptySetting.state.config[key].emptyRecordFields), ['address1'])
    const controls = nodes(emptySetting.renderFieldMappingSection(type)).filter(n => n.type === 'input' && n.props.id?.endsWith('-empty-check'))
    assert.equal(controls.length, 8)
    assert.equal(controls.find(n => n.props.id.includes('-name-')).props.checked, false)
    assert.equal(controls.find(n => n.props.id.includes('-address1-')).props.checked, true)
    assert.equal(controls.find(n => n.props.id.includes('-city-')).props.disabled, true)
  }
  emptySetting.resetEmptyRecordFields('physical')
  assert.deepEqual(Array.from(getEmptyRecordFields(emptySetting.state.config.selectedFields)), ['name', 'address1'])
  assert.deepEqual(Array.from(emptySetting.state.config.ownerFields.emptyRecordFields), ['address1'])
  emptySetting.onCustomFieldMapping('owner', 'address1', 'useCustomText', true)
  assert.deepEqual(Array.from(getEmptyRecordFields(emptySetting.state.config.ownerFields)), [])
  emptySetting.onCustomFieldMapping('owner', 'address1', 'useCustomText', false)
  assert.deepEqual(Array.from(getEmptyRecordFields(emptySetting.state.config.ownerFields)), ['address1'])

  // Exercise both actual exports using each address type's mappings.
  for (const type of ['physical', 'owner']) {
    const mapping = type === 'physical'
      ? { ...defaultMappings, emptyRecordFields: ['address1'] }
      : { name: 'OWNER', address1: 'OWNER_ADDRESS', emptyRecordFields: ['address1'], useCustomText: { country: true }, customText: { country: 'USA' } }
    const records = [
      { attributes: { NAME: 'Name without address', OWNER: 'Owner without address' } },
      { attributes: { NAME: 'Blank street', OWNER: 'Blank street', ADDRESS: '  ', OWNER_ADDRESS: null } },
      { attributes: { NAME: 'Addressed resident', OWNER: 'Addressed owner', ADDRESS: '123 Main', OWNER_ADDRESS: '456 Oak' } }
    ]
    exportWidget.state.labelType = type
    exportWidget.generateCSV(records, mapping)
    const filteredCSV = await csvBlob.text()
    assert.equal(filteredCSV.split('\n').length, 2)
    assert.ok(!filteredCSV.includes('without address'))
    assert.ok(filteredCSV.includes(type === 'physical' ? '123 Main' : '456 Oak'))
    assert.ok(filteredCSV.includes(type === 'physical' ? 'Fixed City' : 'USA'))
    const beforePDF = pdfText.length
    await exportWidget.generatePDF(records, mapping)
    const output = pdfText.slice(beforePDF)
    assert.ok(!output.some(line => line.includes('without address')))
    assert.ok(output.includes(type === 'physical' ? '123 Main' : '456 Oak'))
    assert.ok(exportWidget.state.userMessage.text.includes('1 labels'))
  }
  // All-custom mappings remain empty under the default check, for both export formats.
  exportWidget.generateCSV([{ attributes: {} }], customMappings)
  assert.equal((await csvBlob.text()).split('\n').length, 1)
  const beforeCustomPDF = pdfText.length
  await exportWidget.generatePDF([{ attributes: {} }], customMappings)
  assert.equal(pdfText.length, beforeCustomPDF)
  assert.ok(exportWidget.state.userMessage.text.includes('0 labels'))

  // Selecting-layer attribute queries must return geometry and query parcels spatially.
  const { widget: lakeWidget, queries: parcelQueries } = await makeWidget('features', { distance: 100 })
  const lakeQueries = []
  const lakeGeometry = { type: 'polygon' }
  const lakeLayer = {
    id: 'lakes', objectIdField: 'OBJECTID', fields: [{ name: 'LAKE_NAME', type: 'string' }],
    createQuery: () => ({}), queryFeatureCount: async q => { lakeQueries.push(q); return 1 },
    queryFeatures: async q => {
      lakeQueries.push(q)
      return { features: [{ attributes: { OBJECTID: 9, LAKE_NAME: "O'Brien" }, ...(q.returnGeometry ? { geometry: lakeGeometry } : {}) }] }
    }
  }
  lakeWidget.state.selectionLayer = lakeLayer
  lakeWidget.props.config.selectingAttributeField = 'LAKE_NAME'
  lakeWidget.props.config.selectingAttributeValues = ["O'Brien"]
  lakeWidget.props.config.attributeSelectionField = 'CITY'
  await lakeWidget.resolveAttributeOptions()
  assert.equal(lakeQueries.length, 0, 'Configuration does not preload values')
  await lakeWidget.loadAttributeOptions()
  assert.deepEqual(Array.from(lakeWidget.state.attributeOptions), ["O'Brien"])
  assert.ok(lakeQueries[0].where.includes("LAKE_NAME IN ('O''Brien')"))
  lakeQueries.length = 0
  assert.ok(nodes(lakeWidget.render()).some(n => n.children.includes('Find selecting features by attribute')))
  assert.equal(lakeWidget.getAttributeWhereClause(), null)
  await lakeWidget.selectFeaturesByAttribute(["O'Brien"])
  assert.ok(lakeQueries.every(q => q.where === "LAKE_NAME IN ('O''Brien')"))
  assert.equal(lakeQueries.find(q => q.outFields).returnGeometry, true)
  assert.equal(lakeWidget.state.selectedGeometries.length, 1)
  assert.equal(lakeWidget.state.selectedGeometries[0].buffered, lakeGeometry)
  assert.equal(lakeWidget.state.selectedFeatureCount, 1)
  assert.ok(parcelQueries.every(([, q]) => q.geometry?.buffered === lakeGeometry && q.spatialRelationship === 'intersects' && !q.where))
  // Exports reuse the resolved selection instead of repeating spatial queries.
  const cachedWidget = (await makeWidget('drawing')).widget
  const cachedFeature = { attributes: { OBJECTID: 77, NAME: 'Cached', ADDRESS: '1 Main' } }
  cachedWidget.state.selectedGeometries = [{ type: 'polygon' }]
  cachedWidget.cacheSelectedFeatures(cachedWidget.state.selectedLayer, [cachedFeature])
  const beforeCachedExport = cachedWidget.state.selectedLayer.queryFeatures
  let cachedExportQueries = 0
  cachedWidget.state.selectedLayer.queryFeatures = async query => {
    if (query.geometry) cachedExportQueries++
    return { features: [cachedFeature] }
  }
  await cachedWidget.executeGenerateLabels()
  await cachedWidget.executeGeneratePDFLabels()
  assert.equal(cachedExportQueries, 0)
  cachedWidget.state.selectedLayer.queryFeatures = beforeCachedExport
  lakeWidget.onAttributeValueToggle("O'Brien", false)
  assert.equal(lakeWidget.state.selectedGeometries.length, 0)
  assert.equal(lakeWidget.state.selectedFeatureCount, 0)
  assert.equal(lakeWidget.state.selectedAttributeValues.length, 0)

  // Clearing a selection while its query runs prevents stale results being restored.
  let releaseQuery
  const originalLakeCount = lakeLayer.queryFeatureCount
  lakeLayer.queryFeatureCount = () => new Promise(resolve => { releaseQuery = resolve })
  const pendingLakeQuery = lakeWidget.selectFeaturesByAttribute(["O'Brien"])
  await Promise.resolve()
  lakeWidget.clearSelection()
  releaseQuery(1)
  await pendingLakeQuery
  assert.equal(lakeWidget.state.selectedGeometries.length, 0)
  lakeLayer.queryFeatureCount = originalLakeCount

  // Numeric field values use numeric SQL literals; pagination fallback keeps the filter.
  lakeLayer.fields = [{ name: 'LAKE_ID', type: 'integer' }]
  lakeWidget.props.config.selectingAttributeField = 'LAKE_ID'
  let attempts = 0
  const originalLakeFeatures = lakeLayer.queryFeatures
  lakeLayer.queryFeatures = async q => {
    if (++attempts === 1) throw new Error('Pagination unsupported')
    assert.equal(q.where, 'LAKE_ID IN (7)')
    assert.equal(q.returnGeometry, true)
    return { features: [{ attributes: { OBJECTID: 7 }, geometry: lakeGeometry }] }
  }
  await lakeWidget.selectFeaturesByAttribute(['7'])
  assert.equal(lakeWidget.state.selectedGeometries.length, 1)
  lakeLayer.queryFeatures = originalLakeFeatures
  lakeLayer.fields = [{ name: 'LAKE_NAME', type: 'string' }]

  lakeWidget.clearSelection()
  lakeWidget.state.selectedAttributeValues = ['No match']
  parcelQueries.length = 0
  await lakeWidget.executeGenerateLabels()
  await lakeWidget.executeGeneratePDFLabels()
  assert.equal(parcelQueries.length, 0, 'An unresolved attribute selection must never export all parcels')

  // Settings keep direct-address and selecting-layer field/value configuration separate.
  setting.state.availableLayers = [{ id: 'lakes', layer: lakeLayer }]
  setting.state.config = { ...getSelectionModeUpdates('features', true), useMapWidgetIds: ['map'], selectionLayerId: 'lakes', selectedLayerId: 'addresses', attributeSelectionField: 'CITY', attributeSelectionValues: ['Austin'] }
  await setting.loadSelectingFields()
  assert.equal(setting.state.selectingAvailableFields[0].name, 'LAKE_NAME')
  setting.onAttributeFieldChange({ target: { value: 'LAKE_NAME' } })
  assert.equal(setting.state.config.selectingAttributeField, 'LAKE_NAME')
  assert.equal(setting.state.config.attributeSelectionField, 'CITY')
  await setting.loadUniqueValues()
  assert.deepEqual(Array.from(setting.state.uniqueValues), ["O'Brien"])
  setting.onToggleAllowedValue("O'Brien", true)
  assert.deepEqual(Array.from(setting.state.config.selectingAttributeValues), ["O'Brien"])
  assert.deepEqual(Array.from(setting.state.config.attributeSelectionValues), ['Austin'])
  assert.ok(nodes(setting.render()).some(n => n.props.title === 'Selecting Layer Attribute Settings'))

  // Both workflows query unique values on demand, beyond the old 2,000-value cap.
  for (const mode of ['features', 'attributes']) {
    const { widget: searchWidget } = await makeWidget(mode)
    const requests = []
    const allValues = Array.from({ length: 2155 }, (_, i) => 'Lake ' + String(i).padStart(4, '0'))
    const searchLayer = {
      fields: [{ name: 'LAKE_NAME', type: 'string' }], createQuery: () => ({}),
      queryFeatures: async q => {
        requests.push(q)
        const search = q.where.match(/LIKE '%(.*?)%'/)?.[1]?.replace(/''/g, "'") || ''
        const after = q.where.match(/LAKE_NAME > '(.*?)'/)?.[1]
        const eligible = allValues.filter(v => v.toUpperCase().includes(search) && (!after || v > after))
        return { features: eligible.slice(0, q.num).map(v => ({ attributes: { LAKE_NAME: v } })), exceededTransferLimit: eligible.length > q.num }
      }
    }
    searchWidget.state.selectionLayer = searchLayer
    searchWidget.state.selectedLayer = searchLayer
    searchWidget.props.config.selectingAttributeField = 'LAKE_NAME'
    searchWidget.props.config.attributeSelectionField = 'LAKE_NAME'
    await searchWidget.resolveAttributeOptions()
    assert.equal(requests.length, 0)
    const input = nodes(searchWidget.render()).find(n => n.type === 'input' && n.props.type === 'text')
    assert.ok(input, 'Search input remains visible before any values are loaded')
    input.props.onFocus()
    await new Promise(setImmediate)
    assert.equal(searchWidget.state.attributeOptions.length, 50)
    assert.equal(requests[0].num, 50)
    assert.equal(requests[0].returnDistinctValues, true)
    assert.equal(requests[0].returnGeometry, false)
    // Scroll the actual rendered list, then finish paging all values.
    const list = nodes(searchWidget.render()).find(n => n.props.onScroll)
    list.props.onScroll({ currentTarget: { scrollHeight: 1000, scrollTop: 780, clientHeight: 220 } })
    await new Promise(setImmediate)
    assert.equal(searchWidget.state.attributeOptions.length, 100)
    assert.ok(requests[1].where.includes("LAKE_NAME > 'Lake 0049'"))
    while (searchWidget.state.attributeOptionsHasMore) await searchWidget.loadAttributeOptions()
    assert.equal(searchWidget.state.attributeOptions.length, 2155)
    assert.equal(new Set(searchWidget.state.attributeOptions).size, 2155)
    searchWidget.state.selectedAttributeValues = ['Lake 0001']
    input.props.onChange({ target: { value: '2154' } })
    input.props.onChange({ target: { value: '2153' } })
    const beforeSearch = requests.length
    await new Promise(resolve => setTimeout(resolve, 300))
    assert.equal(requests.length, beforeSearch + 1, 'Typing is debounced')
    assert.ok(requests.at(-1).where.includes("UPPER(LAKE_NAME) LIKE '%2153%'"))
    assert.deepEqual(Array.from(searchWidget.state.attributeOptions), ['Lake 2153'])
    assert.deepEqual(Array.from(searchWidget.state.selectedAttributeValues), ['Lake 0001'])
    input.props.onChange({ target: { value: 'no-match' } })
    await new Promise(resolve => setTimeout(resolve, 300))
    assert.equal(searchWidget.state.attributeOptions.length, 0)
    assert.ok(nodes(searchWidget.render()).some(n => n.type === 'input' && n.props.type === 'text'))

    // Loading errors leave the search usable, with a retry on the same page.
    searchLayer.queryFeatures = async () => { throw new Error('Network unavailable') }
    searchWidget.state.attributeFilter = ''
    await searchWidget.resolveAttributeOptions()
    assert.ok(searchWidget.state.attributeOptionsError)
    assert.equal(searchWidget.state.attributeOptionsLoading, false)
    searchLayer.queryFeatures = async q => {
      assert.ok(q.where.includes("LAKE_NAME IN ('Lake 2154')"))
      return { features: [{ attributes: { LAKE_NAME: 'Lake 2154' } }] }
    }
    searchWidget.props.config.selectingAttributeValues = ['Lake 2154']
    searchWidget.props.config.attributeSelectionValues = ['Lake 2154']
    await searchWidget.loadAttributeOptions()
    assert.equal(searchWidget.state.attributeOptionsError, '')
    assert.deepEqual(Array.from(searchWidget.state.attributeOptions), ['Lake 2154'])
    searchWidget.props.config.selectingAttributeValues = []
    searchWidget.props.config.attributeSelectionValues = []

    // An older in-flight response must not overwrite a later search.
    let releaseOld
    searchLayer.queryFeatures = q => new Promise(resolve => { releaseOld = resolve })
    searchWidget.state.attributeFilter = 'old'
    const oldRequest = searchWidget.resolveAttributeOptions()
    await new Promise(setImmediate)
    searchLayer.queryFeatures = async () => ({ features: [{ attributes: { LAKE_NAME: 'New value' } }] })
    searchWidget.searchAttributeOptions('new')
    await new Promise(resolve => setTimeout(resolve, 300))
    releaseOld({ features: [{ attributes: { LAKE_NAME: 'Old value' } }] })
    await oldRequest
    assert.deepEqual(Array.from(searchWidget.state.attributeOptions), ['New value'])
    assert.equal(searchWidget.state.attributeOptionsLoading, false)
  }
  console.log('Regression checks passed: selection modes, selecting-layer attribute queries and buffers, settings isolation, paged server-side value search, stale response handling, export guards, and configurable empty-record checks for physical/owner CSV/PDF output.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
