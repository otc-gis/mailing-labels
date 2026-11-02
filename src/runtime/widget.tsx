import { React, AllWidgetProps, css, jsx, appActions, WidgetState } from 'jimu-core'
import { JimuMapViewComponent, JimuMapView } from 'jimu-arcgis'
import { Button, Alert } from 'jimu-ui'
import { SettingOutlined } from 'jimu-icons/outlined/application/setting'
import { MapOutlined } from 'jimu-icons/outlined/gis/map'
import { TrashOutlined } from 'jimu-icons/outlined/editor/trash'
import { ClearOutlined } from 'jimu-icons/outlined/editor/clear'

// Import config types - simplified, no complex owner address config
import { Config, LabelFormat, FieldMappings, getSelectionMode, ADDRESS_FIELDS, getAddressValue, hasEmptyRecordFieldData } from '../config'

// Import ArcGIS modules - simplified to avoid conflicts
import Graphic from 'esri/Graphic'
import GraphicsLayer from 'esri/layers/GraphicsLayer'
import * as geometryEngine from 'esri/geometry/geometryEngine'
import Polygon from 'esri/geometry/Polygon'
import Point from 'esri/geometry/Point'
import SketchViewModel from "esri/widgets/Sketch/SketchViewModel";

// Import draw icons from assets folder
import PinIcon from './assets/pin.svg';
import LineIcon from './assets/line.svg';
import PolygonIcon from './assets/polygon.svg';
import RectangleIcon from './assets/rectangle.svg';
import CircleIcon from './assets/circle.svg';
import CsvIcon from './assets/csv.svg';
import PdfIcon from './assets/pdf.svg';
import TrashIcon from './assets/trash.svg';

// Import jsPDF for direct PDF download without having to go through print to PDF, need to run npm install jspdf on client folder
import jsPDF from 'jspdf';

// PDF Generation
declare global {
    interface Window {
        jsPDF: any;
    }
}

// Helper functions - simplified for layer-based addresses only
function extractOwnerAddress(feature: any, fallbackFields?: FieldMappings): any {
    const address: any = {}
    ADDRESS_FIELDS.forEach(field => { address[field] = getAddressValue(feature.attributes, fallbackFields || {}, field) })
    return address
}

// Updated SimplePDFGenerator class with ACCURATE Avery specifications
class SimplePDFGenerator {
    private pageWidth = 612;  // 8.5 inches in points
    private pageHeight = 792; // 11 inches in points

    generateLabelsPDF(features: any[], selectedFields: any, labelFormat: string, fontSize: number = 10): void {
        try {
            const labelSpecs = this.getLabelSpecs(labelFormat);
            const labelContent = features.map(feature => this.formatAddressLines(feature.attributes, selectedFields));
            this.createAndDownloadPDF(labelContent, labelSpecs, fontSize);
        } catch (error) {
            throw error;
        }
    }

    private getLabelSpecs(labelFormat: string) {
        const specs = {
            avery5160: { labelWidth: 189, labelHeight: 72, labelsPerRow: 3, labelsPerCol: 10, horizontalSpacing: 9, verticalSpacing: 0 },
            avery5161: { labelWidth: 288, labelHeight: 72, labelsPerRow: 2, labelsPerCol: 10, horizontalSpacing: 13.5, verticalSpacing: 0 },
            avery5162: { labelWidth: 288, labelHeight: 96, labelsPerRow: 2, labelsPerCol: 7, horizontalSpacing: 13.5, verticalSpacing: 0 },
            avery5163: { labelWidth: 288, labelHeight: 144, labelsPerRow: 2, labelsPerCol: 5, horizontalSpacing: 11.5, verticalSpacing: 0 },
            avery5164: { labelWidth: 240, labelHeight: 288, labelsPerRow: 2, labelsPerCol: 3, horizontalSpacing: 13.5, verticalSpacing: 0 }
        };
        return specs[labelFormat] || specs.avery5160;
    }

    private formatAddressLines(attributes: any, selectedFields: any): string[] {
        const lines = [];
        const name = getAddressValue(attributes, selectedFields, 'name');
        const addr1 = getAddressValue(attributes, selectedFields, 'address1');
        const addr2 = getAddressValue(attributes, selectedFields, 'address2');
        const city = getAddressValue(attributes, selectedFields, 'city');
        const state = getAddressValue(attributes, selectedFields, 'state');
        const zip = getAddressValue(attributes, selectedFields, 'zip');
        const company = getAddressValue(attributes, selectedFields, 'company');
        const country = getAddressValue(attributes, selectedFields, 'country');

        if (name) lines.push(name);
        if (company) lines.push(company);
        if (addr1) lines.push(addr1);
        if (addr2) lines.push(addr2);

        let cityStateZip = [city, state].filter(Boolean).join(', ');
        if (zip) cityStateZip = cityStateZip ? `${cityStateZip} ${zip}` : zip;
        if (cityStateZip) lines.push(cityStateZip);
        if (country) lines.push(country);

        return lines.filter(line => line.trim());
    }

    private createAndDownloadPDF(labelContent: string[][], specs: any, fontSize: number): void {
        const { pageWidth, pageHeight } = this;
        const { labelWidth, labelHeight, labelsPerRow, labelsPerCol, horizontalSpacing, verticalSpacing } = specs;
        const labelsPerPage = labelsPerRow * labelsPerCol;
        const lineSpacing = 2;

        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: [pageWidth, pageHeight] });

        const totalLabelWidth = (labelsPerRow * labelWidth) + ((labelsPerRow - 1) * horizontalSpacing);
        const totalLabelHeight = (labelsPerCol * labelHeight) + ((labelsPerCol - 1) * verticalSpacing);

        const leftMargin = (pageWidth - totalLabelWidth) / 2;
        const topMargin = (pageHeight - totalLabelHeight) / 2;

        labelContent.forEach((lines, index) => {
            if (index > 0 && index % labelsPerPage === 0) {
                pdf.addPage();
            }

            const labelIndex = index % labelsPerPage;
            const row = Math.floor(labelIndex / labelsPerRow);
            const col = labelIndex % labelsPerRow;

            const x = leftMargin + col * (labelWidth + horizontalSpacing);
            const yStart = topMargin + row * (labelHeight + verticalSpacing);

            let currentFontSize = fontSize;
            let lineHeight = currentFontSize + lineSpacing;
            pdf.setFontSize(currentFontSize);

            const maxLines = Math.floor(labelHeight / lineHeight);
            const linesToRender = lines.slice(0, maxLines);

            const textBlockHeight = linesToRender.length * lineHeight;
            let y = yStart + (labelHeight - textBlockHeight) / 2 + currentFontSize;

            linesToRender.forEach(line => {
                let textToRender = line;
                const maxWidth = labelWidth - 10;
                const textWidth = pdf.getStringUnitWidth(line) * currentFontSize;
                if (textWidth > maxWidth) {
                    const estimatedCharCount = Math.floor(maxWidth / (currentFontSize * 0.6));
                    textToRender = line.substring(0, estimatedCharCount) + '…';
                }

                const trimmedWidth = pdf.getStringUnitWidth(textToRender) * currentFontSize;
                const textX = x + (labelWidth - trimmedWidth) / 2;
                pdf.text(textToRender, textX, y);
                y += lineHeight;
            });
        });

        pdf.save('mailing_labels.pdf');
    }
}

interface State {
    mapView: JimuMapView | null
    selectedLayer: any
    ownerLayer: any  // Added separate owner layer
    selectionLayer: any  // Separate layer for geometry selection (clicking)
    isGenerating: boolean
    isDrawing: boolean
    selectedGeometries: any[]
    selectedFeatureCount: number
    graphicsLayer: any
    currentTool: string
    mapConnectionStatus: 'connecting' | 'connected' | 'error' | null
    errorMessage: string
    drawingPoints: any[]
    activeDrawingGraphics: any[]
    userMessage: { type: 'success' | 'error' | 'warning' | 'info' | null, text: string }
    showConfirmDialog: { show: boolean, message: string, onConfirm: () => void }
    bufferDistance: number
    bufferUnit: string
    highlightHandles: __esri.Handle[]
    selectedFeatures: any[]
    selectedFeatureIds: Set<string>  // Track selected features to prevent duplicates
    // User-selectable options moved from config to state
    labelFormat: LabelFormat
    fontSize: number
    widgetOpen: boolean
    // Label type selection
    labelType: 'physical' | 'owner'
    originalPopupSettings?: {  // Add this
        popupEnabled: boolean
        autoCloseEnabled: boolean
        highlightOptions: any
    }
    exportAllFields: boolean  // Option to export all fields or just mailing fields
    filterBlankRecords: boolean  // Option to filter out records with all empty address fields
    filterDuplicateNames: boolean  // Option to filter out duplicate names
    sortAlphabetically: boolean  // Option to sort data alphabetically by configured sort field
    // Attribute (Select by Attribute) selection
    selectedAttributeValues: string[]  // Values the user has checked in the attribute dropdown
    attributeOptions: string[]  // Values loaded by the current server-side search
    attributeOptionsLoading: boolean
    attributeOptionsHasMore: boolean
    attributeOptionsError: string
    attributeDropdownOpen: boolean  // Whether the attribute value dropdown is open
    attributeFilter: string  // Text typed by the user to filter the attribute dropdown
    attributeHighlightHandles: __esri.Handle[]  // Highlight handles created by attribute selection
}

export default class MailingLabelWidget extends React.PureComponent<AllWidgetProps<Config>, State> {
    private drawingHandlers: any[] = []
    private sketchLayer: __esri.GraphicsLayer | null = null;
    private sketchVM: __esri.SketchViewModel | null = null;
    private clickHandlerRegistered: boolean = false;  // Track if click handler is registered

    constructor(props: AllWidgetProps<Config>) {
        super(props)

        // Determine which address types are enabled
        const enabledTypes = props.config?.enabledAddressTypes || { physical: true, owner: true };
        const physicalEnabled = enabledTypes.physical !== false;
        const ownerEnabled = enabledTypes.owner === true;

        // Determine the appropriate starting address type
        let initialAddressType: 'physical' | 'owner';

        if (physicalEnabled && ownerEnabled) {
            // Both enabled: use configured default
            initialAddressType = props.config?.defaultAddressType || 'physical';
        } else if (ownerEnabled) {
            // Only owner enabled
            initialAddressType = 'owner';
        } else {
            // Only physical enabled (or neither, default to physical)
            initialAddressType = 'physical';
        }

        this.state = {
            mapView: null,
            selectedLayer: null,
            ownerLayer: null,  // Added owner layer state
            selectionLayer: null,  // Layer used for geometry selection (clicking)
            isGenerating: false,
            isDrawing: false,
            selectedGeometries: [],
            selectedFeatureCount: 0,
            graphicsLayer: null,
            currentTool: '',
            mapConnectionStatus: null,
            errorMessage: '',
            drawingPoints: [],
            activeDrawingGraphics: [],
            userMessage: { type: null, text: '' },
            showConfirmDialog: { show: false, message: '', onConfirm: () => { } },
            bufferDistance: props.config?.bufferDistance || 0,
            bufferUnit: props.config?.bufferUnit || 'feet',
            highlightHandles: [],
            selectedFeatures: [],
            selectedFeatureIds: new Set<string>(),
            labelFormat: 'avery5160',
            fontSize: 10,
            widgetOpen: false,
            labelType: initialAddressType,
            exportAllFields: false,
            filterBlankRecords: true,
            filterDuplicateNames: true,
            sortAlphabetically: false,
            selectedAttributeValues: [],
            attributeOptions: [],
            attributeOptionsLoading: false,
            attributeOptionsHasMore: true,
            attributeOptionsError: '',
            attributeDropdownOpen: false,
            attributeFilter: '',
            attributeHighlightHandles: []
        }
    }

    componentDidMount() {
        document.addEventListener('keydown', this.handleKeyDown);

        // Debug: Log the configuration to verify default address type
        //console.log('=== WIDGET CONFIGURATION DEBUG ===');
        //console.log('Full config:', this.props.config);
        //console.log('Default address type from config:', this.props.config?.defaultAddressType);
        //console.log('Widget starting with labelType:', this.state.labelType);
        //console.log('==================================');

        if (this.props.dispatch) {
            this.props.dispatch(appActions.widgetStatePropChange(this.props.id, "state", WidgetState.Opened));
        }
    }

    componentDidUpdate(prevProps: AllWidgetProps<Config>) {
        const widgetId = this.props.id;
        const selectionMode = getSelectionMode(this.props.config);

        if (getSelectionMode(prevProps.config) !== selectionMode) {
            this.sketchVM?.cancel();
            this.resetWidgetState();
            if (this.state.mapView) this.setupGraphicsLayer(this.state.mapView);
        }

        if (prevProps.config?.bufferDistance !== this.props.config?.bufferDistance ||
            prevProps.config?.bufferUnit !== this.props.config?.bufferUnit) {
            this.setState({
                bufferDistance: Math.max(0, this.props.config?.bufferDistance || 0),
                bufferUnit: this.props.config?.bufferUnit || 'feet'
            });
        }

        if (this.props.state === "CLOSED" && prevProps.state !== "CLOSED") {
            this.handleWidgetClose();
        }
        if (this.props.state === "OPENED" && prevProps.state !== "OPENED") {
            this.handleWidgetReopen();
        }

        // Check if layer configuration changed
        if ((prevProps.config?.selectedLayerId !== this.props.config?.selectedLayerId ||
            prevProps.config?.ownerLayerId !== this.props.config?.ownerLayerId ||
            prevProps.config?.selectionLayerId !== this.props.config?.selectionLayerId) && this.state.mapView) {
            console.log(`[Widget ${widgetId}] Layer configuration changed, updating layers`)
            this.findSelectedLayer(this.state.mapView)
        }

        // FALLBACK: If we have a mapView but no selectionLayer, try to find layers again
        // This handles the case where findSelectedLayer was called before layers were loaded
        if (this.state.mapView && !this.state.selectionLayer && this.props.config?.selectionLayerId) {
            console.log(`[Widget ${widgetId}] Selection layer missing, retrying findSelectedLayer...`)
            this.findSelectedLayer(this.state.mapView)
        }

        // FALLBACK: If we have a mapView but click handler not registered, try to set up again
        // This handles the case where setupGraphicsLayer failed or wasn't called
        if (this.state.mapView && !this.clickHandlerRegistered && selectionMode === 'features') {
            console.log(`[Widget ${widgetId}] Click handler not registered, retrying setupGraphicsLayer...`)
            this.setupGraphicsLayer(this.state.mapView)
        }

        // FALLBACK: Ensure the graphics layer exists when only attribute selection is enabled
        if (this.state.mapView && !this.state.graphicsLayer && selectionMode) {
            console.log(`[Widget ${widgetId}] Graphics layer missing for attribute selection, retrying setupGraphicsLayer...`)
            this.setupGraphicsLayer(this.state.mapView)
        }

        // Refresh the attribute dropdown options if the attribute configuration changed
        if (prevProps.config?.selectingAttributeField !== this.props.config?.selectingAttributeField ||
            JSON.stringify(prevProps.config?.selectingAttributeValues || []) !== JSON.stringify(this.props.config?.selectingAttributeValues || []) ||
            getSelectionMode(prevProps.config) !== selectionMode ||
            prevProps.config?.selectionLayerId !== this.props.config?.selectionLayerId) {
            this.clearSelection()
            this.setState({ attributeFilter: '', attributeDropdownOpen: false })
            this.resolveAttributeOptions()
        }
        const prevAttrValues = JSON.stringify(prevProps.config?.attributeSelectionValues || [])
        const currentAttrValues = JSON.stringify(this.props.config?.attributeSelectionValues || [])
        if ((prevProps.config?.enableAttributeSelection !== this.props.config?.enableAttributeSelection ||
            prevProps.config?.attributeSelectionField !== this.props.config?.attributeSelectionField ||
            prevAttrValues !== currentAttrValues) && this.state.selectedLayer) {
            console.log(`[Widget ${widgetId}] Attribute selection configuration changed, refreshing options`)
            this.resolveAttributeOptions(this.state.selectedLayer)
        }

        // Check if address type configuration changed
        const prevEnabledTypes = prevProps.config?.enabledAddressTypes || { physical: true, owner: true };
        const currentEnabledTypes = this.props.config?.enabledAddressTypes || { physical: true, owner: true };

        if (prevEnabledTypes.physical !== currentEnabledTypes.physical ||
            prevEnabledTypes.owner !== currentEnabledTypes.owner ||
            prevProps.config?.defaultAddressType !== this.props.config?.defaultAddressType) {

            const physicalEnabled = currentEnabledTypes.physical !== false;
            const ownerEnabled = currentEnabledTypes.owner === true;

            let newAddressType: 'physical' | 'owner';

            if (physicalEnabled && ownerEnabled) {
                // Both enabled: use configured default
                newAddressType = this.props.config?.defaultAddressType || 'physical';
            } else if (ownerEnabled) {
                // Only owner enabled
                newAddressType = 'owner';
            } else {
                // Only physical enabled
                newAddressType = 'physical';
            }

            //console.log('Address type configuration changed, switching to:', newAddressType);
            this.setState({ labelType: newAddressType });
        }
    }

    componentWillUnmount() {
        ++this.attributeOptionsVersion
        clearTimeout(this.attributeSearchTimer)
        document.removeEventListener('keydown', this.handleKeyDown)
        this.clearDrawingHandlers()

        this.handleWidgetClose()

        if (this.state.graphicsLayer && this.state.mapView?.view?.map) {
            this.state.mapView.view.map.remove(this.state.graphicsLayer)
        }

        if (this.sketchLayer && this.state.mapView?.view?.map) {
            this.state.mapView.view.map.remove(this.sketchLayer)
        }
    }

    handleWidgetClose = () => {
        const jmv = this.state.mapView;

        if (jmv?.view) {
            const view = jmv.view;

            // Restore original popup settings instead of hardcoded values
            if (this.state.originalPopupSettings) {
                view.popupEnabled = this.state.originalPopupSettings.popupEnabled;

                if (view.popup && "autoCloseEnabled" in view.popup) {
                    view.popup.autoCloseEnabled = this.state.originalPopupSettings.autoCloseEnabled;
                }

                view.highlightOptions = this.state.originalPopupSettings.highlightOptions;
            } else {
                // Fallback to defaults if original settings weren't captured
                view.popupEnabled = true;
                if (view.popup && "autoCloseEnabled" in view.popup) {
                    view.popup.autoCloseEnabled = true;
                }
                view.highlightOptions = {
                    color: [0, 255, 255, 1],
                    fillOpacity: 0.0,
                    haloOpacity: 0.8
                };
            }

            this.clearAllHighlights();

            view.map.layers.forEach(layer => {
                view.whenLayerView(layer).then((layerView: __esri.LayerView) => {
                    if (layer.type === "feature") {
                        const featureLayerView = layerView as any;
                        if ("highlightOptions" in featureLayerView) {
                            featureLayerView.highlightOptions = this.state.originalPopupSettings?.highlightOptions || {
                                color: [0, 255, 255, 1],
                                fillOpacity: 0.0,
                                haloOpacity: 0.8
                            };
                        }
                    }
                });
            });

            view.graphics.removeAll();
        }

        this.resetWidgetState();
        this.setState({
            widgetOpen: false
        });
    };

    handleWidgetReopen = () => {
        const { mapView } = this.state;

        if (mapView?.view) {
            const view = mapView.view;

            view.popupEnabled = false;

            if (view.popup && "autoCloseEnabled" in view.popup) {
                view.popup.autoCloseEnabled = false;
            }

            view.popup.visible = false;

            try {
                if (view.popup.viewModel?.clear) {
                    view.popup.viewModel.clear();
                } else if (view.popup.viewModel?.features?.length) {
                    view.popup.viewModel.features.splice(0);
                }
            } catch (err) {
                // Handle silently
            }

            view.highlightOptions = {
                color: [0, 0, 0, 0],
                fillOpacity: 0,
                haloOpacity: 0
            };

            view.map.layers.forEach(layer => {
                view.whenLayerView(layer).then((layerView: __esri.LayerView) => {
                    if (layer.type === "feature") {
                        const featureLayerView = layerView as any;
                        if ("highlightOptions" in featureLayerView) {
                            featureLayerView.highlightOptions = {
                                color: [0, 0, 0, 0],
                                fillOpacity: 0,
                                haloOpacity: 0
                            };
                        }
                    }
                });
            });

            view.graphics.removeAll();
        }

        this.setState({
            widgetOpen: true
        });
    };

    resetWidgetState = () => {
        ++this.selectingQueryVersion
        this.selectionFeatureCache.clear()
        if (this.state.isDrawing) {
            this.cancelDrawing();
        }

        this.clearAllHighlights();
        this.clearAttributeHighlights();

        if (this.state.graphicsLayer) {
            this.state.graphicsLayer.removeAll();
        }

        if (this.sketchLayer) {
            this.sketchLayer.removeAll();
        }

        this.setState({
            selectedGeometries: [],
            selectedFeatureCount: 0,
            selectedFeatureIds: new Set<string>(),
            selectedFeatures: [],
            selectedAttributeValues: [],
            isDrawing: false,
            currentTool: '',
            drawingPoints: [],
            activeDrawingGraphics: [],
            userMessage: { type: null, text: '' }
        });
    };

    escapeHtml = (text: string): string => {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    clearAllHighlights = () => {
        this.state.highlightHandles.forEach((handle, index) => {
            if (handle && typeof handle.remove === 'function') {
                try {
                    handle.remove();
                } catch (error) {
                    // Handle silently
                }
            }
        });

        if (this.state.graphicsLayer) {
            const graphicsToRemove = this.state.graphicsLayer.graphics.filter(graphic =>
                graphic.attributes && graphic.attributes.isHighlight
            );

            graphicsToRemove.forEach(graphic => {
                this.state.graphicsLayer.remove(graphic);
            });
        }

        this.setState({
            highlightHandles: [],
            selectedFeatures: []
        });
    }

    addFallbackHighlightGraphics = (features: any[], layer?: any, actualCount?: number) => {
        const activeLayer = layer || this.getCurrentActiveLayer();

        if (!features || !features.length || !this.state.graphicsLayer || !activeLayer) {
            return;
        }

        features.forEach((feature, index) => {
            if (feature.geometry) {
                const highlightGraphic = new Graphic({
                    geometry: feature.geometry,
                    symbol: this.getFallbackHighlightSymbol(feature.geometry.type),
                    attributes: {
                        isHighlight: true,
                        originalObjectId: feature.attributes[activeLayer.objectIdField]
                    }
                });

                this.state.graphicsLayer.add(highlightGraphic);
            }
        });

        // Use actualCount if provided, otherwise fall back to features.length
        const displayCount = actualCount ?? features.length;
        this.showMessage('success', `${displayCount} features highlighted with enhanced visualization`);
    }

    highlightSelectedFeatures = async (features: any[], actualCount?: number, isCurrent?: () => boolean) => {
        const activeLayer = this.getCurrentActiveLayer();

        if (!this.state.mapView?.view || !activeLayer || !features.length) {
            return;
        }

        try {
            // Don't clear existing highlights - accumulate them instead

            const originalVisibility = activeLayer.visible;
            if (!activeLayer.visible) {
                activeLayer.visible = true;
            }

            const layerView = await this.state.mapView.view.whenLayerView(activeLayer);
            if (isCurrent && !isCurrent()) { activeLayer.visible = originalVisibility; return; }

            if (!layerView) {
                activeLayer.visible = originalVisibility;
                return;
            }

            const highlightHandle = layerView.highlight(features);

            if (!originalVisibility) {
                activeLayer.visible = originalVisibility;
            }

            if (highlightHandle) {
                // Append new highlight handle to existing handles instead of replacing
                this.setState({
                    highlightHandles: [...this.state.highlightHandles, highlightHandle],
                    selectedFeatures: [...this.state.selectedFeatures, ...features]
                });
                // Keep the widget's distinctive red/yellow overlay in addition
                // to the native highlight, which may be subtle or layer-dependent.
                this.addFallbackHighlightGraphics(features, activeLayer, actualCount);
            } else {
                activeLayer.visible = originalVisibility;
                this.addFallbackHighlightGraphics(features, activeLayer, actualCount);
            }
        } catch (error) {
            if (isCurrent && !isCurrent()) return;
            this.showMessage('warning', 'Features selected but highlighting failed. Using fallback visualization.');
            this.addFallbackHighlightGraphics(features, activeLayer, actualCount);
        }
    }

    getFallbackHighlightSymbol = (geometryType: string): any => {
        switch (geometryType) {
            case 'point':
                return {
                    type: "simple-marker" as const,
                    color: [255, 255, 0, 0.8],
                    size: 12,
                    outline: {
                        color: [255, 0, 0, 1],
                        width: 3
                    }
                };
            case 'polyline':
                return {
                    type: "simple-line" as const,
                    color: [255, 0, 0, 0.9],
                    width: 4,
                    style: "solid" as const
                };
            case 'polygon':
            default:
                return {
                    type: "simple-fill" as const,
                    color: [255, 255, 0, 0.3],
                    outline: {
                        color: [255, 0, 0, 0.9],
                        width: 3,
                        style: "solid" as const
                    }
                };
        }
    }

    showMessage = (type: 'success' | 'error' | 'warning' | 'info', text: string) => {
        this.setState({ userMessage: { type, text } })
        //console.log(`[${type.toUpperCase()}] ${text}`)
        setTimeout(() => {
            this.setState({ userMessage: { type: null, text: '' } })
        }, 5000)
    }

    showConfirmDialog = (message: string, onConfirm: () => void) => {
        this.setState({
            showConfirmDialog: { show: true, message, onConfirm }
        })
    }

    hideConfirmDialog = () => {
        this.setState({
            showConfirmDialog: { show: false, message: '', onConfirm: () => { } }
        })
    }

    confirmAndExecute = () => {
        this.state.showConfirmDialog.onConfirm()
        this.hideConfirmDialog()
    }

    handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && this.state.isDrawing) {
            this.cancelDrawing()
        }
        if (event.key === 'Escape' && this.state.widgetOpen) {
            this.resetWidgetState();
        }
    }

    onActiveViewChange = (jimuMapView: JimuMapView) => {
        const widgetId = this.props.id;
        console.log(`[Widget ${widgetId}] onActiveViewChange called, jimuMapView:`, jimuMapView ? 'exists' : 'null')

        if (jimuMapView) {
            const view = jimuMapView.view;
            console.log(`[Widget ${widgetId}] Map view received, initializing...`)

            // Store original settings before modifying them
            this.setState({
                originalPopupSettings: {
                    popupEnabled: view.popupEnabled,
                    autoCloseEnabled: view.popup?.autoCloseEnabled,
                    highlightOptions: { ...view.highlightOptions }
                }
            });

            view.popupEnabled = false;

            if (view.popup && "autoCloseEnabled" in view.popup) {
                view.popup.autoCloseEnabled = false;
            }

            view.highlightOptions = {
                color: [0, 0, 0, 0],
                fillOpacity: 0,
                haloOpacity: 0
            };

            view.map.layers.forEach(layer => {
                view.whenLayerView(layer).then((layerView: __esri.LayerView) => {
                    try {
                        const layerType = layer.type;

                        if (layerType === "feature") {
                            const featureLayerView = layerView as any;
                            if (typeof featureLayerView.highlight === "function") {
                                const highlightHandle = featureLayerView.highlight([]);
                                highlightHandle.remove();

                                if (featureLayerView.hasOwnProperty("_highlightIds")) {
                                    featureLayerView._highlightIds = {};
                                }
                            }
                        }

                        if ("featureEffect" in layerView) {
                            (layerView as any).featureEffect = null;
                        }

                        if ("filter" in layerView) {
                            (layerView as any).filter = null;
                        }

                        if (typeof (layerView as any).refresh === "function") {
                            (layerView as any).refresh();
                        }
                    } catch (err) {
                        // Handle silently
                    }
                }).catch(err => {
                    // Handle silently
                });
            });

            this.setState({
                mapView: jimuMapView,
                mapConnectionStatus: 'connected',
                widgetOpen: true
            })

            this.initializeMapFeatures(jimuMapView)
        } else {
            this.setState({
                mapView: null,
                mapConnectionStatus: null,
                widgetOpen: false
            })
        }
    }

    initializeMapFeatures = async (jimuMapView: JimuMapView) => {
        try {
            await jimuMapView.view.when();

            const view = jimuMapView.view;

            view.popupEnabled = false;
            view.highlightOptions = {
                color: [0, 0, 0, 0],
                fillOpacity: 0,
                haloOpacity: 0
            };

            this.sketchLayer = new GraphicsLayer({ title: 'Sketch Layer', listMode: 'hide' });
            view.map.add(this.sketchLayer);

            this.sketchVM = new SketchViewModel({
                view: view,
                layer: this.sketchLayer,
                // Keep completed selection outlines and buffers fixed in place.
                updateOnGraphicClick: false
            });

            this.sketchVM.on("create", async (event: __esri.SketchViewModelCreateEvent) => {
                if (event.state === "cancel") {
                    this.setState({ isDrawing: false, currentTool: '' });
                    return;
                }
                if (event.state !== "complete") return;
                if (getSelectionMode(this.props.config) !== 'drawing') return;

                const { bufferDistance, bufferUnit } = this.state;
                const geometry = event.graphic.geometry;
                const dataLayer = this.getCurrentActiveLayer(); // Data layer (physical or owner)

                if (!geometry || !view || !dataLayer) {
                    this.setState({ isDrawing: false, currentTool: '' });
                    this.showMessage('error', 'No address data layer available for drawing selection.');
                    return;
                }

                this.sketchLayer!.removeAll();

                let bufferedGeometry = geometry;

                if (bufferDistance > 0) {
                    try {
                        const isGeographic = view.spatialReference?.isWGS84 || view.spatialReference?.isWebMercator;
                        let bufferResult = isGeographic
                            ? geometryEngine.geodesicBuffer(geometry, bufferDistance, bufferUnit as any)
                            : geometryEngine.buffer(geometry, bufferDistance, bufferUnit as any);

                        if (Array.isArray(bufferResult)) {
                            bufferResult = bufferResult[0];
                        }

                        bufferedGeometry = bufferResult;

                        this.sketchLayer!.add(new Graphic({
                            geometry: bufferedGeometry,
                            symbol: {
                                type: 'simple-fill',
                                color: [0, 0, 255, 0.1],
                                outline: { color: [0, 0, 255, 0.8], width: 2 }
                            }
                        }));
                    } catch (err) {
                        this.setState({ isDrawing: false, currentTool: '' });
                        this.showMessage('error', 'Error creating buffer geometry.');
                        return;
                    }
                } else {
                    const styledGraphic = new Graphic({
                        geometry: geometry,
                        symbol: this.getFallbackHighlightSymbol(geometry.type)
                    });
                    this.sketchLayer!.add(styledGraphic);
                    bufferedGeometry = geometry;
                }

                try {
                    // Drawings query the address layer directly, independent of feature selection.
                    const query = dataLayer.createQuery();
                    query.geometry = bufferedGeometry;
                    query.spatialRelationship = 'intersects';
                    query.returnGeometry = true;
                    query.outFields = ['*'];

                    // Get actual count first (not limited by maxRecordCount)
                    const actualCount = await dataLayer.queryFeatureCount(query);

                    const result = await dataLayer.queryFeatures(query);

                    if (getSelectionMode(this.props.config) !== 'drawing') return;

                    this.selectionFeatureCache.set(dataLayer, new Map(result.features.map(feature => [feature.attributes[dataLayer.objectIdField || 'OBJECTID'], feature])))
                    if (result.features && result.features.length > 0) {
                        this.selectionFeatureCache.set(dataLayer, new Map(result.features.map(feature => [feature.attributes[dataLayer.objectIdField || 'OBJECTID'], feature])))
                        await this.highlightSelectedFeatures(result.features, actualCount);
                    } else {
                        this.clearAllHighlights();
                    }

                    this.setState({
                        selectedGeometries: [bufferedGeometry],
                        selectedFeatureCount: actualCount || 0,
                        isDrawing: false,
                        currentTool: ''
                    });

                    this.showMessage('success', `${actualCount || 0} features selected and highlighted.`);
                } catch (err) {
                    this.showMessage('error', 'Failed to select features.');
                } finally {
                    this.setState({ isDrawing: false, currentTool: '' });
                }
            });

            this.findSelectedLayer(jimuMapView);
            this.setupGraphicsLayer(jimuMapView);

        } catch (error) {
            this.setState({
                mapConnectionStatus: 'error',
                errorMessage: 'Failed to initialize map features'
            });
        }
    }

    findSelectedLayer = (jimuMapView: JimuMapView) => {
        const { selectedLayerId, ownerLayerId, selectionLayerId } = this.props.config || {}
        const widgetId = this.props.id;

        console.log(`[Widget ${widgetId}] Finding layers - Physical ID: ${selectedLayerId}, Owner ID: ${ownerLayerId}, Selection ID: ${selectionLayerId}`)

        // Find physical address layer (data layer for physical addresses)
        if (selectedLayerId && jimuMapView.view) {
            const physicalLayer = jimuMapView.view.map.findLayerById(selectedLayerId)
            if (physicalLayer) {
                console.log(`[Widget ${widgetId}] Found physical layer:`, physicalLayer.title)
                this.setState({ selectedLayer: physicalLayer })
            } else {
                console.log(`[Widget ${widgetId}] Physical layer NOT found for ID: ${selectedLayerId}`)
            }
        }

        // Find owner address layer (data layer for owner addresses)
        if (ownerLayerId && jimuMapView.view) {
            const ownerLayer = jimuMapView.view.map.findLayerById(ownerLayerId)
            if (ownerLayer) {
                console.log(`[Widget ${widgetId}] Found owner layer:`, ownerLayer.title)
                this.setState({ ownerLayer: ownerLayer })
            } else {
                console.log(`[Widget ${widgetId}] Owner layer NOT found for ID: ${ownerLayerId}`)
            }
        }

        // Find selection layer (the layer you click on to get geometry)
        if (selectionLayerId && jimuMapView.view) {
            const selectionLayer = jimuMapView.view.map.findLayerById(selectionLayerId)
            if (selectionLayer) {
                console.log(`[Widget ${widgetId}] Found selection layer:`, selectionLayer.title)
                this.setState({ selectionLayer: selectionLayer }, () => this.resolveAttributeOptions())
            } else {
                console.log(`[Widget ${widgetId}] Selection layer NOT found for ID: ${selectionLayerId}`)
                // List all available layers to help debug
                console.log(`[Widget ${widgetId}] Available layers:`, jimuMapView.view.map.allLayers.map((l: any) => ({ id: l.id, title: l.title })).toArray())
            }
        }

        // Find selection layer for filtering
        if (selectionLayerId && jimuMapView.view) {
            const selectionLayer = jimuMapView.view.map.findLayerById(selectionLayerId)
            if (selectionLayer) {
                //console.log('Found selection layer:', selectionLayer.title)
                this.setState({ selectionLayer: selectionLayer }, () => this.resolveAttributeOptions())
            } else {
                //console.log('Selection layer not found')
            }
        }

        // If no specific owner layer is set, use the same layer for both
        if (!ownerLayerId && selectedLayerId) {
            const sharedLayer = jimuMapView.view.map.findLayerById(selectedLayerId)
            if (sharedLayer) {
                console.log(`[Widget ${widgetId}] Using shared layer for both address types:`, sharedLayer.title)
                this.setState({
                    selectedLayer: sharedLayer,
                    ownerLayer: sharedLayer
                })
            }
        }

        // If no specific selection layer is set, use the data layer as the selection layer
        if (!selectionLayerId && selectedLayerId) {
            const dataLayer = jimuMapView.view.map.findLayerById(selectedLayerId)
            if (dataLayer) {
                console.log(`[Widget ${widgetId}] Using data layer as selection layer:`, dataLayer.title)
                this.setState({ selectionLayer: dataLayer }, () => this.resolveAttributeOptions())
            }
        }

        // Resolve the values shown in the "Select by Attribute" dropdown
        if (selectedLayerId && jimuMapView.view) {
            const physicalLayer = jimuMapView.view.map.findLayerById(selectedLayerId)
            if (physicalLayer) {
                this.resolveAttributeOptions(physicalLayer)
            }
        }
    }

    private selectingQueryVersion = 0
    private attributeOptionsVersion = 0
    private attributeOptionsRequestVersion: number | null = null
    private attributeSearchTimer: ReturnType<typeof setTimeout>
    private attributeOptionsCursor: string | number | null = null
    // Resolved selection features are cached per address layer; ObjectIDs are
    // only unique within a layer, and exports can reuse these query results.
    private selectionFeatureCache = new Map<any, Map<any, any>>()

    cacheSelectedFeatures = (layer: any, features: any[]) => {
        if (!layer || !features?.length) return
        const objectIdField = layer.objectIdField || 'OBJECTID'
        let cached = this.selectionFeatureCache.get(layer)
        if (!cached) {
            cached = new Map<any, any>()
            this.selectionFeatureCache.set(layer, cached)
        }
        features.forEach(feature => {
            const id = feature.attributes?.[objectIdField]
            if (id !== null && id !== undefined) cached!.set(id, feature)
        })
    }

    getCachedSelectionFeatures = (layer: any): any[] | null => {
        const cached = this.selectionFeatureCache.get(layer)
        return cached ? Array.from(cached.values()) : null
    }

    getAttributeQueryConfig = () => {
        const config = this.props.config || {}
        return getSelectionMode(config) === 'features'
            ? { field: config.selectingAttributeField, values: config.selectingAttributeValues, layer: this.state.selectionLayer }
            : { field: config.attributeSelectionField, values: config.attributeSelectionValues, layer: this.state.selectedLayer }
    }

    // Configuration/layer changes invalidate pages without preloading a value list.
    resolveAttributeOptions = async (_physicalLayer?: any) => {
        ++this.attributeOptionsVersion
        clearTimeout(this.attributeSearchTimer)
        this.attributeSearchTimer = undefined
        this.attributeOptionsCursor = null
        this.setState({ attributeOptions: [], attributeOptionsLoading: false, attributeOptionsHasMore: true, attributeOptionsError: '' })
        if (this.state.attributeDropdownOpen) await this.loadAttributeOptions()
    }

    openAttributeDropdown = () => {
        this.setState({ attributeDropdownOpen: true }, () => {
            if (!this.state.attributeOptions.length) this.loadAttributeOptions()
        })
    }

    searchAttributeOptions = (text: string) => {
        ++this.attributeOptionsVersion
        clearTimeout(this.attributeSearchTimer)
        this.attributeOptionsCursor = null
        this.setState({ attributeFilter: text, attributeDropdownOpen: true, attributeOptions: [],
            attributeOptionsLoading: false, attributeOptionsHasMore: true, attributeOptionsError: '' })
        this.attributeSearchTimer = setTimeout(() => {
            this.attributeSearchTimer = undefined
            this.loadAttributeOptions()
        }, 250)
    }

    loadAttributeOptions = async () => {
        if (this.attributeOptionsRequestVersion === this.attributeOptionsVersion || this.state.attributeOptionsLoading || !this.state.attributeOptionsHasMore || this.attributeSearchTimer) return
        const { field, values: configuredValues, layer } = this.getAttributeQueryConfig()
        if (!field || !layer || !['attributes', 'features'].includes(getSelectionMode(this.props.config))) return
        const version = this.attributeOptionsVersion
        this.attributeOptionsRequestVersion = version
        const text = this.state.attributeFilter.trim()
        const cursor = this.attributeOptionsCursor
        this.setState({ attributeOptionsLoading: true, attributeOptionsError: '' })
        try {
            await layer.load?.()
            if (version !== this.attributeOptionsVersion) return
            const fieldInfo = layer.fields?.find(f => f.name === field)
            const numeric = ['oid', 'small-integer', 'integer', 'single', 'double', 'long', 'big-integer'].includes(fieldInfo?.type)
            const literal = (value: string | number) => numeric
                ? (String(value).trim() && Number.isFinite(Number(value)) ? String(Number(value)) : 'NULL')
                : "'" + String(value).replace(/'/g, "''") + "'"
            const clauses = [field + ' IS NOT NULL']
            if (!numeric) clauses.push(field + " <> ''")
            if (text) clauses.push(numeric ? field + ' = ' + literal(text) : 'UPPER(' + field + ") LIKE '%" + text.toUpperCase().replace(/'/g, "''") + "%'")
            const allowed: string[] = Array.isArray(configuredValues) ? configuredValues : (configuredValues as any)?.asMutable?.() || []
            if (allowed.length) clauses.push(field + ' IN (' + allowed.map(literal).join(', ') + ')')
            // Ordered continuation avoids the aggregated-query offset limitation of some services.
            if (cursor !== null) clauses.push(field + ' > ' + literal(cursor))
            const query = layer.createQuery()
            query.where = clauses.map(clause => '(' + clause + ')').join(' AND ')
            query.outFields = [field]
            query.returnDistinctValues = true
            query.orderByFields = [field + ' ASC']
            query.returnGeometry = false
            query.num = 50
            const result = await layer.queryFeatures(query)
            if (version !== this.attributeOptionsVersion) return
            const rows = (result.features || []).slice(0, 50)
            const values = rows.map(f => f.attributes[field]).filter(v => v !== null && v !== undefined)
            const lastValue = values.length ? values[values.length - 1] : null
            this.attributeOptionsCursor = lastValue
            this.setState({
                attributeOptions: Array.from(new Set<string>([...this.state.attributeOptions, ...values.map(String).filter(v => v.trim())])),
                attributeOptionsHasMore: lastValue !== null && lastValue !== cursor && (rows.length >= 50 || !!result.exceededTransferLimit)
            })
        } catch (error) {
            if (version === this.attributeOptionsVersion) this.setState({ attributeOptionsError: 'Unable to load values. Try again.' })
        } finally {
            if (this.attributeOptionsRequestVersion === version) this.attributeOptionsRequestVersion = null
            if (version === this.attributeOptionsVersion) this.setState({ attributeOptionsLoading: false })
        }
    }

    // Build a SQL "IN" clause from the currently checked attribute values.
    // Returns null when nothing is checked so callers can skip the attribute query.
    getAttributeWhereClause = (): string | null => {
        if (getSelectionMode(this.props.config) !== 'attributes') return null
        const field = this.props.config?.attributeSelectionField
        const values = this.state.selectedAttributeValues

        if (!field || !values || values.length === 0) {
            return null
        }

        const quoted = values
            .map(v => `'${`${v}`.replace(/'/g, "''")}'`)
            .join(', ')
        return `${field} IN (${quoted})`
    }

    // Toggle a value in the attribute dropdown, then refresh the highlights to
    // match the full current set of checked values.
    onAttributeValueToggle = (value: string, checked: boolean) => {
        if (getSelectionMode(this.props.config) === 'features') {
            const next = checked ? Array.from(new Set([...this.state.selectedAttributeValues, value]))
                : this.state.selectedAttributeValues.filter(v => v !== value)
            this.clearSelection()
            this.setState({ selectedAttributeValues: next }, () => this.selectFeaturesByAttribute(next))
            return
        }
        const current = this.state.selectedAttributeValues
        const next = checked
            ? [...current, value]
            : current.filter(v => v !== value)

        this.setState({ selectedAttributeValues: next }, () => {
            this.updateAttributeHighlights()
        })
    }

    // Attribute values identify selecting-layer geometries, never address-layer rows.
    selectFeaturesByAttribute = async (values: string[]) => {
        const version = ++this.selectingQueryVersion
        const { field, layer } = this.getAttributeQueryConfig()
        const dataLayer = this.getCurrentActiveLayer()
        if (!values.length || !field || !layer || !dataLayer) return
        try {
            await layer.load?.()
            const fieldInfo = layer.fields?.find(f => f.name === field)
            const numeric = ['oid', 'small-integer', 'integer', 'single', 'double', 'long', 'big-integer'].includes(fieldInfo?.type)
            const literals = values.map(value => {
                if (numeric) {
                    if (!value.trim() || !Number.isFinite(Number(value))) throw new Error('Invalid numeric value')
                    return String(Number(value))
                }
                return "'" + value.replace(/'/g, "''") + "'"
            })
            const features = await this.queryAllFeaturesWithPagination(undefined, layer, field + ' IN (' + literals.join(', ') + ')', true)
            const geometries: any[] = []
            const parcels = new Map<any, any>()
            const ids = new Set<string>()
            const queries: Promise<any[]>[] = []
            for (const feature of features) {
                if (version !== this.selectingQueryVersion) return
                let geometry = feature.geometry
                if (!geometry) continue
                if (this.state.bufferDistance > 0) {
                    const sr = geometry.spatialReference || this.state.mapView?.view.spatialReference
                    const result = sr?.isWGS84 || sr?.isWebMercator
                        ? geometryEngine.geodesicBuffer(geometry, this.state.bufferDistance, this.state.bufferUnit as any)
                        : geometryEngine.buffer(geometry, this.state.bufferDistance, this.state.bufferUnit as any)
                    geometry = Array.isArray(result) ? result[0] : result
                    if (!geometry) throw new Error('Unable to buffer feature')
                }
                geometries.push(geometry)
                ids.add(this.props.id + '_' + layer.id + '_' + feature.attributes[layer.objectIdField || 'OBJECTID'])
                queries.push(this.queryAllFeaturesWithPagination(geometry, dataLayer, undefined, true))
                if (queries.length === 3) {
                    const batch = await Promise.all(queries.splice(0))
                    batch.forEach(matches => matches.forEach(parcel => parcels.set(parcel.attributes[dataLayer.objectIdField || 'OBJECTID'], parcel)))
                }
            }
            if (queries.length) {
                const batch = await Promise.all(queries)
                batch.forEach(matches => matches.forEach(parcel => parcels.set(parcel.attributes[dataLayer.objectIdField || 'OBJECTID'], parcel)))
            }
            if (version !== this.selectingQueryVersion) return
            this.selectionFeatureCache.set(dataLayer, parcels)
            geometries.forEach(geometry => this.addSelectionGraphic(geometry))
            this.setState({ selectedGeometries: geometries, selectedFeatureIds: ids, selectedFeatureCount: parcels.size })
            if (parcels.size) await this.highlightSelectedFeatures(Array.from(parcels.values()), parcels.size, () => version === this.selectingQueryVersion)
            else this.showMessage('info', features.length ? 'No address features found around the selected features.' : 'No selecting-layer features match the selected values.')
        } catch (error) {
            if (version === this.selectingQueryVersion) this.showMessage('error', 'Unable to select nearby features. Please try again.')
        }
    }

    // Re-query the physical layer for all currently checked attribute values and
    // highlight the matching features. Clears prior attribute highlights first so
    // toggling never stacks duplicates. Geometry-selection highlights are untouched.
    updateAttributeHighlights = async () => {
        this.clearAttributeHighlights()

        const physicalLayer = this.state.selectedLayer
        const whereClause = this.getAttributeWhereClause()

        if (!whereClause || !physicalLayer || !this.state.mapView?.view) {
            return
        }

        try {
            const query = physicalLayer.createQuery()
            query.where = whereClause
            query.outFields = ['*']
            query.returnGeometry = true

            const actualCount = await physicalLayer.queryFeatureCount(query)
            const result = await physicalLayer.queryFeatures(query)

            if (result.features && result.features.length > 0) {
                await this.highlightAttributeFeatures(result.features, physicalLayer, actualCount)
            }
        } catch (error) {
            console.error('Error highlighting attribute features:', error)
            this.showMessage('warning', 'Could not highlight the selected values.')
        }
    }

    highlightAttributeFeatures = async (features: any[], layer: any, actualCount?: number) => {
        if (!this.state.mapView?.view || !layer || !features.length) {
            return
        }

        try {
            const originalVisibility = layer.visible
            if (!layer.visible) {
                layer.visible = true
            }

            const layerView = await this.state.mapView.view.whenLayerView(layer)

            if (!originalVisibility) {
                layer.visible = originalVisibility
            }

            if (layerView) {
                const highlightHandle = layerView.highlight(features)
                if (highlightHandle) {
                    this.setState({
                        attributeHighlightHandles: [...this.state.attributeHighlightHandles, highlightHandle]
                    })
                }
            }

            // Fallback visual graphics so the selection is visible even if the
            // native highlight is unavailable for this layer/view.
            this.addAttributeFallbackGraphics(features, layer)

            const displayCount = actualCount ?? features.length
            this.showMessage('success', `${displayCount} features highlighted`)
        } catch (error) {
            this.addAttributeFallbackGraphics(features, layer)
        }
    }

    addAttributeFallbackGraphics = (features: any[], layer: any) => {
        if (!features || !features.length || !this.state.graphicsLayer || !layer) {
            return
        }

        features.forEach(feature => {
            if (feature.geometry) {
                const highlightGraphic = new Graphic({
                    geometry: feature.geometry,
                    symbol: this.getFallbackHighlightSymbol(feature.geometry.type),
                    attributes: {
                        isAttributeHighlight: true,
                        originalObjectId: feature.attributes[layer.objectIdField]
                    }
                })
                this.state.graphicsLayer.add(highlightGraphic)
            }
        })
    }

    // Remove only the highlights created by attribute selection, leaving any
    // geometry-selection highlights in place.
    clearAttributeHighlights = () => {
        this.state.attributeHighlightHandles.forEach(handle => {
            if (handle && typeof handle.remove === 'function') {
                try {
                    handle.remove()
                } catch (error) {
                    // Handle silently
                }
            }
        })

        if (this.state.graphicsLayer) {
            const graphicsToRemove = this.state.graphicsLayer.graphics.filter((graphic: any) =>
                graphic.attributes && graphic.attributes.isAttributeHighlight
            )
            graphicsToRemove.forEach((graphic: any) => {
                this.state.graphicsLayer.remove(graphic)
            })
        }

        this.setState({ attributeHighlightHandles: [] })
    }

    setupGraphicsLayer = (jimuMapView: JimuMapView) => {
        const { enableGeometrySelection, enableAttributeSelection } = this.props.config || {}
        const selectionMode = getSelectionMode(this.props.config);
        const widgetId = this.props.id;

        console.log(`[Widget ${widgetId}] setupGraphicsLayer called, enableGeometrySelection: ${enableGeometrySelection}, enableAttributeSelection: ${enableAttributeSelection}, clickHandlerRegistered: ${this.clickHandlerRegistered}`)

        // Both selection modes need the graphics layer for fallback highlight visuals
        if (!enableGeometrySelection && !enableAttributeSelection) {
            console.log(`[Widget ${widgetId}] No selection modes enabled, skipping setup`)
            return
        }

        try {
            // Only create graphics layer if we don't have one
            if (!this.state.graphicsLayer) {
                // Use unique layer title per widget to avoid conflicts
                const graphicsLayer = new GraphicsLayer({
                    title: `Mailing Label Selection Graphics - ${widgetId}`,
                    listMode: 'hide'
                })
                jimuMapView.view.map.add(graphicsLayer)
                this.setState({ graphicsLayer })
                console.log(`[Widget ${widgetId}] Graphics layer created`)
            }

            // Click handler is only needed for geometry selection
            if (selectionMode !== 'features' || this.clickHandlerRegistered) {
                return
            }

            if (selectionMode === 'features') {
                // Register the click handler
                jimuMapView.view.on('click', (event: __esri.ViewClickEvent) => {
                    // Check if widget is in a state where it should process clicks
                    // Use props.state as a more reliable indicator than internal widgetOpen state
                    const isWidgetActive = this.props.state !== 'CLOSED' &&
                        getSelectionMode(this.props.config) === 'features' && this.state.selectionLayer;
                    console.log(`[Widget ${widgetId}] Click handler fired, widgetOpen: ${this.state.widgetOpen}, propsState: ${this.props.state}, isWidgetActive: ${isWidgetActive}`)

                    if (isWidgetActive) {
                        event.stopPropagation();
                        this.onMapClick(event);
                    }
                });
                this.clickHandlerRegistered = true;
                console.log(`[Widget ${widgetId}] Click handler registered successfully`)
            }

        } catch (error) {
            console.error(`[Widget ${widgetId}] Error in setupGraphicsLayer:`, error)
        }
    }

    startDrawing = (tool: 'polygon' | 'rectangle' | 'circle') => {
        if (!this.state.mapView?.view || this.state.isDrawing) {
            return
        }

        this.setState({
            isDrawing: true,
            currentTool: tool,
            drawingPoints: [],
            activeDrawingGraphics: []
        })

        this.clearDrawingHandlers()

        switch (tool) {
            case 'polygon':
                this.startPolygonDrawing()
                break
            case 'rectangle':
                this.startRectangleDrawing()
                break
            case 'circle':
                this.startCircleDrawing()
                break
        }
    }

    startPolygonDrawing = () => {
        const view = this.state.mapView!.view

        const clickHandler = view.on('click', (event: any) => {
            if (this.state.widgetOpen) {
                event.stopPropagation();
            }

            try {
                const mapPoint = view.toMap({
                    x: event.x,
                    y: event.y
                })

                if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                    const points = [...this.state.drawingPoints, [mapPoint.x, mapPoint.y]]
                    this.setState({ drawingPoints: points })

                    this.addPointGraphic(mapPoint)
                    this.updatePolygonPreview(points)
                }
            } catch (error) {
                // Handle silently
            }
        })

        const doubleClickHandler = view.on('double-click', (event: any) => {
            if (this.state.widgetOpen) {
                event.stopPropagation();
            }

            if (this.state.drawingPoints.length >= 3) {
                this.finishPolygonDrawing()
            } else {
                this.showMessage('warning', 'Need at least 3 points for a polygon')
                this.cancelDrawing()
            }
        })

        this.drawingHandlers = [clickHandler, doubleClickHandler]
    }

    startRectangleDrawing = () => {
        const view = this.state.mapView!.view
        let startPoint: any = null
        let isMouseDown = false

        const pointerDownHandler = view.on('pointer-down', (event: any) => {
            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                startPoint = mapPoint
                isMouseDown = true
            }
        })

        const pointerMoveHandler = view.on('pointer-move', (event: any) => {
            if (!isMouseDown || !startPoint) return

            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                this.updateRectanglePreview(startPoint, mapPoint)
            }
        })

        const pointerUpHandler = view.on('pointer-up', (event: any) => {
            if (!isMouseDown || !startPoint) return

            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                this.finishRectangleDrawing(startPoint, mapPoint)
            }
        })

        this.drawingHandlers = [pointerDownHandler, pointerMoveHandler, pointerUpHandler]
    }

    startCircleDrawing = () => {
        const view = this.state.mapView!.view
        let centerPoint: any = null
        let isMouseDown = false

        const pointerDownHandler = view.on('pointer-down', (event: any) => {
            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                centerPoint = mapPoint
                isMouseDown = true
            }
        })

        const pointerMoveHandler = view.on('pointer-move', (event: any) => {
            if (!isMouseDown || !centerPoint) return

            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                this.updateCirclePreview(centerPoint, mapPoint)
            }
        })

        const pointerUpHandler = view.on('pointer-up', (event: any) => {
            if (!isMouseDown || !centerPoint) return

            const mapPoint = view.toMap({
                x: event.x,
                y: event.y
            })
            if (mapPoint && mapPoint.x !== undefined && mapPoint.y !== undefined) {
                this.finishCircleDrawing(centerPoint, mapPoint)
            }
        })

        this.drawingHandlers = [pointerDownHandler, pointerMoveHandler, pointerUpHandler]
    }

    addPointGraphic = (point: any) => {
        if (!this.state.graphicsLayer) return

        const graphic = new Graphic({
            geometry: point,
            symbol: {
                type: 'simple-marker',
                color: [255, 255, 0, 0.8],
                size: 8,
                outline: {
                    color: [255, 255, 255],
                    width: 2
                }
            }
        })

        this.state.graphicsLayer.add(graphic)
        this.setState({
            activeDrawingGraphics: [...this.state.activeDrawingGraphics, graphic]
        })
    }

    updatePolygonPreview = (points: number[][]) => {
        if (!this.state.graphicsLayer || points.length < 2) return

        this.clearPreviewGraphics()

        const previewGraphic = new Graphic({
            geometry: {
                type: 'polyline',
                paths: [points],
                spatialReference: this.state.mapView!.view.spatialReference
            },
            symbol: {
                type: 'simple-line',
                color: [255, 255, 0, 0.8],
                width: 2,
                style: 'dash'
            }
        })

        this.state.graphicsLayer.add(previewGraphic)
        this.setState({
            activeDrawingGraphics: [...this.state.activeDrawingGraphics, previewGraphic]
        })
    }

    updateRectanglePreview = (startPoint: any, endPoint: any) => {
        if (!this.state.graphicsLayer) return

        this.clearPreviewGraphics()

        const rectangle = new Polygon({
            rings: [[
                [startPoint.x, startPoint.y],
                [endPoint.x, startPoint.y],
                [endPoint.x, endPoint.y],
                [startPoint.x, endPoint.y],
                [startPoint.x, startPoint.y]
            ]],
            spatialReference: this.state.mapView!.view.spatialReference
        })

        const previewGraphic = new Graphic({
            geometry: rectangle,
            symbol: {
                type: 'simple-fill',
                color: [255, 255, 0, 0.3],
                outline: {
                    color: [255, 255, 0, 0.8],
                    width: 2,
                    style: 'dash'
                }
            }
        })

        this.state.graphicsLayer.add(previewGraphic)
        this.setState({
            activeDrawingGraphics: [...this.state.activeDrawingGraphics, previewGraphic]
        })
    }

    updateCirclePreview = (center: any, radiusPoint: any) => {
        if (!this.state.graphicsLayer) return

        this.clearPreviewGraphics()

        const radius = Math.sqrt(
            Math.pow(radiusPoint.x - center.x, 2) +
            Math.pow(radiusPoint.y - center.y, 2)
        )

        const points = []
        const numPoints = 32
        for (let i = 0; i <= numPoints; i++) {
            const angle = (i / numPoints) * 2 * Math.PI
            const x = center.x + radius * Math.cos(angle)
            const y = center.y + radius * Math.sin(angle)
            points.push([x, y])
        }

        const circle = new Polygon({
            rings: [points],
            spatialReference: this.state.mapView!.view.spatialReference
        })

        const previewGraphic = new Graphic({
            geometry: circle,
            symbol: {
                type: 'simple-fill',
                color: [255, 255, 0, 0.3],
                outline: {
                    color: [255, 255, 0, 0.8],
                    width: 2,
                    style: 'dash'
                }
            }
        })

        this.state.graphicsLayer.add(previewGraphic)
        this.setState({
            activeDrawingGraphics: [...this.state.activeDrawingGraphics, previewGraphic]
        })
    }

    finishPolygonDrawing = () => {
        const points = this.state.drawingPoints
        if (points.length >= 3) {
            const closedPoints = [...points, points[0]]

            const polygon = new Polygon({
                rings: [closedPoints],
                spatialReference: this.state.mapView!.view.spatialReference
            })

            this.addSelectedGeometry(polygon)
        }

        this.clearDrawing()
    }

    finishRectangleDrawing = (startPoint: any, endPoint: any) => {
        const rectangle = new Polygon({
            rings: [[
                [startPoint.x, startPoint.y],
                [endPoint.x, startPoint.y],
                [endPoint.x, endPoint.y],
                [startPoint.x, endPoint.y],
                [startPoint.x, startPoint.y]
            ]],
            spatialReference: this.state.mapView!.view.spatialReference
        })

        this.addSelectedGeometry(rectangle)
        this.clearDrawing()
    }

    finishCircleDrawing = (center: any, radiusPoint: any) => {
        const radius = Math.sqrt(
            Math.pow(radiusPoint.x - center.x, 2) +
            Math.pow(radiusPoint.y - center.y, 2)
        )

        const points = []
        const numPoints = 32
        for (let i = 0; i <= numPoints; i++) {
            const angle = (i / numPoints) * 2 * Math.PI
            const x = center.x + radius * Math.cos(angle)
            const y = center.y + radius * Math.sin(angle)
            points.push([x, y])
        }

        const circle = new Polygon({
            rings: [points],
            spatialReference: this.state.mapView!.view.spatialReference
        })

        this.addSelectedGeometry(circle)
        this.clearDrawing()
    }

    clearPreviewGraphics = () => {
        if (this.state.activeDrawingGraphics.length > 0) {
            const lastGraphic = this.state.activeDrawingGraphics[this.state.activeDrawingGraphics.length - 1]
            if (this.state.graphicsLayer && lastGraphic) {
                this.state.graphicsLayer.remove(lastGraphic)
                this.setState({
                    activeDrawingGraphics: this.state.activeDrawingGraphics.slice(0, -1)
                })
            }
        }
    }

    clearDrawing = () => {
        this.clearDrawingHandlers()

        this.state.activeDrawingGraphics.forEach(graphic => {
            if (this.state.graphicsLayer) {
                this.state.graphicsLayer.remove(graphic)
            }
        })

        this.setState({
            isDrawing: false,
            currentTool: '',
            drawingPoints: [],
            activeDrawingGraphics: []
        })
    }

    cancelDrawing = () => {
        this.sketchVM?.cancel()
        this.clearDrawing()
    }

    clearDrawingHandlers = () => {
        this.drawingHandlers.forEach(handler => {
            if (handler && handler.remove) {
                handler.remove()
            }
        })
        this.drawingHandlers = []
    }

    onMapClick = async (event: any) => {
        if (getSelectionMode(this.props.config) !== 'features') return;
        const widgetId = this.props.id;

        // Get the selection layer (the layer you click on to get geometry)
        const selectionLayer = this.state.selectionLayer;
        // Get the data layer (the layer to query for mailing labels)
        const dataLayer = this.getCurrentActiveLayer();

        console.log(`[Widget ${widgetId}] onMapClick called`)
        console.log(`[Widget ${widgetId}] - selectionLayer: ${selectionLayer?.title || 'NULL'} (ID: ${selectionLayer?.id || 'N/A'})`)
        console.log(`[Widget ${widgetId}] - dataLayer: ${dataLayer?.title || 'NULL'}`)
        console.log(`[Widget ${widgetId}] - isDrawing: ${this.state.isDrawing}, propsState: ${this.props.state}`)

        // Check for required layers and that we're not currently drawing
        if (!selectionLayer || !dataLayer || this.state.isDrawing) {
            console.log(`[Widget ${widgetId}] onMapClick returning early - missing layer or drawing in progress`)
            return
        }

        if (getSelectionMode(this.props.config) === 'features') {
            try {
                const response = await this.state.mapView!.view.hitTest(event)

                console.log(`[Widget ${widgetId}] hitTest returned ${response.results.length} results`)

                if (response.results.length > 0) {
                    const graphicHits = response.results.filter(result => result.type === 'graphic')
                    console.log(`[Widget ${widgetId}] Graphic hits: ${graphicHits.length}`)

                    // Log all hit layers for debugging
                    graphicHits.forEach((hit, i) => {
                        const gh = hit as __esri.MapViewGraphicHit;
                        console.log(`[Widget ${widgetId}] Hit ${i}: layer=${gh.graphic?.layer?.id || 'unknown'}, looking for=${selectionLayer.id}`)
                    });

                    // Find a hit that matches our configured SELECTION layer ONLY
                    let matchingHit: __esri.MapViewGraphicHit | null = null;

                    for (const hit of graphicHits) {
                        const graphicHit = hit as __esri.MapViewGraphicHit

                        // STRICT CHECK: Only accept features from the configured SELECTION layer
                        if (graphicHit.graphic &&
                            graphicHit.graphic.layer &&
                            graphicHit.graphic.layer.id === selectionLayer.id) {
                            matchingHit = graphicHit;
                            console.log(`[Widget ${widgetId}] Found matching hit on selection layer!`)
                            break;
                        }
                    }

                    // If no matching hit found on the configured selection layer, ignore this click
                    if (!matchingHit) {
                        console.log(`[Widget ${widgetId}] No matching hit on selection layer, ignoring click`)
                        return;
                    }

                    const graphicHit = matchingHit;
                    const objectIdField = selectionLayer.objectIdField || 'OBJECTID';
                    const objectId = graphicHit.graphic.attributes[objectIdField];

                    if (objectId) {
                        // Create a unique ID for this selection (widgetId + selectionLayerId + objectId)
                        // Include widget ID to ensure each widget instance tracks its own selections
                        const featureId = `${this.props.id}_${selectionLayer.id}_${objectId}`;

                        // Check if this selection feature has already been used
                        if (this.state.selectedFeatureIds.has(featureId)) {
                            this.showMessage('warning', 'This selection area has already been used.');
                            return;
                        }

                        // Use the SELECTION layer's geometry for querying
                        const selectionGeometry = graphicHit.graphic.geometry;
                        const { bufferDistance, bufferUnit } = this.state;
                        const view = this.state.mapView!.view;

                        // Apply buffering logic to the selection geometry
                        let bufferedGeometry;
                        let queryGeometry;

                        if (bufferDistance > 0) {
                            try {
                                const isGeographic = view.spatialReference?.isWGS84 || view.spatialReference?.isWebMercator;
                                let bufferResult = isGeographic
                                    ? geometryEngine.geodesicBuffer(selectionGeometry, bufferDistance, bufferUnit as any)
                                    : geometryEngine.buffer(selectionGeometry, bufferDistance, bufferUnit as any);

                                if (Array.isArray(bufferResult)) {
                                    bufferResult = bufferResult[0];
                                }

                                bufferedGeometry = bufferResult;
                                queryGeometry = bufferedGeometry;

                                // Visualize the original selection feature boundary
                                this.sketchLayer!.add(new Graphic({
                                    geometry: selectionGeometry,
                                    symbol: {
                                        type: 'simple-fill',
                                        color: [255, 255, 0, 0.2],  // Yellow for original selection feature
                                        outline: { color: [255, 255, 0, 1], width: 2 }
                                    }
                                }));

                                // Visualize the buffered area
                                this.sketchLayer!.add(new Graphic({
                                    geometry: bufferedGeometry,
                                    symbol: {
                                        type: 'simple-fill',
                                        color: [0, 0, 255, 0.1],  // Blue for buffer
                                        outline: { color: [0, 0, 255, 0.8], width: 2 }
                                    }
                                }));
                            } catch (err) {
                                this.showMessage('error', 'Error creating buffer geometry.');
                                return;
                            }
                        } else {
                            // No buffer - use the selection feature's geometry directly
                            queryGeometry = selectionGeometry;
                            bufferedGeometry = selectionGeometry;

                            // Visualize the selection feature
                            this.sketchLayer!.add(new Graphic({
                                geometry: selectionGeometry,
                                symbol: {
                                    type: 'simple-fill',
                                    color: [255, 255, 0, 0.2],  // Yellow for selection feature
                                    outline: { color: [255, 255, 0, 1], width: 2 }
                                }
                            }));
                        }

                        // Mark this selection feature as used to prevent duplicates
                        this.setState({
                            selectedFeatureIds: new Set(this.state.selectedFeatureIds).add(featureId)
                        });

                        // Query the DATA layer using the selection geometry
                        const query = dataLayer.createQuery();
                        query.geometry = queryGeometry;
                        query.spatialRelationship = 'intersects';
                        query.outFields = ['*'];
                        query.returnGeometry = true;

                        // Get actual count first (not limited by maxRecordCount)
                        const actualCount = await dataLayer.queryFeatureCount(query);

                        const result = await dataLayer.queryFeatures(query);
                        if (result.features && result.features.length > 0) {
                            this.cacheSelectedFeatures(dataLayer, result.features)
                            // Highlight the data features that intersect with the selection geometry
                            await this.highlightSelectedFeatures(result.features, actualCount);
                        }

                        // Add the selection geometry for label generation
                        this.addSelectedGeometry(bufferedGeometry);
                    }
                }
            } catch (error) {
                // Handle silently
            }
        }
    }

    addSelectedGeometry = (geometry: any) => {
        if (!geometry) {
            return
        }

        const newGeometries = [...this.state.selectedGeometries, geometry]
        this.updateFeatureCount(newGeometries)
        this.addSelectionGraphic(geometry)

        this.setState({
            selectedGeometries: newGeometries
        })
    }

    addSelectionGraphic = (geometry: any) => {
        if (!this.state.graphicsLayer) return

        const graphic = new Graphic({
            geometry: geometry,
            symbol: {
                type: 'simple-fill',
                color: [0, 255, 255, 0.3],
                outline: {
                    color: [0, 255, 255, 0.8],
                    width: 2
                }
            }
        })

        this.state.graphicsLayer.add(graphic)
    }

    updateFeatureCount = async (geometries: any[]) => {
        const activeLayer = this.getCurrentActiveLayer();

        if (!activeLayer || geometries.length === 0) {
            this.setState({ selectedFeatureCount: 0 })
            return
        }

        try {
            let totalCount = 0

            for (const geometry of geometries) {
                if (this.isGeometryTooSmall(geometry)) {
                    continue
                }

                let geometryCount = 0

                try {
                    let queryGeometry = geometry
                    if (!geometry.spatialReference && this.state.mapView?.view?.spatialReference) {
                        queryGeometry = {
                            ...geometry,
                            spatialReference: this.state.mapView.view.spatialReference
                        }
                    }

                    const query = activeLayer.createQuery()
                    query.geometry = queryGeometry
                    query.spatialRelationship = 'intersects'
                    query.returnGeometry = false
                    query.num = 2000

                    const result = await activeLayer.queryFeatureCount(query)
                    geometryCount = result || 0
                } catch (queryError) {
                    try {
                        const simpleQuery = activeLayer.createQuery()
                        simpleQuery.returnGeometry = false
                        simpleQuery.num = 100

                        const allFeatures = await activeLayer.queryFeatures(simpleQuery)

                        let intersectCount = 0
                        if (allFeatures.features && allFeatures.features.length > 0) {
                            intersectCount = Math.min(allFeatures.features.length, 10)
                        }

                        geometryCount = intersectCount
                    } catch (fallbackError) {
                        geometryCount = 1
                    }
                }

                totalCount += geometryCount
            }

            this.setState({ selectedFeatureCount: totalCount })
        } catch (error) {
            this.setState({ selectedFeatureCount: 1 })
        }
    }

    isGeometryTooSmall = (geometry: any): boolean => {
        try {
            if (geometry.type === 'polygon' && geometry.rings && geometry.rings[0]) {
                const ring = geometry.rings[0]
                if (ring.length < 3) return true

                const firstPoint = ring[0]
                const allSame = ring.every((point: number[]) =>
                    Math.abs(point[0] - firstPoint[0]) < 0.1 &&
                    Math.abs(point[1] - firstPoint[1]) < 0.1
                )

                return allSame
            }
            return false
        } catch (error) {
            return false
        }
    }

    clearSelection = () => {
        ++this.selectingQueryVersion
        this.selectionFeatureCache.clear()
        if (this.state.isDrawing) {
            this.cancelDrawing()
        }

        if (this.state.graphicsLayer) {
            const graphicsToRemove = this.state.graphicsLayer.graphics.filter(graphic =>
                !graphic.attributes || !graphic.attributes.isHighlight
            );
            graphicsToRemove.forEach(graphic => {
                this.state.graphicsLayer.remove(graphic);
            });
        }

        if (this.sketchLayer) {
            this.sketchLayer.removeAll()
        }

        this.clearAllHighlights()
        this.clearAttributeHighlights()

        this.setState({
            selectedGeometries: [],
            selectedFeatureCount: 0,
            selectedFeatureIds: new Set<string>(),
            selectedAttributeValues: []
        })
    }

    toggleLayerVisibility = () => {
        if (this.state.selectedLayer) {
            const newVisibility = !this.state.selectedLayer.visible;
            this.state.selectedLayer.visible = newVisibility;
            this.showMessage('info', `Layer visibility: ${newVisibility ? 'ON' : 'OFF'}`);
        }
    }

    onLabelTypeChange = (newLabelType: 'physical' | 'owner') => {
        this.setState({ labelType: newLabelType });
        this.showMessage('info', `Switched to ${newLabelType === 'owner' ? 'Owner Address' : 'Physical Mailing Address'}.`);
    }

    getCurrentActiveLayer = () => {
        // Use the CORRECT layer based on address type (no more swapping)
        if (this.state.labelType === 'owner') {
            return this.state.ownerLayer || this.state.selectedLayer;
        } else {
            return this.state.selectedLayer;
        }
    }

    generateLabels = async () => {
        const currentLayer = this.getCurrentActiveLayer();

        if (!currentLayer) {
            this.showMessage('error', 'No layer selected for current address type')
            return
        }

        if (this.state.selectedGeometries.length === 0 && this.state.selectedAttributeValues.length === 0) {
            this.showConfirmDialog(
                'No selection made. Generate labels for ALL features in the layer?',
                () => this.executeGenerateLabels()
            )
            return
        }

        this.executeGenerateLabels()
    }

    executeGenerateLabels = async () => {
        if (getSelectionMode(this.props.config) === 'features' && this.state.selectedAttributeValues.length && !this.state.selectedGeometries.length) {
            this.showMessage('warning', 'Wait for a matching selection area before exporting.')
            return
        }
        this.setState({ isGenerating: true })

        try {
            const { selectedFields, ownerFields } = this.props.config || {}
            const currentLayer = this.getCurrentActiveLayer();

            if (!currentLayer) {
                this.showMessage('error', 'No layer available for current address type')
                return
            }

            // Use the CORRECT field mappings (remove the temporary swap)
            const fieldsToUse = this.state.labelType === 'owner' ? ownerFields : selectedFields;

            if (!fieldsToUse) {
                this.showMessage('error', `No ${this.state.labelType === 'owner' ? 'owner' : 'physical address'} fields configured`)
                return
            }

            // ... rest of the method remains the same
            let features = []

            const attributeWhere = this.getAttributeWhereClause()
            const hasGeometry = this.state.selectedGeometries.length > 0
            const hasAttribute = !!attributeWhere

            if (hasGeometry || hasAttribute) {
                const cachedSelection = hasGeometry && !hasAttribute ? this.getCachedSelectionFeatures(currentLayer) : null
                if (cachedSelection) features = cachedSelection
                // Geometry-based selection
                if (hasGeometry && !cachedSelection) {
                    for (const geometry of this.state.selectedGeometries) {
                        try {
                            if (this.isGeometryTooSmall(geometry)) {
                                continue
                            }

                            const geometryFeatures = await this.queryAllFeaturesWithPagination(geometry, currentLayer)
                            if (geometryFeatures && geometryFeatures.length > 0) {
                                features.push(...geometryFeatures)
                            }
                        } catch (geometryError) {
                            try {
                                const fallbackQuery = currentLayer.createQuery()
                                fallbackQuery.outFields = ['*']
                                fallbackQuery.returnGeometry = false
                                fallbackQuery.num = 50

                                const fallbackResult = await currentLayer.queryFeatures(fallbackQuery)
                                if (fallbackResult.features && fallbackResult.features.length > 0) {
                                    features.push(...fallbackResult.features.slice(0, 10))
                                }
                            } catch (fallbackError) {
                                // Handle silently
                            }
                        }
                    }
                }

                // Attribute-based selection (queries the physical address layer)
                if (hasAttribute) {
                    try {
                        const attributeFeatures = await this.queryAllFeaturesWithPagination(undefined, this.state.selectedLayer, attributeWhere)
                        if (attributeFeatures && attributeFeatures.length > 0) {
                            features.push(...attributeFeatures)
                        }
                    } catch (attributeError) {
                        this.showMessage('error', 'Unable to retrieve features for the selected values.')
                    }
                }

                // De-duplicate so overlapping geometry/attribute results are not double-counted
                if (features.length > 0) {
                    const objectIdField = currentLayer.objectIdField || 'OBJECTID'
                    const uniqueFeatures = new Map<any, any>()
                    features.forEach(feature => uniqueFeatures.set(feature.attributes[objectIdField], feature))
                    features = Array.from(uniqueFeatures.values())
                }
            } else {
                try {
                    features = await this.queryAllFeaturesWithPagination(undefined, currentLayer)
                } catch (allFeaturesError) {
                    this.showMessage('error', 'Unable to retrieve features from the layer')
                    return
                }
            }

            if (features.length === 0) {
                this.showMessage('warning', 'No features found in selection. The spatial query may have failed. Try selecting a larger area or use "Generate Labels" without a selection to get all features.')
                return
            }

            // Generate CSV with appropriate field handling
            this.generateCSV(features, fieldsToUse)

        } catch (error) {
            this.showMessage('error', 'Error generating mailing labels. This may be due to server connectivity issues. Please try again or contact support.')
        } finally {
            this.setState({ isGenerating: false })
        }
    }

    executeGeneratePDFLabels = async () => {
        if (getSelectionMode(this.props.config) === 'features' && this.state.selectedAttributeValues.length && !this.state.selectedGeometries.length) {
            this.showMessage('warning', 'Wait for a matching selection area before exporting.')
            return
        }
        this.setState({ isGenerating: true });

        try {
            const { selectedFields, ownerFields } = this.props.config || {}
            const activeLayer = this.getCurrentActiveLayer();

            // Use the CORRECT field mappings (remove the temporary swap)
            const fieldsToUse = this.state.labelType === 'owner' ? ownerFields : selectedFields;

            if (!fieldsToUse) {
                this.showMessage('error', `No ${this.state.labelType === 'owner' ? 'owner' : 'physical address'} fields configured`)
                return
            }

            if (!activeLayer) {
                this.showMessage('error', 'No layer available for current address type')
                return
            }

            let features = [];

            const attributeWhere = this.getAttributeWhereClause()
            const hasGeometry = this.state.selectedGeometries.length > 0
            const hasAttribute = !!attributeWhere

            if (hasGeometry || hasAttribute) {
                const cachedSelection = hasGeometry && !hasAttribute ? this.getCachedSelectionFeatures(activeLayer) : null
                if (cachedSelection) features = cachedSelection
                // Geometry-based selection
                if (hasGeometry && !cachedSelection) {
                    for (const geometry of this.state.selectedGeometries) {
                        try {
                            if (this.isGeometryTooSmall(geometry)) {
                                continue;
                            }

                            const geometryFeatures = await this.queryAllFeaturesWithPagination(geometry, activeLayer)
                            if (geometryFeatures && geometryFeatures.length > 0) {
                                features.push(...geometryFeatures);
                            }
                        } catch (geometryError) {
                            // Handle silently
                        }
                    }
                }

                // Attribute-based selection (queries the physical address layer)
                if (hasAttribute) {
                    try {
                        const attributeFeatures = await this.queryAllFeaturesWithPagination(undefined, this.state.selectedLayer, attributeWhere)
                        if (attributeFeatures && attributeFeatures.length > 0) {
                            features.push(...attributeFeatures);
                        }
                    } catch (attributeError) {
                        this.showMessage('error', 'Unable to retrieve features for the selected values.');
                    }
                }

                // De-duplicate so overlapping geometry/attribute results are not double-counted
                if (features.length > 0) {
                    const objectIdField = activeLayer.objectIdField || 'OBJECTID'
                    const uniqueFeatures = new Map<any, any>()
                    features.forEach(feature => uniqueFeatures.set(feature.attributes[objectIdField], feature))
                    features = Array.from(uniqueFeatures.values())
                }
            } else {
                try {
                    features = await this.queryAllFeaturesWithPagination(undefined, activeLayer)
                } catch (allFeaturesError) {
                    this.showMessage('error', 'Unable to retrieve features from the layer');
                    return;
                }
            }

            if (features.length === 0) {
                this.showMessage('warning', 'No features found in selection.');
                return;
            }

            // Generate PDF with appropriate field handling
            await this.generatePDF(features, fieldsToUse);

        } catch (error) {
            this.showMessage('error', 'PDF generation failed. Please try CSV export instead.');
        } finally {
            this.setState({ isGenerating: false });
        }
    };

    queryAllFeaturesWithPagination = async (geometry?: any, layer?: any, where?: string | null, returnGeometry = false): Promise<any[]> => {
        const targetLayer = layer || this.getCurrentActiveLayer();

        if (!targetLayer) {
            throw new Error('No layer available for query');
        }

        const maxFeatures = 40000;
        const pageSize = 2000;
        // Calculate max queries needed based on maxFeatures and pageSize
        const maxQueries = Math.ceil(maxFeatures / pageSize) + 5; // Add buffer for safety
        let allFeatures = [];
        let start = 0;
        let hasMoreFeatures = true;
        let queryCount = 0;

        // Get the actual total count first
        const countQuery = targetLayer.createQuery();
        countQuery.returnGeometry = false;
        if (geometry) {
            countQuery.geometry = geometry;
            countQuery.spatialRelationship = 'intersects';
        }
        if (where) {
            countQuery.where = where;
        }
        const actualTotal = await targetLayer.queryFeatureCount(countQuery);

        this.showMessage('info', `Starting query for ${actualTotal} records...`);

        while (hasMoreFeatures && allFeatures.length < maxFeatures && queryCount < maxQueries) {
            queryCount++;
            try {
                const query = targetLayer.createQuery();
                query.outFields = ['*'];
                query.returnGeometry = returnGeometry;
                query.start = start;
                query.num = Math.min(pageSize, maxFeatures - allFeatures.length);

                if (geometry) {
                    query.geometry = geometry;
                    query.spatialRelationship = 'intersects';
                }
                if (where) {
                    query.where = where;
                }

                const result = await targetLayer.queryFeatures(query);

                if (result.features && result.features.length > 0) {
                    allFeatures.push(...result.features);
                    start += result.features.length;

                    // Show progress AFTER adding features (cumulative total)
                    this.showMessage('info', `Querying... ${allFeatures.length}/${actualTotal} records (+${result.features.length})`);

                    if (result.features.length < pageSize || !result.exceededTransferLimit) {
                        hasMoreFeatures = false;
                    }
                } else {
                    hasMoreFeatures = false;
                }

                if (start > maxFeatures * 2) {
                    this.showMessage('warning', `Safety limit reached at ${allFeatures.length} records.`);
                    break;
                }
            } catch (error: any) {
                this.showMessage('error', `Query failed at batch ${queryCount}: ${error.message}`);

                if (start === 0) {
                    try {
                        this.showMessage('info', 'Trying fallback query without pagination...');
                        const simpleQuery = targetLayer.createQuery();
                        simpleQuery.outFields = ['*'];
                        simpleQuery.returnGeometry = returnGeometry;
                        simpleQuery.num = maxFeatures;

                        if (geometry) {
                            simpleQuery.geometry = geometry;
                            simpleQuery.spatialRelationship = 'intersects';
                        }

                        if (where) simpleQuery.where = where;
                        const fallbackResult = await targetLayer.queryFeatures(simpleQuery);
                        this.showMessage('info', `Fallback query returned ${fallbackResult.features?.length || 0} records`);
                        return fallbackResult.features || [];
                    } catch (fallbackError: any) {
                        this.showMessage('error', `Fallback query also failed: ${fallbackError.message}`);
                        throw fallbackError;
                    }
                } else {
                    break;
                }
            }
        }

        const finalCount = allFeatures.slice(0, maxFeatures).length;
        this.showMessage('success', `Query complete. ${finalCount} records ready for export.`);
        return allFeatures.slice(0, maxFeatures);
    }

    generatePDF = async (features: any[], selectedFields: any) => {
        if (!selectedFields) {
            this.showMessage('error', 'No mailing fields configured');
            return;
        }

        try {
            const originalCount = features.length;
            let validFeatures = [...features];
            let blankCount = 0;
            let duplicateCount = 0;

            // Filter out blank records (where all key address fields are empty) - if enabled
            if (this.state.filterBlankRecords) {
                const beforeBlankFilter = validFeatures.length;
                validFeatures = validFeatures.filter(feature => {
                    const attrs = feature.attributes;
                    return hasEmptyRecordFieldData(attrs, selectedFields);
                });
                blankCount = beforeBlankFilter - validFeatures.length;
            }

            // Deduplicate by all address fields - if enabled
            if (this.state.filterDuplicateNames) {
                const beforeDuplicateFilter = validFeatures.length;
                const seenAddresses = new Set<string>();
                validFeatures = validFeatures.filter(feature => {
                    const attrs = feature.attributes;
                    // Create a composite key from all address fields
                    const addressKey = ADDRESS_FIELDS.map(field => getAddressValue(attrs, selectedFields, field)).join('|').toLowerCase().trim();

                    if (seenAddresses.has(addressKey)) {
                        return false; // Skip duplicate address
                    }
                    seenAddresses.add(addressKey);
                    return true;
                });
                duplicateCount = beforeDuplicateFilter - validFeatures.length;
            }

            // Apply sorting if enabled
            validFeatures = this.sortFeatures(validFeatures);

            this.showMessage('info', `Preparing ${validFeatures.length} labels for printing...`);

            const pdfGenerator = new SimplePDFGenerator();

            // For simplified config, both owner and physical addresses use the same structure
            // No complex owner data processing needed
            pdfGenerator.generateLabelsPDF(validFeatures, selectedFields, this.state.labelFormat, this.state.fontSize);

            let filterInfo = '';
            if (blankCount > 0 || duplicateCount > 0) {
                const parts = [];
                if (blankCount > 0) parts.push(`${blankCount} blank`);
                if (duplicateCount > 0) parts.push(`${duplicateCount} duplicate`);
                filterInfo = ` (filtered ${parts.join(', ')})`;
            }
            this.showMessage('success', `Generated mailing_labels.pdf with ${validFeatures.length} labels${filterInfo}!`);

        } catch (error: any) {
            this.showMessage('error', `PDF generation failed: ${error.message}`);
        }
    };

    formatAddressLines = (attributes: any, selectedFields: any) => {
        const lines = []

        const name = getAddressValue(attributes, selectedFields, 'name')
        if (name) lines.push(name)

        const company = getAddressValue(attributes, selectedFields, 'company')
        if (company) lines.push(company)

        const addr1 = getAddressValue(attributes, selectedFields, 'address1')
        if (addr1) lines.push(addr1)

        const addr2 = getAddressValue(attributes, selectedFields, 'address2')
        if (addr2) lines.push(addr2)

        const city = getAddressValue(attributes, selectedFields, 'city')
        const state = getAddressValue(attributes, selectedFields, 'state')
        const zip = getAddressValue(attributes, selectedFields, 'zip')

        let cityStateZip = ''
        if (city) cityStateZip += city
        if (state) {
            if (cityStateZip) cityStateZip += ', '
            cityStateZip += state
        }
        if (zip) {
            if (cityStateZip) cityStateZip += ' '
            cityStateZip += zip
        }

        if (cityStateZip) lines.push(cityStateZip)

        const country = getAddressValue(attributes, selectedFields, 'country')
        if (country) lines.push(country)

        return lines.filter(line => line.trim())
    }

    generateCSV = (features: any[], selectedFields: any) => {
        if (!selectedFields && !this.state.exportAllFields) {
            this.showMessage('error', 'No mailing fields configured');
            return;
        }

        const originalCount = features.length;
        let validFeatures = [...features];
        let blankCount = 0;
        let duplicateCount = 0;

        // Filter out blank records (where all key address fields are empty) - if enabled
        if (this.state.filterBlankRecords) {
            const beforeBlankFilter = validFeatures.length;
            validFeatures = validFeatures.filter(feature => {
                const attrs = feature.attributes;
                return hasEmptyRecordFieldData(attrs, selectedFields);
            });
            blankCount = beforeBlankFilter - validFeatures.length;
        }

        // Deduplicate by all address fields - if enabled
        if (this.state.filterDuplicateNames) {
            const beforeDuplicateFilter = validFeatures.length;
            const seenAddresses = new Set<string>();
            validFeatures = validFeatures.filter(feature => {
                const attrs = feature.attributes;
                // Create a composite key from all address fields
                const addressKey = ADDRESS_FIELDS.map(field => getAddressValue(attrs, selectedFields, field)).join('|').toLowerCase().trim();

                if (seenAddresses.has(addressKey)) {
                    return false; // Skip duplicate address
                }
                seenAddresses.add(addressKey);
                return true;
            });
            duplicateCount = beforeDuplicateFilter - validFeatures.length;
        }

        // Apply sorting if enabled
        validFeatures = this.sortFeatures(validFeatures);

        let headers: string[];
        let csvContent: string[];

        if (this.state.exportAllFields && validFeatures.length > 0) {
            // Export all fields - use all attribute keys from the first feature
            const allFieldNames = Object.keys(validFeatures[0].attributes);
            headers = allFieldNames;
            csvContent = [headers.join(',')];

            validFeatures.forEach(feature => {
                const attrs = feature.attributes;
                const row = allFieldNames.map(fieldName => {
                    const value = attrs[fieldName];
                    return value !== null && value !== undefined ? value : '';
                });
                const csvRow = row.map(value => `"${(value || '').toString().replace(/"/g, '""')}"`);
                csvContent.push(csvRow.join(','));
            });
        } else {
            // Export only configured mailing fields
            headers = ['Name', 'Address1', 'Address2', 'City', 'State', 'Zip', 'Country', 'Company'];
            csvContent = [headers.join(',')];

            validFeatures.forEach(feature => {
                const attrs = feature.attributes;
                const row = [
                    getAddressValue(attrs, selectedFields, 'name'),
                    getAddressValue(attrs, selectedFields, 'address1'),
                    getAddressValue(attrs, selectedFields, 'address2'),
                    getAddressValue(attrs, selectedFields, 'city'),
                    getAddressValue(attrs, selectedFields, 'state'),
                    getAddressValue(attrs, selectedFields, 'zip'),
                    getAddressValue(attrs, selectedFields, 'country'),
                    getAddressValue(attrs, selectedFields, 'company')
                ];

                const csvRow = row.map(value => `"${(value || '').toString().replace(/"/g, '""')}"`);
                csvContent.push(csvRow.join(','));
            });
        }

        const csvString = csvContent.join('\n');
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);

        const filename = this.getUniqueFilename('mailing_labels', '.csv');

        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', filename);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        const fieldType = this.state.exportAllFields ? 'all fields' : 'mailing label fields';
        let filterInfo = '';
        if (blankCount > 0 || duplicateCount > 0) {
            const parts = [];
            if (blankCount > 0) parts.push(`${blankCount} blank`);
            if (duplicateCount > 0) parts.push(`${duplicateCount} duplicate`);
            filterInfo = ` (filtered ${parts.join(', ')})`;
        }
        this.showMessage('success', `Generated ${filename} with ${validFeatures.length} records${filterInfo}!`);
    };

    activateDrawTool = (tool: 'point' | 'polyline' | 'polygon' | 'rectangle' | 'circle') => {
        if (getSelectionMode(this.props.config) !== 'drawing' || !this.sketchVM || !this.state.mapView) {
            return;
        }

        this.clearSelection();

        this.setState({ currentTool: tool, isDrawing: true });

        this.sketchVM.create(tool);
    };

    getUniqueFilename = (baseName: string, extension: string) => {
        return baseName + extension
    }

    sortFeatures = (features: any[]): any[] => {
        const sortField = this.props.config?.sortField;
        if (!this.state.sortAlphabetically || !sortField) {
            return features;
        }

        return [...features].sort((a, b) => {
            const valueA = (a.attributes[sortField] || '').toString().toLowerCase();
            const valueB = (b.attributes[sortField] || '').toString().toLowerCase();
            return valueA.localeCompare(valueB);
        });
    }

    getSortFieldAlias = (): string => {
        const sortField = this.props.config?.sortField;
        if (!sortField) return '';

        const currentLayer = this.getCurrentActiveLayer();
        if (currentLayer?.fields) {
            const field = currentLayer.fields.find((f: any) => f.name === sortField);
            if (field) {
                return field.alias || field.name;
            }
        }
        return sortField;
    }

    render() {
        const { useMapWidgetIds, selectedFields, ownerFields, enabledAddressTypes, attributeSelectionLabel } = this.props.config || {};
        const selectionMode = getSelectionMode(this.props.config);
        const enableGeometrySelection = selectionMode === 'features' || selectionMode === 'drawing';
        const enableAttributeSelection = selectionMode === 'attributes';
        const mapWidgetId = useMapWidgetIds?.[0] || null;

        // Determine which address types are enabled
        const physicalEnabled = enabledAddressTypes?.physical !== false;
        const ownerEnabled = enabledAddressTypes?.owner === true;
        const showAddressTypeSelection = physicalEnabled && ownerEnabled; // Only show selection if both are enabled

        // FIXED: Use the CORRECT layer based on address type (removed the swap)
        const currentLayer = this.state.labelType === 'owner' ?
            (this.state.ownerLayer || this.state.selectedLayer) :  // For owner address, use owner layer
            this.state.selectedLayer; // For physical address, use physical layer

        // FIXED: Use the CORRECT field configurations (removed the swap)
        const currentFields = this.state.labelType === 'owner' ? ownerFields : selectedFields;

        let configuredFields = [];
        if (currentFields) {
            // Layer-based field mappings (same structure for both physical and owner)
            configuredFields = [
                {
                    label: 'Name',
                    value: currentFields.useCustomName
                        ? `Custom: "${currentFields.nameCustomText || 'Not set'}"`
                        : (currentFields.name || 'Not configured')
                },
                { label: 'Address1', value: currentFields.address1 || 'Not configured' },
                { label: 'City', value: currentFields.city || 'Not configured' },
                { label: 'State', value: currentFields.state || 'Not configured' },
                { label: 'Zip', value: currentFields.zip || 'Not configured' }
            ];
        }

        const labelFormatOptions = [
            { value: 'avery5160', label: 'Avery 5160 (2⅝" × 1", 30 labels)' },
            { value: 'avery5161', label: 'Avery 5161 (4" × 1", 20 labels)' },
            { value: 'avery5162', label: 'Avery 5162 (4" × 1⅓", 14 labels)' },
            { value: 'avery5163', label: 'Avery 5163 (4" × 2", 10 labels)' },
            { value: 'avery5164', label: 'Avery 5164 (3⅓" × 4", 6 labels)' }
        ] as const;

        const drawTools = [
            { tool: 'point', icon: PinIcon, label: 'Point' },
            { tool: 'polyline', icon: LineIcon, label: 'Line' },
            { tool: 'polygon', icon: PolygonIcon, label: 'Polygon' },
            { tool: 'rectangle', icon: RectangleIcon, label: 'Rectangle' },
            { tool: 'circle', icon: CircleIcon, label: 'Circle' }
        ];

        return jsx('div', { style: { height: '100%', padding: '12px', background: '#fff', overflowY: 'auto', fontFamily: 'Avenir Next, Arial, sans-serif' } },
            jsx('h2', { style: { margin: '0 0 12px', fontSize: '18px', color: '#323232', fontWeight: '600' } }, this.props.config?.widgetTitle || 'Mailing Labels'),

            mapWidgetId && jsx(JimuMapViewComponent, { useMapWidgetId: mapWidgetId, onActiveViewChange: this.onActiveViewChange }),

            // jsx('div', { style: { margin: '12px 0', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
            //     jsx('div', { style: { fontWeight: '600', color: '#495057' } }, `Selected Layer: ${currentLayer?.title || 'No layer selected'}`),
            //     configuredFields.length > 0 && jsx('ul', { style: { margin: '8px 0 0 16px', padding: 0, color: '#6c757d' } },
            //         configuredFields.map((field, i) => jsx('li', { key: i }, `${field.label}: ${field.value}`))
            //     )
            // ),

            // Label Type Selection - Only show if both address types are enabled
            showAddressTypeSelection && jsx('div', { style: { marginBottom: '12px', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
                jsx('div', { style: { fontWeight: '600', marginBottom: '8px', color: '#495057' } }, 'Label Type'),
                jsx('div', { style: { display: 'flex', gap: '8px' } },
                    jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' } },
                        jsx('input', {
                            type: 'radio',
                            name: `labelType-${this.props.id}`,
                            value: 'owner',
                            checked: this.state.labelType === 'owner',
                            onChange: (e) => {
                                if (e.target.value !== this.state.labelType) {
                                    this.onLabelTypeChange(e.target.value as 'physical' | 'owner');
                                }
                            }
                        }),
                        jsx('span', { style: { fontSize: '14px' } }, 'Owner Address')
                    ),
                    jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' } },
                        jsx('input', {
                            type: 'radio',
                            name: `labelType-${this.props.id}`,
                            value: 'physical',
                            checked: this.state.labelType === 'physical',
                            onChange: (e) => {
                                if (e.target.value !== this.state.labelType) {
                                    this.onLabelTypeChange(e.target.value as 'physical' | 'owner');
                                }
                            }
                        }),
                        jsx('span', { style: { fontSize: '14px' } }, 'Physical Mailing Address')
                    )
                )
            ),

            enableGeometrySelection && currentLayer && jsx('div', { style: { marginBottom: '16px', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
                jsx('div', { style: { fontWeight: '600', marginBottom: '8px', color: '#495057' } }, selectionMode === 'drawing' ? 'Select by drawing' : 'Select by features'),
                selectionMode === 'drawing' && jsx('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' } },
                    drawTools.map(({ tool, icon, label }) =>
                        jsx(Button, {
                            type: this.state.currentTool === tool ? 'primary' : 'default',
                            size: 'sm',
                            key: tool,
                            onClick: () => this.activateDrawTool(tool as "polygon" | "point" | "rectangle" | "circle" | "polyline"),
                            disabled: this.state.isDrawing && this.state.currentTool !== tool,
                            title: label
                        },
                            jsx('img', { src: icon, alt: label, style: { width: '16px', height: '16px' } })
                        )
                    )
                ),
                jsx('div', { style: { fontSize: '12px', marginBottom: '4px', color: '#495057' } }, 'Buffer Distance (Optional):'),
                jsx('div', { style: { display: 'flex', gap: '4px', alignItems: 'center' } },
                    jsx('input', {
                        type: 'number',
                        min: 0,
                        value: this.state.bufferDistance.toString(),
                        onChange: e => this.setState({ bufferDistance: Math.max(0, Number(e.target.value) || 0) }),
                        style: { width: '5em', padding: '4px', borderRadius: '4px' },
                        title: 'Buffer distance'
                    }),
                    jsx('select', {
                        value: this.state.bufferUnit,
                        onChange: e => this.setState({ bufferUnit: e.target.value }),
                        style: { padding: '4px', fontSize: '12px', borderRadius: '4px' }
                    }, ['feet', 'meters', 'kilometers', 'miles'].map(u => jsx('option', { key: u, value: u }, u)))
                ),
                this.state.isDrawing && jsx(Alert, { type: 'warning', size: 'small', style: { marginTop: '8px' } },
                    `🎨 Drawing ${this.state.currentTool}. Press ESC to cancel.`)
            ),

            this.state.selectedGeometries.length > 0 && jsx('div', { style: { padding: '8px', background: '#d4edda', border: '1px solid #c3e6cb', borderRadius: '4px', color: '#155724', marginBottom: '12px' } },
                `${this.state.selectedGeometries.length} selection area(s), ${this.state.selectedFeatureCount} features`
            ),

            // Select by Attribute
            (enableAttributeSelection && this.state.selectedLayer || selectionMode === 'features' && this.props.config?.selectingAttributeField && this.state.selectionLayer) && jsx('div', { style: { marginBottom: '16px', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
                jsx('div', { style: { fontWeight: '600', marginBottom: '8px', color: '#495057' } }, selectionMode === 'features' ? this.props.config?.selectingAttributeLabel || 'Find selecting features by attribute' : attributeSelectionLabel || 'Select by Attribute'),
                jsx('div', { style: { position: 'relative' } },
                        // Text input: type to filter, or click the caret to open the list
                        jsx('div', { style: { display: 'flex', alignItems: 'center', border: '1px solid #ccc', borderRadius: '4px', background: '#fff' } },
                            jsx('input', {
                                type: 'text',
                                value: this.state.attributeFilter,
                                placeholder: this.state.selectedAttributeValues.length > 0
                                    ? `${this.state.selectedAttributeValues.length} selected — type to filter...`
                                    : 'Type to filter or click to select...',
                                onChange: (e) => this.searchAttributeOptions(e.target.value),
                                onFocus: this.openAttributeDropdown,
                                onClick: this.openAttributeDropdown,
                                style: { flex: 1, padding: '6px 8px', fontSize: '13px', border: 'none', borderRadius: '4px', outline: 'none', background: 'transparent' }
                            }),
                            jsx('span', {
                                onClick: () => this.state.attributeDropdownOpen ? this.setState({ attributeDropdownOpen: false }) : this.openAttributeDropdown(),
                                style: { padding: '0 8px', color: '#6c757d', cursor: 'pointer', userSelect: 'none' }
                            }, this.state.attributeDropdownOpen ? '▲' : '▼')
                        ),
                        this.state.attributeDropdownOpen && jsx('div', {
                            onScroll: (e) => {
                                const list = e.currentTarget
                                if (list.scrollHeight - list.scrollTop - list.clientHeight < 60) this.loadAttributeOptions()
                            },
                            style: { maxHeight: '220px', overflowY: 'auto', border: '1px solid #ccc', borderTop: 'none', borderRadius: '0 0 4px 4px', background: '#fff', padding: '8px' }
                        },
                            (() => {
                                const filtered = this.state.attributeOptions
                                if (filtered.length === 0 && !this.state.attributeOptionsLoading && !this.state.attributeOptionsError) {
                                    return jsx('div', { style: { fontSize: '13px', color: '#6c757d' } }, `No values match "${this.state.attributeFilter}".`)
                                }
                                return filtered.map((value, idx) => {
                                    const checked = this.state.selectedAttributeValues.indexOf(value) !== -1
                                    return jsx('label', {
                                        key: idx,
                                        style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '6px', fontSize: '13px', color: '#495057' }
                                    },
                                        jsx('input', {
                                            type: 'checkbox',
                                            checked: checked,
                                            onChange: (e) => this.onAttributeValueToggle(value, e.target.checked)
                                        }),
                                        jsx('span', null, value)
                                    )
                                })
                            })(),
                            this.state.attributeOptionsLoading && jsx('div', { role: 'status' }, 'Loading values...'),
                            this.state.attributeOptionsError && jsx(Button, { size: 'sm', onClick: () => this.loadAttributeOptions() }, this.state.attributeOptionsError),
                            !this.state.attributeOptionsLoading && !this.state.attributeOptionsError && this.state.attributeOptionsHasMore && this.state.attributeOptions.length > 0 && jsx(Button, { size: 'sm', onClick: () => this.loadAttributeOptions() }, 'Load more')
                        )
                    )
            ),

            jsx('div', { style: { marginBottom: '12px', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
                jsx('div', { style: { fontWeight: '600', marginBottom: '4px', color: '#495057' } }, 'Label Format & Font'),
                jsx('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
                    jsx('select', {
                        value: this.state.labelFormat,
                        onChange: e => this.setState({ labelFormat: e.target.value as LabelFormat }),
                        style: { flex: 1, padding: '6px', fontSize: '12px', borderRadius: '4px' }
                    }, labelFormatOptions.map(o => jsx('option', { key: o.value, value: o.value }, o.label))),
                    jsx('select', {
                        value: this.state.fontSize.toString(),
                        onChange: e => this.setState({ fontSize: parseInt(e.target.value) }),
                        style: { width: '80px', padding: '6px', fontSize: '12px', borderRadius: '4px' }
                    }, [8, 9, 10, 11, 12, 14, 16].map(size => jsx('option', { key: size, value: size.toString() }, `${size}pt`)))
                )
            ),

            // Export Options
            jsx('div', { style: { marginBottom: '12px', padding: '8px', background: '#f9f9f9', borderRadius: '4px', border: '1px solid #e0e0e0' } },
                jsx('div', { style: { fontWeight: '600', marginBottom: '8px', color: '#495057' } }, 'Export Options'),
                jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '6px' } },
                    jsx('input', {
                        type: 'checkbox',
                        checked: this.state.filterBlankRecords,
                        onChange: (e) => this.setState({ filterBlankRecords: e.target.checked })
                    }),
                    jsx('span', { style: { fontSize: '14px', color: '#495057' } },
                        'Remove empty records')
                ),
                jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '6px' } },
                    jsx('input', {
                        type: 'checkbox',
                        checked: this.state.filterDuplicateNames,
                        onChange: (e) => this.setState({ filterDuplicateNames: e.target.checked })
                    }),
                    jsx('span', { style: { fontSize: '14px', color: '#495057' } },
                        'Remove duplicate addresses')
                ),
                jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginBottom: '6px' } },
                    jsx('input', {
                        type: 'checkbox',
                        checked: this.state.exportAllFields,
                        onChange: (e) => this.setState({ exportAllFields: e.target.checked })
                    }),
                    jsx('span', { style: { fontSize: '14px', color: '#495057' } },
                        'Export all fields (CSV only)')
                ),
                jsx('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', cursor: this.props.config?.sortField ? 'pointer' : 'not-allowed', opacity: this.props.config?.sortField ? 1 : 0.5 } },
                    jsx('input', {
                        type: 'checkbox',
                        checked: this.state.sortAlphabetically,
                        disabled: !this.props.config?.sortField,
                        onChange: (e) => this.setState({ sortAlphabetically: e.target.checked })
                    }),
                    jsx('span', { style: { fontSize: '14px', color: '#495057' } },
                        this.props.config?.sortField
                            ? (this.props.config?.sortCheckboxLabel || `Sort A-Z by ${this.getSortFieldAlias()}`)
                            : 'Sort A-Z (configure sort field in settings)')
                )
            ),

            // Action Buttons
            jsx('div', { style: { display: 'flex', gap: '12px', flexWrap: 'wrap', margin: '16px 0' } },
                jsx(Button, {
                    type: 'default', size: 'lg', onClick: this.generateLabels,
                    disabled: this.state.isGenerating, title: 'Generate CSV',
                    style: { background: 'transparent', border: '1px solid #ccc', padding: '12px', borderRadius: '8px', cursor: this.state.isGenerating ? 'not-allowed' : 'pointer' }
                },
                    jsx('img', { src: CsvIcon, alt: 'CSV', style: { width: '24px', height: '24px' } })
                ),
                jsx(Button, {
                    type: 'default', size: 'lg', onClick: this.executeGeneratePDFLabels,
                    disabled: this.state.isGenerating, title: 'Generate PDF',
                    style: { background: 'transparent', border: '1px solid #ccc', padding: '12px', borderRadius: '8px', cursor: this.state.isGenerating ? 'not-allowed' : 'pointer' }
                },
                    jsx('img', { src: PdfIcon, alt: 'PDF', style: { width: '24px', height: '24px' } })
                ),
                jsx(Button, {
                    type: 'default', size: 'lg', onClick: this.clearSelection,
                    disabled: !this.state.selectedGeometries.length && !this.state.selectedAttributeValues.length && !this.state.isDrawing,
                    title: 'Clear Selection',
                    style: {
                        background: 'transparent',
                        border: '1px solid #ccc',
                        padding: '12px',
                        borderRadius: '8px',
                        cursor: (!this.state.selectedGeometries.length && !this.state.selectedAttributeValues.length && !this.state.isDrawing) ? 'not-allowed' : 'pointer',
                        opacity: (!this.state.selectedGeometries.length && !this.state.selectedAttributeValues.length && !this.state.isDrawing) ? 0.5 : 1
                    }
                },
                    jsx('img', { src: TrashIcon, alt: 'Clear', style: { width: '24px', height: '24px' } })
                )
            ),

            this.state.userMessage.type && jsx(Alert, { type: this.state.userMessage.type, style: { position: 'fixed', top: '16px', right: '16px', zIndex: 9999, pointerEvents: 'none' } }, this.state.userMessage.text),

            this.state.showConfirmDialog.show && jsx('div', { style: { padding: '8px', background: '#f9f9f9', border: '1px solid #dee2e6', borderRadius: '4px' } },
                jsx('div', { style: { marginBottom: '8px', fontWeight: '600' } }, this.state.showConfirmDialog.message),
                jsx('div', { style: { display: 'flex', gap: '4px' } },
                    jsx(Button, { type: 'primary', size: 'sm', onClick: this.confirmAndExecute }, 'Yes'),
                    jsx(Button, { type: 'default', size: 'sm', onClick: this.hideConfirmDialog }, 'Cancel')
                )
            )
        );
    }
}
