import { ImmutableObject } from 'jimu-core'

/**
 * Widget configuration interface
 * Simplified configuration for the Mailing Labels widget
 */
export interface Config {
    /** Custom title for the widget header */
    widgetTitle?: string

    /** Field to use for sorting results */
    sortField?: string

    /** Custom label for the sort checkbox (overrides default "Sort A-Z by [field]") */
    sortCheckboxLabel?: string

    /** Array of map widget IDs that this widget can connect to */
    useMapWidgetIds?: string[]

    /** Selected layer ID for physical address data */
    selectedLayerId?: string

    /** Selected layer ID for owner address data (optional - can be same as selectedLayerId) */
    ownerLayerId?: string

    /** Layer whose features supply geometry for feature selection */
    selectionLayerId?: string

    /** Physical address field mappings */
    selectedFields?: FieldMappings

    /** Owner address field mappings (simplified - same structure as physical) */
    ownerFields?: FieldMappings

    /** Whether geometry selection is enabled */
    enableGeometrySelection?: boolean

    /** Selection method for features */
    selectionMethod?: 'click' | 'draw' | 'both'

    /** Whether buffer is enabled for selections */
    bufferEnabled?: boolean

    /** Buffer distance for selections */
    bufferDistance?: number

    /** Buffer unit for selections */
    bufferUnit?: string

    /** Whether attribute (field/value) selection is enabled */
    enableAttributeSelection?: boolean

    /** Field on the physical address layer used for attribute selection */
    attributeSelectionField?: string

    /** Pre-approved values to expose in the runtime dropdown (empty = expose all distinct values) */
    attributeSelectionValues?: string[]

    /** Optional custom label shown above the runtime value dropdown */
    selectingAttributeField?: string
    selectingAttributeValues?: string[]
    selectingAttributeLabel?: string
    attributeSelectionLabel?: string

    /** Address type configuration */
    enabledAddressTypes?: {
        physical?: boolean
        owner?: boolean
    }

    /** Default address type */
    defaultAddressType?: 'physical' | 'owner'

    /** Whether to show field validation messages */
    showValidation?: boolean

    /** Maximum number of records to process */
    maxRecords?: number
}

/**
 * Supported label formats
 */
export type LabelFormat = 'avery5160' | 'avery5161' | 'avery5162' | 'avery5163' | 'avery5164'

export type SelectionMode = 'features' | 'drawing' | 'attributes'

/** Resolve older configurations to a single mode; legacy "both" uses features. */
export const getSelectionMode = (config?: Pick<Config, 'enableGeometrySelection' | 'enableAttributeSelection' | 'selectionMethod'>): SelectionMode | null => {
    if (config?.enableAttributeSelection) return 'attributes'
    if (!config?.enableGeometrySelection) return null
    return config.selectionMethod === 'draw' ? 'drawing' : 'features'
}

/** Turning on a switch also turns off the other selection modes. */
export const getSelectionModeUpdates = (mode: SelectionMode, enabled: boolean): Pick<Config, 'enableGeometrySelection' | 'enableAttributeSelection' | 'selectionMethod'> => ({
    enableGeometrySelection: enabled && mode !== 'attributes',
    enableAttributeSelection: enabled && mode === 'attributes',
    selectionMethod: mode === 'drawing' ? 'draw' : 'click'
})

/**
 * Field mapping interface for address components
 */
export const ADDRESS_FIELDS = ['name', 'address1', 'address2', 'city', 'state', 'zip', 'country', 'company'] as const
export type AddressField = typeof ADDRESS_FIELDS[number]

export interface FieldMappings {
    /** Address components used to identify blank records; omitted uses all mapped non-custom components. */
    emptyRecordFields?: AddressField[]
    /** Custom text and toggles for individual address components */
    customText?: Partial<Record<AddressField, string>>
    useCustomText?: Partial<Record<AddressField, boolean>>
    /** Field for recipient name */
    name?: string

    /** Custom text for name (when no field is available) */
    nameCustomText?: string

    /** Use custom text instead of field for name */
    useCustomName?: boolean

    /** Field for first address line */
    address1?: string

    /** Field for second address line (apt, suite, etc.) */
    address2?: string

    /** Field for city */
    city?: string

    /** Field for state/province */
    state?: string

    /** Field for postal/ZIP code */
    zip?: string

    /** Field for country (optional) */
    country?: string

    /** Field for company/organization name (optional) */
    company?: string
}

export const usesCustomAddressText = (fields: FieldMappings, field: AddressField): boolean =>
    fields.useCustomText?.[field] ?? (field === 'name' && !!fields.useCustomName)

export const getCustomAddressText = (fields: FieldMappings, field: AddressField): string =>
    fields.customText?.[field] ?? (field === 'name' ? fields.nameCustomText || '' : '')

/** Use custom text even when empty; field-backed numeric values such as zero are retained. */
export const getAddressValue = (attributes: Record<string, any>, fields: FieldMappings, field: AddressField): string => {
    if (usesCustomAddressText(fields, field)) return getCustomAddressText(fields, field)
    const sourceField = fields[field]
    return sourceField ? String(attributes?.[sourceField] ?? '') : ''
}

/** Only mapped layer fields participate; custom text never counts as record data. */
export const getEmptyRecordFields = (fields: FieldMappings = {}): AddressField[] => {
    const configured = fields.emptyRecordFields
    const selected: AddressField[] | undefined = configured === undefined ? undefined
        : Array.isArray(configured) ? configured : (configured as any)?.asMutable?.() || []
    return ADDRESS_FIELDS.filter(field => !!fields[field] && !usesCustomAddressText(fields, field) &&
        (selected === undefined || selected.indexOf(field) !== -1))
}

export const hasEmptyRecordFieldData = (attributes: Record<string, any>, fields: FieldMappings = {}): boolean =>
    getEmptyRecordFields(fields).some(field => String(attributes?.[fields[field]] ?? '').trim().length > 0)

/**
 * Label format specifications
 */
export interface LabelFormatSpec {
    /** Label width in points */
    width: number

    /** Label height in points */
    height: number

    /** Number of labels per row */
    labelsPerRow: number

    /** Number of rows per page */
    rowsPerPage: number

    /** Left margin in points */
    leftMargin: number

    /** Top margin in points */
    topMargin: number

    /** Horizontal spacing between labels */
    horizontalSpacing: number

    /** Vertical spacing between labels */
    verticalSpacing: number

    /** Description of the format */
    description: string
}

/**
 * Predefined label format specifications
 * Updated with accurate Avery specifications
 */
export const LABEL_FORMATS: Record<LabelFormat, LabelFormatSpec> = {
    avery5160: {
        width: 189, // 2.625 inches
        height: 72, // 1 inch
        labelsPerRow: 3,
        rowsPerPage: 10,
        leftMargin: 13.5,
        topMargin: 36,
        horizontalSpacing: 9,
        verticalSpacing: 0,
        description: 'Avery 5160 - 30 labels (2⅝" × 1")'
    },
    avery5161: {
        width: 288, // 4 inches
        height: 72, // 1 inch
        labelsPerRow: 2,
        rowsPerPage: 10,
        leftMargin: 14.25,
        topMargin: 36,
        horizontalSpacing: 13.5,
        verticalSpacing: 0,
        description: 'Avery 5161 - 20 labels (4" × 1")'
    },
    avery5162: {
        width: 288, // 4 inches
        height: 96, // 1.33 inches
        labelsPerRow: 2,
        rowsPerPage: 7,
        leftMargin: 14.25,
        topMargin: 50.4,
        horizontalSpacing: 13.5,
        verticalSpacing: 0,
        description: 'Avery 5162 - 14 labels (4" × 1⅓")'
    },
    avery5163: {
        width: 288, // 4 inches
        height: 144, // 2 inches
        labelsPerRow: 2,
        rowsPerPage: 5,
        leftMargin: 14.25,
        topMargin: 36,
        horizontalSpacing: 11.5,
        verticalSpacing: 0,
        description: 'Avery 5163 - 10 labels (4" × 2")'
    },
    avery5164: {
        width: 240, // 3.33 inches
        height: 288, // 4 inches
        labelsPerRow: 2,
        rowsPerPage: 3,
        leftMargin: 14.25,
        topMargin: 36,
        horizontalSpacing: 13.5,
        verticalSpacing: 0,
        description: 'Avery 5164 - 6 labels (3⅓" × 4")'
    }
}

/**
 * Default widget configuration
 */
export const DEFAULT_CONFIG: Config = {
    widgetTitle: 'Mailing Labels',
    sortField: '',
    sortCheckboxLabel: '',
    useMapWidgetIds: [],
    selectedLayerId: '',
    ownerLayerId: '',
    selectedFields: {
        name: '',
        nameCustomText: '',
        useCustomName: false,
        address1: '',
        address2: '',
        city: '',
        state: '',
        zip: '',
        country: '',
        company: ''
    },
    ownerFields: {
        name: '',
        nameCustomText: '',
        useCustomName: false,
        address1: '',
        address2: '',
        city: '',
        state: '',
        zip: '',
        country: '',
        company: ''
    },
    enabledAddressTypes: {
        physical: true,
        owner: true
    },
    defaultAddressType: 'physical',
    enableGeometrySelection: true,
    selectionMethod: 'click',
    bufferEnabled: false,
    bufferDistance: 0,
    bufferUnit: 'feet',
    enableAttributeSelection: false,
    attributeSelectionField: '',
    attributeSelectionValues: [],
    attributeSelectionLabel: '',
    showValidation: true,
    maxRecords: 2000
}

/**
 * Widget state interface for runtime component
 */
export interface WidgetState {
    /** Current map view */
    mapView?: any

    /** Selected layer from the map */
    selectedLayer?: any

    /** Owner layer from the map (can be same as selectedLayer) */
    ownerLayer?: any

    /** Available layers in the map */
    availableLayers: LayerInfo[]

    /** Current field mappings for physical addresses */
    selectedFields: FieldMappings

    /** Current field mappings for owner addresses */
    ownerFields: FieldMappings

    /** Available fields in the selected layer */
    availableFields: FieldInfo[]

    /** Available fields in the owner layer */
    ownerAvailableFields: FieldInfo[]

    /** Whether labels are being generated */
    isGenerating: boolean

    /** Whether drawing mode is active */
    isDrawing: boolean

    /** Selected geometries for spatial filtering */
    selectedGeometries: any[]

    /** Number of features selected */
    selectedFeatureCount: number

    /** Graphics layer for visualizations */
    graphicsLayer?: any

    /** Current drawing tool */
    currentTool: string

    /** Map connection status */
    mapConnectionStatus: 'connecting' | 'connected' | 'error' | null

    /** Error message if any */
    errorMessage?: string

    /** Drawing points for polygon creation */
    drawingPoints: any[]

    /** Active drawing graphics */
    activeDrawingGraphics: any[]

    /** User message display */
    userMessage: { type: 'success' | 'error' | 'warning' | 'info' | null, text: string }

    /** Confirmation dialog state */
    showConfirmDialog: { show: boolean, message: string, onConfirm: () => void }

    /** Buffer distance for selections */
    bufferDistance: number

    /** Buffer unit for selections */
    bufferUnit: string

    /** Highlight handles for feature highlighting */
    highlightHandles: any[]

    /** Selected features */
    selectedFeatures: any[]

    /** Attribute values currently checked by the user */
    selectedAttributeValues: string[]

    /** Resolved list of values shown in the attribute dropdown */
    attributeOptions: string[]

    /** Whether the attribute value dropdown is open */
    attributeDropdownOpen: boolean

    /** Highlight handles created specifically by attribute selection */
    attributeHighlightHandles: any[]

    /** Current label format */
    labelFormat: LabelFormat

    /** Current font size */
    fontSize: number

    /** Whether widget is open */
    widgetOpen: boolean

    /** Current label type selection */
    labelType: 'physical' | 'owner'

    /** Validation errors */
    validationErrors: string[]

    /** Number of records that will be processed */
    recordCount?: number
}

/**
 * Layer information interface
 */
export interface LayerInfo {
    /** Layer ID */
    id: string

    /** Layer title/name */
    title: string

    /** Reference to the actual layer object */
    layer: any

    /** Layer type */
    type: string

    /** Whether the layer is visible */
    visible: boolean

    /** Number of features in the layer */
    featureCount?: number
}

/**
 * Field information interface
 */
export interface FieldInfo {
    /** Field name */
    name: string

    /** Field alias (display name) */
    alias: string

    /** Field data type */
    type: string

    /** Field length */
    length?: number

    /** Whether the field is nullable */
    nullable?: boolean

    /** Whether the field is editable */
    editable?: boolean
}

/**
 * PDF generation options
 */
export interface PDFOptions {
    /** Label format specification */
    format: LabelFormatSpec

    /** Font size */
    fontSize: number

    /** Include header */
    includeHeader: boolean

    /** Header text */
    headerText?: string

    /** Maximum records to process */
    maxRecords: number

    /** Field mappings to use */
    fieldMappings: FieldMappings

    /** Label type being generated */
    labelType: 'physical' | 'owner'
}

/**
 * Validation result interface
 */
export interface ValidationResult {
    /** Whether validation passed */
    isValid: boolean

    /** Array of error messages */
    errors: string[]

    /** Array of warning messages */
    warnings: string[]
}

/**
 * Immutable config type for use with jimu-core
 */
export type IMConfig = ImmutableObject<Config>
