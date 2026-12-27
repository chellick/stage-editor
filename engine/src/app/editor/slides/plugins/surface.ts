/** Properties that can cross the QuickJS boundary. Only explicitly named members on
 * previously issued objects are addressed. No object paths, arbitrary keys or callbacks. */
function keys(value: string) {
  return new Set(value.trim().split(/\s+/))
}
export const apiKeys = keys(`
  currentPage root viewport util variables motion
  createSlide createSlideRow getSlideGrid setSlideGrid
  getNodeById getNodeByIdAsync setCurrentPageAsync loadAllPagesAsync loadFontAsync listAvailableFontsAsync getFontFamilyVariationAxes
  createRectangle createEllipse createLine createPolygon createStar createVector createFrame createText
  createSection createComponent createShapeWithText createConnector createComponentFromNode
  createNodeFromSvg combineAsVariants group ungroup flatten subtract union intersect exclude
  createImage createImageAsync createVideoAsync getImageByHash base64Encode base64Decode
  createPaintStyle createTextStyle createEffectStyle createGridStyle getStyleById getStyleByIdAsync
  getLocalTextStyles getLocalPaintStyles getLocalGridStyles getLocalEffectStyles
  getLocalTextStylesAsync getLocalPaintStylesAsync getLocalGridStylesAsync getLocalEffectStylesAsync
  moveLocalPaintStyleAfter moveLocalTextStyleAfter moveLocalGridStyleAfter moveLocalEffectStyleAfter
`)
export const createLayers = keys(`
  createRectangle createEllipse createLine createPolygon createStar createVector createFrame createText
  createSection createComponent createShapeWithText createConnector createNodeFromSvg
`)
const identity = keys(`
  id type text authorName removed parent children documentColorProfile absoluteTransform absoluteBoundingBox
  absoluteRenderBounds width height absoluteRenderBounds inferredAutoLayout guides
  getSlideTransition setSlideTransition getPluginData setPluginData getPluginDataKeys
  setSharedPluginData getSharedPluginData getSharedPluginDataKeys getCSSAsync exportAsync
  resize resizeWithoutConstraints rescale remove clone insertChild appendChild findAllWithCriteria
  getMainComponentAsync mainComponent createInstance detachInstance swapComponent resetOverrides
  setProperties componentProperties variantProperties componentPropertyDefinitions componentPropertyReferences overrides removeOverrides
  addComponentProperty editComponentProperty deleteComponentProperty
  getRangeAllFontNames getRangeFontName getRangeFontSize getRangeFontWeight getRangeTextStyleId
  getRangeTextCase getRangeTextDecoration getRangeFills getRangeFillStyleId getRangeLineHeight
  getRangeIndentation getRangeParagraphIndent getRangeListSpacing getRangeParagraphSpacing
  setRangeIndentation setRangeParagraphIndent setRangeListSpacing setRangeParagraphSpacing
  getRangeLetterSpacing getRangeListOptions getStyledTextSegments getRangeHyperlink
  setRangeFontName setRangeFontSize setRangeLineHeight setRangeLetterSpacing setRangeTextCase
  setRangeTextDecoration setRangeFills setRangeFillStyleId setRangeFillStyleIdAsync
  setRangeTextStyleId setRangeTextStyleIdAsync setRangeListOptions setRangeHyperlink
  setFillStyleIdAsync setStrokeStyleIdAsync setTextStyleIdAsync setEffectStyleIdAsync setGridStyleIdAsync
  insertCharacters deleteCharacters hasMissingFont fontWeight
  outlineStroke setVectorNetworkAsync setBoundVariable boundVariables resolvedVariableModes explicitVariableModes
  clearExplicitVariableModeForCollection setExplicitVariableModeForCollection
  getSizeAsync getBytesAsync hash
  variableCollectionId defaultModeId modes variableIds valuesByMode resolvedType key remote
  setValueForMode removeMode addMode renameMode resolveForConsumer getPublishStatusAsync
  zoom center bounds scrollAndZoomIntoView
  playheadPosition figmaAnimationStyles physicalSpringToNormalized
  rgb rgba solidPaint normalizeMarkdown markdownToRichText
  getLocalVariables getLocalVariablesAsync createVariable getVariableById getVariableByIdAsync
  createVariableCollection getVariableCollectionById getVariableCollectionByIdAsync
  getLocalVariableCollections getLocalVariableCollectionsAsync
  setBoundVariableForPaint setBoundVariableForEffect setBoundVariableForLayoutGrid
  createVariableAlias createVariableAliasByIdAsync loadAsync
`)
export const writable = keys(`
  name x y rotation relativeTransform opacity visible locked expanded isSkippedSlide selection
  backgrounds fills strokes strokeWeight strokeAlign strokeJoin strokeCap dashPattern miterLimit
  strokeTopWeight strokeRightWeight strokeBottomWeight strokeLeftWeight
  strokeStyleId fillStyleId effectStyleId gridStyleId blendMode effects cornerRadius cornerSmoothing
  topLeftRadius topRightRadius bottomLeftRadius bottomRightRadius clipsContent constraints
  minWidth maxWidth minHeight maxHeight layoutGrids layoutMode paddingLeft paddingRight paddingTop paddingBottom
  itemSpacing counterAxisSpacing layoutAlign layoutGrow layoutWrap layoutPositioning layoutSizingHorizontal
  layoutSizingVertical primaryAxisSizingMode counterAxisSizingMode primaryAxisAlignItems
  counterAxisAlignItems counterAxisAlignContent itemReverseZIndex strokesIncludedInLayout
  characters fontSize fontName hyperlink textAlignHorizontal textAlignVertical textAutoResize letterSpacing
  lineHeight paragraphIndent paragraphSpacing listSpacing textCase textDecoration textStyleId
  textTruncation maxLines indentListItems hangingPunctuation hangingList
  isMask maskType exportSettings arcData pointCount innerRadius vectorNetwork vectorPaths
  authorVisible isWideWidth shapeType connectorStart connectorEnd connectorStartStrokeCap connectorEndStrokeCap connectorLineType
  paints description descriptionMarkdown scopes hiddenFromPublishing zoom center
`)
export const members = new Set([...identity, ...writable])
export const stageKeys = keys(
  'currentSlide getNotes setNotes setCurrentSlide getSelectedSlides getMediaInputs placeMedia setMedia'
)
export const badKey = (key: string) =>
  key === '__proto__' || key === 'prototype' || key === 'constructor'

export const slideApiKeys = new Set([
  'createChart',
  'createTable',
  'getData',
  'setData',
  'animate',
  'getAnimation',
  'setTransition',
  'getTransition',
  'setLink',
  'getLink',
  'setMediaAppearance',
  'getMediaAppearance',
  'setPlayback',
  'getPlayback',
  'createInteraction',
  'getInteraction',
  'getTheme',
  'setTheme',
  'getThemeNames'
])
