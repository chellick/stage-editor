// CPU-only path operations for workers. Importing the complete renderer also
// initializes font shaping and layout engines, which these operations do not use.
export {
  offsetVector,
  type OffsetContour,
  type VectorOffset,
  type OffsetResult
} from '#core/canvas/vector-tools/offset'
