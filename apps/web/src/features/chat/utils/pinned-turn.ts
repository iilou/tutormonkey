export type TurnBox = {
  id: string;
  questionBottom: number;
  bottom: number;
};

const PINNED_ROW_HEIGHT = 44;

export function findPinnedTurnId(boxes: TurnBox[], viewTop: number): string | null {
  const firstReadable = viewTop + PINNED_ROW_HEIGHT;
  const turnInView = boxes.find((box) => box.bottom > firstReadable);
  if (!turnInView || turnInView.questionBottom > viewTop) {
    return null;
  }
  return turnInView.id;
}
