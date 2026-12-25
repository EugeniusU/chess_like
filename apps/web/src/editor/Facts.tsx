/**
 * What the engine found out about a variant's starting position, as short lines. Shown by the
 * editor's feedback panel and by the page of a shared variant.
 */
import type { ValidationFacts, VariantInfo } from '@chesslike/engine';
import { resultText } from '../gameText';
import { indexVariant, sideName } from '../variantInfo';

const count = (n: number, thing: string): string => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** "8×8 board", "6 piece types", "White moves first", "20 legal moves at the start". */
export function factTexts(facts: ValidationFacts, info: VariantInfo): string[] {
  const index = indexVariant(info);
  const texts = [
    `${facts.files}×${facts.ranks} board`,
    count(facts.pieceTypes, 'piece type'),
    `${sideName(index, facts.sideToMove)} moves first`,
    `${count(facts.legalMoves, 'legal move')} at the start`,
  ];
  if (facts.resultAtStart !== null) texts.push(`The game is over at the start. ${resultText(index, facts.resultAtStart)}.`);
  return texts;
}

export function Facts({ facts, info }: { facts: ValidationFacts; info: VariantInfo }) {
  return (
    <ul className="facts">
      {factTexts(facts, info).map((text) => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}
