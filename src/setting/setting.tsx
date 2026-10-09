import { AllWidgetSettingProps } from 'jimu-for-builder'
import { MapWidgetSelector, SettingSection, SettingRow } from 'jimu-ui/advanced/setting-components'
import { TextInput, Label, Switch, Select, Option, NumericInput, Button } from 'jimu-ui'
import { React, Immutable, DataSourceManager, getAppStore } from 'jimu-core'
import { MapViewManager } from 'jimu-arcgis'
import { getSelectionMode, getSelectionModeUpdates, ADDRESS_FIELDS, AddressField, FieldMappings, usesCustomAddressText, getCustomAddressText, getEmptyRecordFields } from '../config'

interface Config {
    widgetTitle?: string // Custom title for the widget header
    sortField?: string // Field to use for sorting results
    sortCheckboxLabel?: string // Custom label for the sort checkbox
    useMapWidgetIds?: string[] | any // Allow both regular array and ImmutableArray
    selectedLayerId?: string
    ownerLayerId?: string // Separate layer for owner addresses
    selectionLayerId?: string
    selectedFields?: FieldMappings
    // Owner address fields (same structure as physical)
    ownerFields?: FieldMappings
    // Address type configuration
    enabledAddressTypes?: {
        physical?: boolean
        owner?: boolean
    }
    defaultAddressType?: 'physical' | 'owner'
    enableGeometrySelection?: boolean
    selectionMethod?: 'click' | 'draw' | 'both'
    bufferDistance?: number
    bufferUnit?: string
    // Select by Attribute
    enableAttributeSelection?: boolean
    attributeSelectionField?: string
    attributeSelectionValues?: string[]
    selectingAttributeField?: string
    selectingAttributeValues?: string[]
    selectingAttributeLabel?: string
    attributeSelectionLabel?: string
}

interface State {
    config: Config
    availableLayers: any[]
    availableFields: any[]
    selectingAvailableFields: any[]
    ownerAvailableFields: any[] // Fields for owner layer
    selectedLayer: any
    ownerSelectedLayer: any // Selected owner layer
    isLoadingLayers: boolean
    layerLoadError: string | null
    // Unique values for the attribute selection field
    uniqueValues: any[]
    isLoadingValues: boolean
    valuesError: string | null
    valueFilter: string // Text filter for the unique-values checkbox list
}

export default class Setting extends React.PureComponent<AllWidgetSettingProps<Config>, State> {
    private mapViewManager: any

    constructor(props: AllWidgetSettingProps<Config>) {
        super(props)
        this.state = {
            config: props.config || {
                selectedFields: {
                    name: '',
                    nameCustomText: '',
                    useCustomName: false,
                    address1: '',
                    address2: '',
                    city: '',
                    state: '',
                    zip: ''
                },
                // Initialize owner address fields
                ownerFields: {
                    name: '',
                    nameCustomText: '',
                    useCustomName: false,
                    address1: '',
                    address2: '',
                    city: '',
                    state: '',
                    zip: ''
                },
                enabledAddressTypes: {
                    physical: true,
                    owner: true
                },
                defaultAddressType: 'physical',
                enableGeometrySelection: false,
                selectionMethod: 'click',
                bufferDistance: 0,
                bufferUnit: 'feet'
            },
            availableLayers: [],
            availableFields: [],
            selectingAvailableFields: [],
            ownerAvailableFields: [],
            selectedLayer: null,
            ownerSelectedLayer: null,
            isLoadingLayers: false,
            layerLoadError: null,
            uniqueValues: [],
            isLoadingValues: false,
            valuesError: null,
            valueFilter: ''
        }
    }

    componentDidMount() {
        // Give maps more time to initialize when there are multiple maps
        setTimeout(() => {
            this.loadLayersFromMap()
        }, 2000) // First try after 2s

        setTimeout(() => {
            this.loadLayersFromMap()
        }, 5000) // Second try after 5s

        setTimeout(() => {
            this.loadLayersFromMap()
        }, 10000) // Third try after 10s
    }

    componentDidUpdate(prevProps: AllWidgetSettingProps<Config>) {
        if (prevProps.config?.useMapWidgetIds !== this.props.config?.useMapWidgetIds) {
            setTimeout(() => {
                this.loadLayersFromMap()
            }, 1000)
        }
    }

    waitForMapView = (mapWidgetId: string, timeout: number): Promise<any> => {
        return new Promise((resolve) => {
            const startTime = Date.now()
            let attempts = 0

            const checkMapView = () => {
                attempts++
                console.log(`Attempt ${attempts}: Checking for map view...`)

                // Check if we've exceeded timeout
                if (Date.now() - startTime > timeout) {
                    console.error('Timeout waiting for map view')
                    resolve(null)
                    return
                }

                // Try multiple approaches to get map view
                let jimuMapView = null

                // Approach 1: Direct from MapViewManager with exact ID
                try {
                    jimuMapView = MapViewManager.getInstance().getJimuMapViewById(mapWidgetId)
                    if (jimuMapView?.view?.ready) {
                        console.log('Found via MapViewManager with exact ID!')
                        resolve(jimuMapView)
                        return
                    }
                } catch (error) {
                    console.log('MapViewManager direct lookup error:', error)
                }

                // Approach 2: Check all available map views
                try {
                    const allMapViews = MapViewManager.getInstance().getAllJimuMapViews()
                    const availableMapViewIds = Object.keys(allMapViews)
                    console.log('All available map views:', availableMapViewIds)

                    // Try exact match first
                    if (allMapViews[mapWidgetId]) {
                        jimuMapView = allMapViews[mapWidgetId]
                        if (jimuMapView?.view?.ready) {
                            console.log('Found exact match in all map views!')
                            resolve(jimuMapView)
                            return
                        }
                    }

                    // Try to find a map view that's actually ready
                    for (const viewId of availableMapViewIds) {
                        const mapView = allMapViews[viewId]
                        if (mapView?.view?.ready) {
                            console.log(`Found ready map view: ${viewId}`)
                            jimuMapView = mapView

                            // If this matches our target ID, great!
                            if (viewId === mapWidgetId) {
                                console.log('This is our target map!')
                                resolve(jimuMapView)
                                return
                            }
                        }
                    }

                    // If we found a ready map view but it's not our target, 
                    // and we're past 10 seconds, use it anyway
                    if (jimuMapView && Date.now() - startTime > 10000) {
                        console.log('Using available ready map view after 10s wait')
                        resolve(jimuMapView)
                        return
                    }

                } catch (error) {
                    console.log('getAllJimuMapViews error:', error)
                }

                // Approach 3: From app store widgets state
                try {
                    const appState = getAppStore().getState()
                    const mapWidgetState = appState?.widgetsState?.[mapWidgetId]
                    if (mapWidgetState?.jimuMapView?.view?.ready) {
                        jimuMapView = mapWidgetState.jimuMapView
                        console.log('Found via app store!')
                        resolve(jimuMapView)
                        return
                    }
                } catch (error) {
                    console.log('App store error:', error)
                }

                // If we have a map view but it's not ready yet, keep waiting
                if (jimuMapView && !jimuMapView.view?.ready) {
                    console.log('Map view exists but not ready yet...')
                } else {
                    console.log('Still waiting for map view...')
                }

                // Check again after delay
                setTimeout(checkMapView, 2000) // Check every 2 seconds
            }

            checkMapView()
        })
    }

    waitForMapLoad = (jimuMapView: any, timeout: number): Promise<void> => {
        return new Promise((resolve) => {
            const startTime = Date.now()

            const checkMapLoad = () => {
                // Check timeout
                if (Date.now() - startTime > timeout) {
                    console.error('Timeout waiting for map to load')
                    resolve()
                    return
                }

                // Check if map and view are ready
                if (jimuMapView?.view?.map && jimuMapView.view.ready) {
                    console.log('Map is ready!')
                    resolve()
                } else {
                    console.log('Waiting for map to load...')
                    setTimeout(checkMapLoad, 500)
                }
            }

            checkMapLoad()
        })
    }

    loadLayersFromMap = async () => {
        const { useMapWidgetIds } = this.props.config || {}
        console.log('Loading layers from map...', useMapWidgetIds)

        // Handle both regular array and ImmutableArray
        const mapWidgetIdsArray = Array.isArray(useMapWidgetIds) ? useMapWidgetIds :
            useMapWidgetIds?.asMutable ? useMapWidgetIds.asMutable() : []

        if (!mapWidgetIdsArray || mapWidgetIdsArray.length === 0) {
            console.log('No map widget IDs configured')
            return
        }

        this.setState({
            isLoadingLayers: true,
            layerLoadError: null
        })

        try {
            const mapWidgetId = mapWidgetIdsArray[0]
            console.log('Map widget ID:', mapWidgetId)

            // Use Promise-based approach to wait for map view
            const jimuMapView = await this.waitForMapView(mapWidgetId, 30000) // 30 second timeout

            if (!jimuMapView) {
                console.error('Failed to get map view after 30 seconds')
                this.setState({
                    isLoadingLayers: false,
                    layerLoadError: 'Could not connect to the selected map. The map may still be loading. Please wait and try again.',
                    availableLayers: []
                })
                return
            }

            console.log('Found jimuMapView:', jimuMapView)

            // Wait for map to be fully loaded
            await this.waitForMapLoad(jimuMapView, 15000) // 15 second timeout

            console.log('Map available, loading layers...')

            // Get all layers from the map
            const allLayers = jimuMapView.view.map.allLayers || jimuMapView.view.map.layers
            console.log('All layers:', allLayers)

            if (!allLayers) {
                console.log('No layers found in map')
                this.setState({
                    isLoadingLayers: false,
                    layerLoadError: 'No layers found in the selected map.',
                    availableLayers: []
                })
                return
            }

            // Convert to array and filter for feature layers
            const layerArray = allLayers.toArray ? allLayers.toArray() : Array.from(allLayers)
            console.log(`Processing ${layerArray.length} layers...`)

            const featureLayers = layerArray
                .filter((layer: any, index: number) => {
                    if (index % 50 === 0) console.log(`Processing layer ${index + 1}/${layerArray.length}`)
                    return layer.type === 'feature' || layer.declaredClass?.includes('FeatureLayer')
                })
                .map((layer: any) => ({
                    id: layer.id,
                    title: layer.title || layer.name || `Layer ${layer.id}`,
                    layer: layer
                }))

            console.log(`Found ${featureLayers.length} feature layers out of ${layerArray.length} total layers`)

            this.setState({
                availableLayers: featureLayers,
                isLoadingLayers: false,
                layerLoadError: null
            }, this.loadSelectingFields)

            // If we have a selected layer, load its fields
            if (this.props.config?.selectedLayerId) {
                const selectedLayer = featureLayers.find(l => l.id === this.props.config.selectedLayerId)
                if (selectedLayer) {
                    this.loadFieldsForLayer(selectedLayer, 'physical')
                }
            }

            // If we have a selected owner layer, load its fields
            if (this.props.config?.ownerLayerId) {
                const ownerLayer = featureLayers.find(l => l.id === this.props.config.ownerLayerId)
                if (ownerLayer) {
                    this.loadFieldsForLayer(ownerLayer, 'owner')
                }
            }

        } catch (error) {
            console.error('Error loading layers from map:', error)
            this.setState({
                isLoadingLayers: false,
                layerLoadError: `Error: ${error.message || 'Unknown error occurred while loading layers'}`,
                availableLayers: []
            })
        }
    }

    loadFieldsForLayer = async (layer: any, layerType: 'physical' | 'owner' = 'physical') => {
        console.log(`Loading fields for ${layerType} layer:`, layer)

        try {
            let fields = []

            // Try multiple approaches to get fields
            if (layer.layer.fields) {
                fields = layer.layer.fields
            } else if (layer.layer.getSchema) {
                const schema = await layer.layer.getSchema()
                fields = schema?.fields || []
            } else if (layer.layer.loaded) {
                fields = layer.layer.fields || []
            } else {
                // Load the layer first
                await layer.layer.load()
                fields = layer.layer.fields || []
            }

            console.log(`${layerType} fields found:`, fields)

            if (layerType === 'physical') {
                this.setState({
                    availableFields: fields,
                    selectedLayer: layer
                })
            } else {
                this.setState({
                    ownerAvailableFields: fields,
                    ownerSelectedLayer: layer
                })
            }

        } catch (error) {
            console.error(`Error loading fields for ${layerType} layer:`, error)
            if (layerType === 'physical') {
                this.setState({ availableFields: [] })
            } else {
                this.setState({ ownerAvailableFields: [] })
            }
        }
    }

    onMapWidgetSelected = (useMapWidgetIds: string[]) => {
        console.log('Map widget selected:', useMapWidgetIds)
        // Convert to ImmutableArray for Jimu compatibility
        const immutableIds = Immutable(useMapWidgetIds)
        this.updateConfig({ useMapWidgetIds: immutableIds })

        // Clear previous selections
        this.setState({
            availableLayers: [],
            availableFields: [],
            ownerAvailableFields: [],
            selectedLayer: null,
            ownerSelectedLayer: null,
            isLoadingLayers: false,
            layerLoadError: null
        })

        // Load layers after a brief delay
        setTimeout(() => {
            this.loadLayersFromMap()
        }, 1000)
    }

    onLayerChange = async (evt: React.ChangeEvent<HTMLSelectElement>) => {
        const layerId = evt.target.value
        console.log('Physical layer changed to:', layerId)

        this.updateConfig(this.state.config.selectionLayerId
            ? { selectedLayerId: layerId }
            : { selectedLayerId: layerId, selectingAttributeField: '', selectingAttributeValues: [] }, this.loadSelectingFields)

        if (layerId) {
            const layer = this.state.availableLayers.find(l => l.id === layerId)
            if (layer) {
                await this.loadFieldsForLayer(layer, 'physical')
            }
        } else {
            this.setState({ availableFields: [], selectedLayer: null })
        }
    }

    onOwnerLayerChange = async (evt: React.ChangeEvent<HTMLSelectElement>) => {
        const layerId = evt.target.value
        console.log('Owner layer changed to:', layerId)

        this.updateConfig({ ownerLayerId: layerId })

        if (layerId) {
            const layer = this.state.availableLayers.find(l => l.id === layerId)
            if (layer) {
                await this.loadFieldsForLayer(layer, 'owner')
            }
        } else {
            this.setState({ ownerAvailableFields: [], ownerSelectedLayer: null })
        }
    }

    loadSelectingFields = async () => {
        const id = this.state.config.selectionLayerId || this.state.config.selectedLayerId
        const layer = this.state.availableLayers.find(l => l.id === id)?.layer
        if (!layer) { this.setState({ selectingAvailableFields: [] }); return }
        try {
            await layer.load?.()
            if (id === (this.state.config.selectionLayerId || this.state.config.selectedLayerId)) {
                this.setState({ selectingAvailableFields: layer.fields || [] })
            }
        } catch { this.setState({ selectingAvailableFields: [] }) }
    }

    isSelectingAttributeConfig = () => getSelectionMode(this.state.config) === 'features'

    onSelectionLayerChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        const layerId = evt.target.value
        this.updateConfig({ selectionLayerId: layerId, selectingAttributeField: '', selectingAttributeValues: [] }, this.loadSelectingFields)
        this.setState({ uniqueValues: [], valueFilter: '', valuesError: null })
    }

    // Physical address field mapping
    onPhysicalFieldMapping = (labelField: string, dataField: string | boolean) => {
        const currentFields = this.state.config.selectedFields || {
            name: '', nameCustomText: '', useCustomName: false, address1: '', address2: '', city: '', state: '', zip: ''
        }

        this.updateConfig({
            selectedFields: {
                ...currentFields,
                [labelField]: dataField
            }
        })
    }

    // Owner address field mapping
    onOwnerFieldMapping = (labelField: string, dataField: string | boolean) => {
        const currentFields = this.state.config.ownerFields || {
            name: '', nameCustomText: '', useCustomName: false, address1: '', address2: '', city: '', state: '', zip: ''
        }

        this.updateConfig({
            ownerFields: {
                ...currentFields,
                [labelField]: dataField
            }
        })
    }

    onFeatureSelectionToggle = (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => {
        this.updateConfig(getSelectionModeUpdates('features', checked), this.loadSelectingFields)
        this.setState({ uniqueValues: [], valueFilter: '', valuesError: null })
    }

    onDrawingSelectionToggle = (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => {
        this.updateConfig(getSelectionModeUpdates('drawing', checked))
    }

    onAttributeSelectionToggle = (event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => {
        this.updateConfig(getSelectionModeUpdates('attributes', checked))
        this.setState({ uniqueValues: [], valueFilter: '', valuesError: null })
    }

    // Change the field used for attribute selection. Reset any previously
    // curated values and cached unique values, since they belong to the old field.
    onAttributeFieldChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        const field = evt.target.value
        this.updateConfig(this.isSelectingAttributeConfig()
            ? { selectingAttributeField: field, selectingAttributeValues: [] }
            : { attributeSelectionField: field, attributeSelectionValues: [] })
        this.setState({ uniqueValues: [], valuesError: null, valueFilter: '' })
    }

    // Query the physical layer for the distinct values of the configured field
    // so the admin can curate which values are exposed in the runtime widget.
    loadUniqueValues = async () => {
        const selecting = this.isSelectingAttributeConfig()
        const field = selecting ? this.state.config.selectingAttributeField : this.state.config.attributeSelectionField
        const layerWrapper = selecting
            ? this.state.availableLayers.find(l => l.id === (this.state.config.selectionLayerId || this.state.config.selectedLayerId))
            : this.state.selectedLayer

        if (!field) {
            this.setState({ valuesError: 'Select a field first.' })
            return
        }
        if (!layerWrapper?.layer) {
            this.setState({ valuesError: 'The query layer is not loaded yet. Select the layer above first.' })
            return
        }

        this.setState({ isLoadingValues: true, valuesError: null })

        try {
            const layer = layerWrapper.layer
            await layer.load?.()
            const query = layer.createQuery()
            query.where = '1=1'
            query.outFields = [field]
            query.returnDistinctValues = true
            query.orderByFields = [field]
            query.returnGeometry = false
            query.num = 2000

            const result = await layer.queryFeatures(query)
            const values = (result.features || [])
                .map((f: any) => f.attributes[field])
                .filter((v: any) => v !== null && v !== undefined && `${v}`.trim() !== '')

            this.setState({ uniqueValues: values, isLoadingValues: false })
        } catch (error) {
            console.error('Error loading unique values:', error)
            this.setState({ isLoadingValues: false, valuesError: 'Unable to load values from the layer.' })
        }
    }

    // Toggle a value in the curated allowed-values list
    onToggleAllowedValue = (value: string, checked: boolean) => {
        const raw = this.isSelectingAttributeConfig() ? this.state.config.selectingAttributeValues : this.state.config.attributeSelectionValues
        const current: string[] = Array.isArray(raw) ? raw :
            (raw as any)?.asMutable ? (raw as any).asMutable() : []
        const next = checked
            ? [...current, value]
            : current.filter(v => v !== value)
        this.updateConfig(this.isSelectingAttributeConfig() ? { selectingAttributeValues: next } : { attributeSelectionValues: next })
    }

    onAddressTypeToggle = (addressType: 'physical' | 'owner', enabled: boolean) => {
        const currentTypes = this.state.config.enabledAddressTypes || { physical: true, owner: true }
        this.updateConfig({
            enabledAddressTypes: {
                ...currentTypes,
                [addressType]: enabled
            }
        })
    }

    onDefaultAddressTypeChange = (evt: React.ChangeEvent<HTMLSelectElement>) => {
        this.updateConfig({ defaultAddressType: evt.target.value as 'physical' | 'owner' })
    }

    updateConfig = (updates: Partial<Config>, onComplete?: () => void) => {
        const newConfig = {
            ...this.state.config,
            ...updates
        }
        this.setState({ config: newConfig }, onComplete)
        this.props.onSettingChange({
            id: this.props.id,
            config: newConfig
        })
    }

    onCustomFieldMapping = (addressType: 'physical' | 'owner', field: AddressField, property: 'customText' | 'useCustomText', value: string | boolean) => {
        const configKey = addressType === 'physical' ? 'selectedFields' : 'ownerFields'
        const fields = this.state.config[configKey] || {}
        this.updateConfig({
            [configKey]: { ...fields, [property]: { ...fields[property], [field]: value } }
        })
    }

    onEmptyRecordFieldToggle = (addressType: 'physical' | 'owner', field: AddressField, checked: boolean) => {
        const key = addressType === 'physical' ? 'selectedFields' : 'ownerFields'
        const fields = this.state.config[key] || {}
        const current = getEmptyRecordFields(fields)
        const selected = checked ? Array.from(new Set([...current, field])) : current.filter(value => value !== field)
        this.updateConfig({ [key]: { ...fields, emptyRecordFields: selected } })
    }

    resetEmptyRecordFields = (addressType: 'physical' | 'owner') => {
        const key = addressType === 'physical' ? 'selectedFields' : 'ownerFields'
        const fields = { ...this.state.config[key] }
        delete fields.emptyRecordFields
        this.updateConfig({ [key]: fields })
    }

    renderFieldMappingSection = (addressType: 'physical' | 'owner') => {
        const physical = addressType === 'physical'
        const fields = (physical ? this.state.config.selectedFields : this.state.config.ownerFields) || {}
        const emptyRecordFields = getEmptyRecordFields(fields)
        const availableFields = physical ? this.state.availableFields : this.state.ownerAvailableFields
        const onFieldMapping = physical ? this.onPhysicalFieldMapping : this.onOwnerFieldMapping
        const labels: Record<AddressField, string> = {
            name: 'Name', address1: 'Address line 1', address2: 'Address line 2',
            city: 'City', state: 'State', zip: 'Postal / ZIP code', country: 'Country', company: 'Company'
        }
        return (
            <div style={{ marginBottom: '20px', padding: '15px', border: physical ? '1px solid #007ac3' : '1px solid #28a745', borderRadius: '5px' }}>
                <div style={{ marginBottom: '10px', fontWeight: 'bold', color: physical ? '#007ac3' : '#28a745', fontSize: '14px' }}>
                    {physical ? 'Physical Mailing Address Fields' : 'Owner Address Fields'}
                </div>
                <div style={{ fontSize: '12px', color: '#6c757d', marginBottom: '15px' }}>
                    Choose a layer field or custom text for each address component.
                </div>
                <div className="field-mapping">
                    {ADDRESS_FIELDS.map(field => {
                        const inputId = this.props.id + '-' + addressType + '-' + field + '-custom'
                        return (
                            <SettingRow key={addressType + '-' + field}>
                                <Label>{labels[field]}:</Label>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <input
                                            type="checkbox"
                                            checked={usesCustomAddressText(fields, field)}
                                            onChange={evt => this.onCustomFieldMapping(addressType, field, 'useCustomText', evt.target.checked)}
                                            id={inputId}
                                        />
                                        <label htmlFor={inputId} style={{ fontSize: '12px' }}>Use custom text instead of field</label>
                                    </div>
                                    {usesCustomAddressText(fields, field) ? (
                                        <TextInput
                                            placeholder={'Enter custom text for ' + labels[field].toLowerCase()}
                                            aria-label={labels[field] + ' custom text'}
                                            value={getCustomAddressText(fields, field)}
                                            onChange={evt => this.onCustomFieldMapping(addressType, field, 'customText', evt.target.value)}
                                            style={{ maxWidth: '100%', boxSizing: 'border-box' }}
                                        />
                                    ) : (
                                        <Select
                                            placeholder={'Select field for ' + labels[field].toLowerCase()}
                                            aria-label={labels[field] + ' field'}
                                            value={fields[field] || ''}
                                            onChange={evt => onFieldMapping(field, evt.target.value)}
                                        >
                                            <Option value="">-- Select Field --</Option>
                                            {availableFields.map((available: any) => (
                                                <Option key={available.name} value={available.name}>{available.alias || available.name}</Option>
                                            ))}
                                        </Select>
                                    )}
                                </div>
                            </SettingRow>
                        )
                    })}
                </div>
                <div style={{ marginTop: '16px', borderTop: '1px solid #dee2e6', paddingTop: '12px' }}>
                    <Label>Fields to check for empty records</Label>
                    <p style={{ fontSize: '12px', marginBottom: '8px' }}>
                        When Remove empty records is enabled, a record is removed if every checked field is empty.
                        By default, all mapped fields except custom text fields are checked.
                        Check only Address line 1 to remove records without a street address, even if they have a name.
                    </p>
                    {ADDRESS_FIELDS.map(field => {
                        const eligible = !!fields[field] && !usesCustomAddressText(fields, field)
                        const id = this.props.id + '-' + addressType + '-' + field + '-empty-check'
                        return (
                            <div key={id} style={{ marginBottom: '6px' }}>
                                <input type="checkbox" id={id} aria-label={labels[field] + ' empty-record check'}
                                    checked={emptyRecordFields.indexOf(field) !== -1} disabled={!eligible}
                                    onChange={evt => this.onEmptyRecordFieldToggle(addressType, field, evt.target.checked)} />
                                <label htmlFor={id} style={{ marginLeft: '8px', fontSize: '12px' }}>
                                    {labels[field]}{usesCustomAddressText(fields, field) ? ' (custom text excluded)' : !fields[field] ? ' (no field mapped)' : ''}
                                </label>
                            </div>
                        )
                    })}
                    {!emptyRecordFields.length && <p style={{ fontSize: '12px' }}>
                        No fields are checked. All records will be treated as empty when Remove empty records is enabled.
                    </p>}
                    <Button size="sm" onClick={() => this.resetEmptyRecordFields(addressType)}
                        disabled={fields.emptyRecordFields === undefined}>Use default fields</Button>
                </div>
            </div>
        )
    }

    renderPhysicalFieldMappingSection = () => this.renderFieldMappingSection('physical')

    renderOwnerFieldMappingSection = () => this.renderFieldMappingSection('owner')

    render() {
        const { config, availableLayers, availableFields, ownerAvailableFields, isLoadingLayers, layerLoadError } = this.state
        const {
            useMapWidgetIds = [],
            selectedLayerId = '',
            ownerLayerId = '',
            selectionLayerId = '',
            enabledAddressTypes = { physical: true, owner: true },
            defaultAddressType = 'physical',
            attributeSelectionField = '',
            attributeSelectionValues = [],
            attributeSelectionLabel = ''
        } = config

        const selectionMode = getSelectionMode(config)
        const enableGeometrySelection = selectionMode === 'features' || selectionMode === 'drawing'
        const enableAttributeSelection = selectionMode === 'attributes'

        const selectingAttributes = selectionMode === 'features'
        const queryField = selectingAttributes ? this.state.config.selectingAttributeField || '' : attributeSelectionField
        const queryValues = selectingAttributes ? this.state.config.selectingAttributeValues || [] : attributeSelectionValues
        const queryLabel = selectingAttributes ? this.state.config.selectingAttributeLabel || '' : attributeSelectionLabel
        const queryLayerId = selectingAttributes ? selectionLayerId || selectedLayerId : selectedLayerId
        const queryFields = selectingAttributes ? this.state.selectingAvailableFields : availableFields

        // Handle ImmutableArray for the curated attribute values
        const allowedValuesArray: string[] = Array.isArray(queryValues) ? queryValues :
            (queryValues as any)?.asMutable ? (queryValues as any).asMutable() : []

        // Handle both regular array and ImmutableArray for useMapWidgetIds
        const mapWidgetIdsArray = Array.isArray(useMapWidgetIds) ? useMapWidgetIds :
            useMapWidgetIds?.asMutable ? useMapWidgetIds.asMutable() : []

        return (
            <div className="widget-setting-mailing-labels">
                <SettingSection title="Widget Title">
                    <SettingRow>
                        <Label>Widget Header Text:</Label>
                        <TextInput
                            placeholder="Enter widget title"
                            value={config.widgetTitle || 'Mailing Labels'}
                            onChange={(evt) => this.updateConfig({ widgetTitle: evt.target.value })}
                            style={{ width: '100%' }}
                        />
                    </SettingRow>
                </SettingSection>

                <SettingSection title="Sort Configuration">
                    <div style={{ marginBottom: '15px', padding: '10px', borderRadius: '5px', border: '1px solid #dee2e6' }}>
                        <p style={{ margin: '0', fontSize: '12px', color: '#495057' }}>
                            Select a field to use for sorting exported data alphabetically (A-Z). Users can enable/disable sorting in the widget.
                        </p>
                    </div>
                    <SettingRow>
                        <Label>Sort Field:</Label>
                        <Select
                            placeholder="Select field for sorting..."
                            value={config.sortField || ''}
                            onChange={(evt) => this.updateConfig({ sortField: evt.target.value })}
                        >
                            <Option value="">-- No Sort Field --</Option>
                            {/* Use physical layer fields if available, otherwise owner layer fields */}
                            {(availableFields.length > 0 ? availableFields : ownerAvailableFields).map((field: any) => (
                                <Option key={field.name} value={field.name}>
                                    {field.alias || field.name}
                                </Option>
                            ))}
                        </Select>
                    </SettingRow>
                    {availableFields.length === 0 && ownerAvailableFields.length === 0 && (
                        <SettingRow>
                            <div style={{ fontSize: '11px', color: '#6c757d', fontStyle: 'italic' }}>
                                Configure a data layer first to see available sort fields.
                            </div>
                        </SettingRow>
                    )}
                    <SettingRow>
                        <Label>Custom Checkbox Label (optional):</Label>
                        <TextInput
                            placeholder="e.g., Sort alphabetically by owner"
                            value={config.sortCheckboxLabel || ''}
                            onChange={(evt) => this.updateConfig({ sortCheckboxLabel: evt.target.value })}
                            style={{ width: '100%' }}
                        />
                    </SettingRow>
                    <SettingRow>
                        <div style={{ fontSize: '11px', color: '#6c757d' }}>
                            Leave blank to use default: "Sort A-Z by [field name]"
                        </div>
                    </SettingRow>
                </SettingSection>

                <SettingSection title="Map Configuration">
                    <SettingRow>
                        <Label>Select Map Widget:</Label>
                        <MapWidgetSelector
                            onSelect={this.onMapWidgetSelected}
                            useMapWidgetIds={mapWidgetIdsArray}
                        />
                    </SettingRow>

                    {/* Show loading status */}
                    {mapWidgetIdsArray.length > 0 && isLoadingLayers && (
                        <SettingRow>
                            <div style={{
                                padding: '10px',
                                background: '#e7f3ff',
                                borderRadius: '4px',
                                color: '#0066cc',
                                fontSize: '12px'
                            }}>
                                ⏳ Connecting to map widget... This may take up to 30 seconds for maps with many layers.
                            </div>
                        </SettingRow>
                    )}

                    {/* Show error status */}
                    {layerLoadError && (
                        <SettingRow>
                            <div style={{
                                padding: '10px',
                                background: '#ffe7e7',
                                borderRadius: '4px',
                                color: '#cc0000',
                                fontSize: '12px',
                                marginBottom: '8px'
                            }}>
                                ⚠️ {layerLoadError}
                            </div>
                            <Button
                                onClick={() => {
                                    this.setState({ layerLoadError: null })
                                    this.loadLayersFromMap()
                                }}
                                size="sm"
                                type="primary"
                            >
                                Retry Connection
                            </Button>
                        </SettingRow>
                    )}
                </SettingSection>

                {mapWidgetIdsArray.length > 0 && !isLoadingLayers && (
                    <>
                        {/* 1. Address Type Configuration */}
                        <SettingSection title="Address Type Configuration">
                            <div style={{ marginBottom: '15px', padding: '15px', borderRadius: '5px', border: '1px solid #dee2e6' }}>
                                <p style={{ margin: '0 0 10px 0', fontWeight: 'bold', color: '#495057' }}>
                                    ⚙️ Choose which address types to make available to end users:
                                </p>
                                <p style={{ margin: '0', fontSize: '12px', color: '#6c757d' }}>
                                    Configure which address types users can select when generating mailing labels.
                                </p>
                            </div>

                            <SettingRow>
                                <Label>Available Address Types:</Label>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Switch
                                            checked={config.enabledAddressTypes?.physical !== false}
                                            onChange={(evt, checked) => this.onAddressTypeToggle('physical', checked)}
                                        />
                                        <Label style={{ margin: 0 }}>📮 Physical Mailing Address</Label>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Switch
                                            checked={config.enabledAddressTypes?.owner === true}
                                            onChange={(evt, checked) => this.onAddressTypeToggle('owner', checked)}
                                        />
                                        <Label style={{ margin: 0 }}>🏠 Owner Address</Label>
                                    </div>
                                </div>
                            </SettingRow>

                            {(config.enabledAddressTypes?.physical !== false && config.enabledAddressTypes?.owner === true) && (
                                <SettingRow>
                                    <Label>Default Address Type:</Label>
                                    <Select
                                        value={config.defaultAddressType || 'physical'}
                                        onChange={this.onDefaultAddressTypeChange}
                                    >
                                        <Option value="physical">📮 Physical Mailing Address</Option>
                                        <Option value="owner">🏠 Owner Address</Option>
                                    </Select>
                                </SettingRow>
                            )}
                        </SettingSection>

                        {/* 2. Physical Address Data Layer */}
                        {config.enabledAddressTypes?.physical !== false && (
                            <SettingSection title="Physical Address Data Layer">
                                <div style={{ marginBottom: '15px', padding: '10px', borderRadius: '5px', border: '1px solid #007ac3' }}>
                                    <p style={{ margin: '0', fontSize: '12px', color: '#495057' }}>
                                        📮 Select the layer containing <strong>physical mailing address</strong> data (where mail should be delivered).
                                    </p>
                                </div>
                                <SettingRow>
                                    <Label>Physical Address Layer:</Label>
                                    <Select
                                        placeholder="Select a layer..."
                                        value={selectedLayerId}
                                        onChange={this.onLayerChange}
                                    >
                                        <Option value="">-- Select Layer --</Option>
                                        {availableLayers.map(layer => (
                                            <Option key={layer.id} value={layer.id}>
                                                {layer.title}
                                            </Option>
                                        ))}
                                    </Select>
                                </SettingRow>

                                {availableLayers.length === 0 && mapWidgetIdsArray.length > 0 && !isLoadingLayers && !layerLoadError && (
                                    <SettingRow>
                                        <div style={{ color: '#888', fontStyle: 'italic', marginBottom: '10px' }}>
                                            No layers loaded yet. Click below to load layers.
                                        </div>
                                        <Button
                                            onClick={() => this.loadLayersFromMap()}
                                            size="sm"
                                            type="primary"
                                        >
                                            Load Layers
                                        </Button>
                                    </SettingRow>
                                )}
                            </SettingSection>
                        )}

                        {/* 3. Physical Address Field Mapping */}
                        {selectedLayerId && availableFields.length > 0 && config.enabledAddressTypes?.physical !== false && (
                            <SettingSection title="Physical Address Field Mapping">
                                {this.renderPhysicalFieldMappingSection()}
                            </SettingSection>
                        )}

                        {/* 4. Owner Address Data Layer */}
                        {config.enabledAddressTypes?.owner === true && (
                            <SettingSection title="Owner Address Data Layer">
                                <div style={{ marginBottom: '15px', padding: '10px', borderRadius: '5px', border: '1px solid #28a745' }}>
                                    <p style={{ margin: '0', fontSize: '12px', color: '#495057' }}>
                                        🏠 Select the layer containing <strong>property owner address</strong> data (who owns the property).
                                    </p>
                                </div>
                                <SettingRow>
                                    <Label>Owner Address Layer:</Label>
                                    <Select
                                        placeholder="Select layer for owner addresses..."
                                        value={ownerLayerId}
                                        onChange={this.onOwnerLayerChange}
                                    >
                                        <Option value="">-- Select Layer --</Option>
                                        {availableLayers.map(layer => (
                                            <Option key={layer.id} value={layer.id}>
                                                {layer.title}
                                            </Option>
                                        ))}
                                    </Select>
                                </SettingRow>
                            </SettingSection>
                        )}

                        {/* 5. Owner Address Field Mapping */}
                        {ownerLayerId && ownerAvailableFields.length > 0 && config.enabledAddressTypes?.owner === true && (
                            <SettingSection title="Owner Address Field Mapping">
                                {this.renderOwnerFieldMappingSection()}
                            </SettingSection>
                        )}

                        {/* Only one selection mode can be enabled at a time. */}
                        {(selectedLayerId || ownerLayerId) && (
                            <SettingSection title="Selection Mode">
                                <div style={{ marginBottom: '15px', padding: '10px', borderRadius: '5px', border: '1px solid #dee2e6' }}>
                                    <p style={{ margin: '0', fontSize: '12px', color: '#495057' }}>
                                        Choose one selection mode. Enabling a mode turns off the other two.
                                    </p>
                                </div>
                                <SettingRow>
                                    <Label>Select by features:</Label>
                                    <Switch
                                        checked={selectionMode === 'features'}
                                        onChange={this.onFeatureSelectionToggle}
                                    />
                                </SettingRow>

                                <SettingRow>
                                    <Label>Select by drawing:</Label>
                                    <Switch checked={selectionMode === 'drawing'} onChange={this.onDrawingSelectionToggle} />
                                </SettingRow>
                                <SettingRow>
                                    <Label>Select by attributes:</Label>
                                    <Switch checked={enableAttributeSelection} onChange={this.onAttributeSelectionToggle} />
                                </SettingRow>

                                {enableGeometrySelection && (
                                    <>
                                        {selectionMode === 'features' && <SettingRow>
                                            <Label>Selecting Layer (click to get geometry):</Label>
                                            <Select
                                                placeholder="Select layer to click on..."
                                                value={selectionLayerId}
                                                onChange={this.onSelectionLayerChange}
                                            >
                                                <Option value="">-- Select Layer --</Option>
                                                {availableLayers.map(layer => (
                                                    <Option key={layer.id} value={layer.id}>
                                                        {layer.title}
                                                    </Option>
                                                ))}
                                            </Select>
                                        </SettingRow>}
                                        {selectionMode === 'features' && <SettingRow>
                                            <div style={{ fontSize: '11px', color: '#6c757d', marginTop: '-8px', marginBottom: '8px' }}>
                                                💡 This is the layer users click on to get selection geometry (e.g., Lakes, Townships). The geometry from this layer will be used to query the data layer above.
                                            </div>
                                        </SettingRow>}

                                        <SettingRow>
                                            <Label>Default Buffer Distance:</Label>
                                            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                                <NumericInput
                                                    min={0}
                                                    value={config.bufferDistance || 0}
                                                    onChange={(value) => this.updateConfig({ bufferDistance: value })}
                                                    style={{ width: '100px' }}
                                                />
                                                <Select
                                                    value={config.bufferUnit || 'feet'}
                                                    onChange={(evt) => this.updateConfig({ bufferUnit: evt.target.value })}
                                                    style={{ width: '120px' }}
                                                >
                                                    <Option value="feet">Feet</Option>
                                                    <Option value="meters">Meters</Option>
                                                    <Option value="kilometers">Kilometers</Option>
                                                    <Option value="miles">Miles</Option>
                                                </Select>
                                            </div>
                                        </SettingRow>
                                        <SettingRow>
                                            <div style={{ fontSize: '11px', color: '#6c757d', marginTop: '-8px' }}>
                                                💡 This will be the default buffer distance when the app starts. Users can change it in the widget.
                                            </div>
                                        </SettingRow>
                                    </>
                                )}
                            </SettingSection>
                        )}

                        {/* 7. Select by Attribute */}
                        {(selectedLayerId || ownerLayerId) && (enableAttributeSelection || selectingAttributes) && (
                            <SettingSection title={selectingAttributes ? 'Selecting Layer Attribute Settings' : 'Attribute Selection Settings'}>
                                <div style={{ marginBottom: '15px', padding: '10px', borderRadius: '5px', border: '1px solid #dee2e6' }}>
                                    <p style={{ margin: '0', fontSize: '12px', color: '#495057' }}>
                                        {selectingAttributes ? 'Find selecting-layer features by attribute, then buffer them to select nearby address features. Map clicking remains available.' : 'Select address features directly by values from the Physical Address layer.'}
                                    </p>
                                </div>
                                {(enableAttributeSelection || selectingAttributes) && (
                                    <>
                                        {!queryLayerId && (
                                            <SettingRow>
                                                <div style={{ fontSize: '11px', color: '#cc0000' }}>
                                                    ⚠️ Configure a Physical Address Data Layer above to use attribute selection.
                                                </div>
                                            </SettingRow>
                                        )}

                                        {queryLayerId && (
                                            <>
                                                <SettingRow>
                                                    <Label>Selection Field:</Label>
                                                    <Select
                                                        placeholder="Select a field..."
                                                        value={queryField}
                                                        onChange={this.onAttributeFieldChange}
                                                    >
                                                        <Option value="">-- Select Field --</Option>
                                                        {queryFields.map((field: any) => (
                                                            <Option key={field.name} value={field.name}>
                                                                {field.alias || field.name}
                                                            </Option>
                                                        ))}
                                                    </Select>
                                                </SettingRow>

                                                <SettingRow>
                                                    <Label>Dropdown Label (optional):</Label>
                                                    <TextInput
                                                        placeholder="e.g., Select Lake"
                                                        value={queryLabel}
                                                        onChange={(evt) => this.updateConfig(selectingAttributes ? { selectingAttributeLabel: evt.target.value } : { attributeSelectionLabel: evt.target.value })}
                                                        style={{ width: '100%' }}
                                                    />
                                                </SettingRow>

                                                {queryField && (
                                                    <>
                                                        <SettingRow>
                                                            <Button
                                                                type="primary"
                                                                size="sm"
                                                                disabled={this.state.isLoadingValues}
                                                                onClick={this.loadUniqueValues}
                                                            >
                                                                {this.state.isLoadingValues ? 'Loading…' : 'Load values'}
                                                            </Button>
                                                        </SettingRow>

                                                        {this.state.valuesError && (
                                                            <SettingRow>
                                                                <div style={{ fontSize: '11px', color: '#cc0000' }}>
                                                                    ⚠️ {this.state.valuesError}
                                                                </div>
                                                            </SettingRow>
                                                        )}

                                                        {this.state.uniqueValues.length > 0 && (
                                                            <>
                                                                <SettingRow>
                                                                    <div style={{ fontSize: '11px', color: '#6c757d', marginBottom: '4px' }}>
                                                                        💡 Check the values to expose in the widget. Leave all unchecked to expose every value at runtime.
                                                                    </div>
                                                                </SettingRow>
                                                                <SettingRow>
                                                                    <TextInput
                                                                        placeholder="Filter values (e.g. LID)..."
                                                                        value={this.state.valueFilter}
                                                                        onChange={(evt) => this.setState({ valueFilter: evt.target.value })}
                                                                        style={{ width: '100%' }}
                                                                    />
                                                                </SettingRow>
                                                                <SettingRow>
                                                                    <div style={{ maxHeight: '200px', overflowY: 'auto', width: '100%', border: '1px solid #dee2e6', borderRadius: '4px', padding: '8px' }}>
                                                                        {(() => {
                                                                            const filterText = this.state.valueFilter.trim().toLowerCase()
                                                                            const filtered = this.state.uniqueValues.filter((value: any) =>
                                                                                filterText === '' || `${value}`.toLowerCase().includes(filterText)
                                                                            )
                                                                            if (filtered.length === 0) {
                                                                                return (
                                                                                    <div style={{ fontSize: '12px', color: '#6c757d' }}>
                                                                                        No values match "{this.state.valueFilter}".
                                                                                    </div>
                                                                                )
                                                                            }
                                                                            return filtered.map((value: any, idx: number) => {
                                                                                const strValue = `${value}`
                                                                                const checked = allowedValuesArray.indexOf(strValue) !== -1
                                                                                return (
                                                                                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                                                                        <input
                                                                                            type="checkbox"
                                                                                            checked={checked}
                                                                                            onChange={(e) => this.onToggleAllowedValue(strValue, e.target.checked)}
                                                                                            id={`attr-value-${idx}`}
                                                                                        />
                                                                                        <label htmlFor={`attr-value-${idx}`} style={{ fontSize: '12px', margin: 0 }}>
                                                                                            {strValue}
                                                                                        </label>
                                                                                    </div>
                                                                                )
                                                                            })
                                                                        })()}
                                                                    </div>
                                                                </SettingRow>
                                                                <SettingRow>
                                                                    <div style={{ fontSize: '11px', color: '#6c757d' }}>
                                                                        {allowedValuesArray.length > 0
                                                                            ? `${allowedValuesArray.length} value(s) selected to expose.`
                                                                            : 'No values selected — all values will be available at runtime.'}
                                                                    </div>
                                                                </SettingRow>
                                                            </>
                                                        )}
                                                    </>
                                                )}
                                            </>
                                        )}
                                    </>
                                )}
                            </SettingSection>
                        )}

                        {/* Configuration Summary */}
                        {(selectedLayerId || ownerLayerId) && (
                            <SettingSection title="Configuration Summary">
                                <div style={{ padding: '15px', borderRadius: '5px', border: '1px solid #dee2e6' }}>
                                    <div style={{ fontWeight: 'bold', marginBottom: '10px', color: '#495057' }}>
                                        📋 Current Configuration
                                    </div>

                                    {config.enabledAddressTypes?.physical !== false && selectedLayerId && (
                                        <div style={{ marginBottom: '8px' }}>
                                            <strong>📮 Physical Address:</strong> {availableLayers.find(l => l.id === selectedLayerId)?.title || 'Layer not found'}
                                        </div>
                                    )}

                                    {config.enabledAddressTypes?.owner === true && ownerLayerId && (
                                        <div style={{ marginBottom: '8px' }}>
                                            <strong>🏠 Owner Address:</strong> {availableLayers.find(l => l.id === ownerLayerId)?.title || 'Layer not found'}
                                        </div>
                                    )}

                                    {config.enabledAddressTypes?.physical !== false && config.enabledAddressTypes?.owner === true && (
                                        <div style={{ marginBottom: '8px' }}>
                                            <strong>🎯 Default Type:</strong> {config.defaultAddressType === 'owner' ? '🏠 Owner Address' : '📮 Physical Address'}
                                        </div>
                                    )}

                                    {enableGeometrySelection && (
                                        <>
                                            <div style={{ marginBottom: '8px' }}>
                                                <strong>Selection Mode:</strong> {selectionMode === 'drawing' ? 'Select by drawing' : 'Select by features'}
                                            </div>
                                            {selectionMode === 'features' && selectionLayerId && (
                                                <div style={{ marginBottom: '8px' }}>
                                                    <strong>🖱️ Selecting Layer:</strong> {availableLayers.find(l => l.id === selectionLayerId)?.title || 'Layer not found'}
                                                </div>
                                            )}
                                            {(config.bufferDistance || 0) > 0 && (
                                                <div style={{ marginBottom: '8px' }}>
                                                    <strong>📏 Default Buffer:</strong> {config.bufferDistance} {config.bufferUnit}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </SettingSection>
                        )}
                    </>
                )}
            </div>
        )
    }
}
