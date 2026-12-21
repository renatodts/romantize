/** The frame is upright. A photo that is not would lose the candle's sides, so it is shown whole. */
export const fillsFrame = ({ width, height }: { width: number; height: number }) => width / height <= 0.85;
