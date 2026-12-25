import type { VariantInfo } from '@chesslike/engine';
import { Dialog, SeatSetup } from '../components/Dialog';
import { useGameSeats } from '../gameSeats';
import type { SeatSpec } from '../protocol';

interface PlayDialogProps {
  /** The variant's name, for the title. */
  variantName: string;
  sides: VariantInfo['sides'];
  onStart(seats: Record<string, SeatSpec>): void;
  onClose(): void;
}

/** Who plays which side before a game of variant data starts. The rows start from the seats of the game in progress. */
export function PlayDialog({ variantName, sides, onStart, onClose }: PlayDialogProps) {
  const currentSeats = useGameSeats();

  return (
    <Dialog title={`Play ${variantName}`} className="dialog-narrow" onClose={onClose}>
      <SeatSetup sides={sides} currentSeats={currentSeats} onCancel={onClose} onStart={onStart} />
    </Dialog>
  );
}
