import type { Card, CardSection } from '@chesslike/engine';

/** The sections of the rule cards, in the order they are shown. */
const SECTIONS: readonly { section: CardSection; title: string }[] = [
  { section: 'board', title: 'Board' },
  { section: 'pieces', title: 'Pieces' },
  { section: 'turns', title: 'Turns' },
  { section: 'winning', title: 'Winning' },
  { section: 'special', title: 'Special rules' },
];

/** The sentences of a card's text: one per line, as they are shown. */
function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => sentence !== '');
}

interface RuleCardsProps {
  cards: readonly Card[];
  /** The heading level of the section titles: one below the title the cards sit under. */
  heading?: 'h2' | 'h3';
}

/** A variant as rule cards: grouped by section, each card a bold title and its sentences. */
export function RuleCards({ cards, heading = 'h3' }: RuleCardsProps) {
  const Heading = heading;
  return (
    <div className="rule-cards">
      {SECTIONS.map(({ section, title }) => {
        const group = cards.filter((card) => card.section === section);
        if (group.length === 0) return null;
        return (
          <section key={section} className="rule-group">
            <Heading className="rule-group-title">{title}</Heading>
            <ul className="rule-list">
              {group.map((card, i) => (
                <li key={`${card.title}-${i}`} className="rule-card">
                  {/* A card named like its section needs no title of its own: the section's says it. */}
                  {card.title !== title && <strong className="rule-card-title">{card.title}</strong>}
                  {sentences(card.text).map((sentence, j) => (
                    <span key={j} className="rule-sentence">
                      {sentence}
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
