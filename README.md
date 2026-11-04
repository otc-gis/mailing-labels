# Mailing Labels Widget for ArcGIS Experience Builder

A powerful ArcGIS Experience Builder widget that allows users to generate mailing labels from feature layer data. Create professional CSV exports and print-ready PDF labels in standard Avery formats directly from your web maps.

## Features

### 🏷️ **Label Generation**
- **CSV Export**: Generate comma-separated files for mail merge or data import
- **PDF Labels**: Create print-ready labels in standard Avery formats
- **Multiple Formats**: Support for Avery 5160, 5161, 5162, 5163, and 5164 label sheets
- **Customizable Font Size**: Adjust text size from 8pt to 16pt for optimal readability

### 🎯 **Feature Selection**
- **Interactive Drawing**: Draw selection areas using polygon, rectangle, or circle tools
- **Click Selection**: Click individual features to add to selection
- **Buffer Support**: Add buffer zones around drawn areas (feet, meters, kilometers, miles)
- **Visual Feedback**: Selected features are highlighted with enhanced visualization
- **Combined Selection**: Mix drawing and clicking for precise feature targeting

### 🗺️ **Map Integration**
- **Layer Visibility Toggle**: Control layer visibility without affecting selection
- **Popup Suppression**: Clean interface with disabled map popups during widget use
- **Multi-Geometry Support**: Works with point, line, and polygon feature layers
- **Spatial Reference Aware**: Handles different coordinate systems automatically

### ⚙️ **Configuration Options**
- **Field Mapping**: Map layer attributes to mailing label fields (Name, Address1, Address2, City, State, Zip)
- **Selection Methods**: Choose between click-only, draw-only, or combined selection
- **Layer Selection**: Configure which layers to use for address data
- **Real-time Preview**: See selection count and highlighted features instantly

## Installation

1. Download the widget files and place them in your ArcGIS Experience Builder custom widgets directory:
   ```
   <Experience Builder Install>/client/your-extensions/widgets/mailing-labels/
   ```

2. Install the widget's jsPDF dependency in the Experience Builder `client` directory (not inside the widget folder):
   ```bash
   cd <Experience Builder Install>/client
   npm install jspdf@^3.0.3
   ```
   This is required when setting up the widget in a fresh Experience Builder installation. The widget imports jsPDF as an npm module, so the client build must be able to resolve it.

3. The widget structure should look like:
   ```
   mailing-labels/
   ├── src/
   │   ├── runtime/
   │   │   ├── assets/
   │   │   │   ├── circle.svg
   │   │   │   ├── csv.svg
   │   │   │   ├── line.svg
   │   │   │   ├── pdf.svg
   │   │   │   ├── pin.svg
   │   │   │   ├── polygon.svg
   │   │   │   ├── rectangle.svg
   │   │   │   └── trash.svg
   │   │   ├── translations/
   │   │   │   └── default.ts
   │   │   └── widget.tsx
   │   └── setting/
   │       ├── translations/
   │       │   └── default.ts
   │       ├── setting.tsx
   │       └── style.css
   ├── config.ts
   ├── config.json
   ├── icon.svg
   ├── manifest.json
   ├── package.json
   └── README.md
   ```

4. Restart ArcGIS Experience Builder Developer Edition

## Configuration

### Step 1: Basic Setup
1. Add the Mailing Labels widget to your Experience Builder app
2. In the widget settings, select your Map Widget
3. Choose the feature layer containing your address data
4. Wait for layers to load (may take up to 30 seconds for complex maps)

### Step 2: Field Mapping
Map your layer's attribute fields to the mailing label components:
- **Name**: Recipient name field
- **Address1**: Primary address line
- **Address2**: Secondary address line (apartment, unit, etc.)
- **City**: City field
- **State**: State/Province field
- **Zip**: Postal code field

### Step 3: Selection Options
- **Enable Geometry Selection**: Toggle drawing and click selection tools
- **Selection Method**: 
  - *Click to Select*: Click individual features
  - *Draw Selection Area*: Use drawing tools only
  - *Both*: Combine clicking and drawing (recommended)

## Usage

### Basic Workflow
1. **Open the Widget**: Click the mailing labels widget to activate
2. **Select Features**: Use one or more methods:
   - Click individual features on the map
   - Draw selection areas (polygon, rectangle, circle)
   - Add buffer distances to drawn areas
3. **Generate Labels**: 
   - Click the CSV icon for spreadsheet export
   - Click the PDF icon for print-ready labels
4. **Clear Selection**: Use the trash icon to start over

### Drawing Tools
- **Point**: Place individual points (not typically used for mailing labels)
- **Line**: Draw line features for linear selection
- **Polygon**: Draw custom polygons around target areas
- **Rectangle**: Quick rectangular selection
- **Circle**: Circular selection areas

### Buffer Options
Add buffer distances to drawn selections:
- Supported units: feet, meters, kilometers, miles
- Useful for selecting all addresses within a certain distance of a drawn area
- Example: Draw a line along a street and add a 100-foot buffer to select nearby addresses

### Label Formats
Choose from standard Avery formats:
- **Avery 5160**: 2⅝" × 1", 30 labels per sheet (most common)
- **Avery 5161**: 4" × 1", 20 labels per sheet
- **Avery 5162**: 4" × 1⅓", 14 labels per sheet
- **Avery 5163**: 4" × 2", 10 labels per sheet
- **Avery 5164**: 3⅓" × 4", 6 labels per sheet (large format)

## Technical Requirements

### ArcGIS Experience Builder
- Compatible with ArcGIS Experience Builder Developer Edition
- Requires Map widget with feature layers
- Tested with ArcGIS Online and Portal for ArcGIS

### Browser Support
- Modern browsers with ES6+ support
- PDF generation requires popup permissions
- CSV download uses standard browser download functionality

### Feature Layer Requirements
- Must be feature layers (not map image layers)
- Requires read access to layer attributes
- Geometry required for spatial selection features

## Advanced Features

### Error Handling
- Graceful fallback when spatial queries fail
- User-friendly error messages for configuration issues
- Automatic retry logic for map connection issues

### Performance Optimization
- Query result limiting (500 features per geometry, 1000 total)
- Efficient highlight management to prevent memory leaks
- Optimized drawing tools for smooth interaction

### Accessibility
- Keyboard support (ESC to cancel operations)
- Clear visual feedback for all user actions
- Screen reader friendly button labels and descriptions

## Troubleshooting

### Common Issues

**"No layers found"**
- Ensure your map widget contains feature layers
- Wait up to 30 seconds for layer loading
- Use the "Refresh Layers" button in settings

**"Selection not working"**
- Verify layer visibility is enabled
- Check that features exist in the selected area
- Try using a larger buffer distance

**"PDF won't generate"**
- Enable popups in your browser
- Check that field mapping is complete
- Ensure selected features have address data

**"Highlighting not visible"**
- Layer may be invisible - use the visibility toggle
- Fallback highlighting uses yellow/red graphics
- Clear selection and try again

### Performance Tips
- Limit selections to reasonable numbers of features (< 1000)
- Use smaller buffer distances for better performance
- Close other browser tabs when generating large label sets

## Development

### Architecture
- **widget.tsx**: Main widget component with map interaction logic
- **setting.tsx**: Configuration interface for administrators
- **SimplePDFGenerator**: Custom PDF generation class for Avery formats
- **State Management**: React state for UI, map view integration for spatial operations

### Key Dependencies
- ArcGIS API for JavaScript (included with Experience Builder)
- Esri geometry engine for spatial operations
- Browser APIs for file download and print functions

### Customization
The widget can be extended to support:
- Additional label formats
- Custom field layouts
- Integration with external mailing services
- Batch processing workflows

## License

This project is licensed under the Apache License 2.0 - see [LICENSE](LICENSE) for the license text.

Ensure compliance with your ArcGIS licensing terms when deploying in production environments.

## Support

For technical support and feature requests:
1. Check the browser console for detailed error messages
2. Verify your ArcGIS Experience Builder version compatibility
3. Test with a simple feature layer to isolate configuration issues
4. Review the troubleshooting section above

---

*Built for ArcGIS Experience Builder - Empowering organizations to create targeted mailing campaigns from their spatial data.*

## Build and packaging

The runtime imports jsPDF as an npm module. Experience Builder's webpack build bundles it into the compiled widget output; it is not loaded from a CDN at runtime. The ExB client build environment must have `jspdf` available (this repository's ExB client declares it in `client/package.json`). Build the extension with the Experience Builder client build process before distributing it. Include the compiled widget output and any shared chunks it references from `dist/widgets/chunks`, along with `manifest.json`, `config.json`, icons, README, and LICENSE. Source-only installs in another ExB client must install the declared jsPDF dependency before compiling.
