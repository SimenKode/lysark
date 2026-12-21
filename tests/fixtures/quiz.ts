// A quiz for the tests, with neutral content.
import { richText } from '../../src/shared/format/factory';
import type { QuizElement } from '../../src/shared/format/schema';

/** A quiz with the answers "Svar 1", "Svar 2" ... (o1, o2 ...), the ones in `right` being right. */
export function testQuiz(
  count: number,
  right: number[],
  more: Partial<QuizElement> = {},
): QuizElement {
  return {
    id: 'quiz',
    type: 'quiz',
    form: 'choice',
    question: richText('Spørsmål 1'),
    options: Array.from({ length: count }, (_, i) => ({
      id: `o${i + 1}`,
      content: richText(`Svar ${i + 1}`),
      correct: right.includes(i + 1),
    })),
    explanation: richText('Forklaring A'),
    box: { x: 120, y: 250, w: 1100, h: 600, rotation: 0 },
    ...more,
  };
}

/** True or false, with or without saying which. */
export function testTrueFalse(answer?: boolean, more: Partial<QuizElement> = {}): QuizElement {
  return testQuiz(0, [], {
    form: 'trueFalse',
    ...(answer === undefined ? {} : { answer }),
    ...more,
  });
}
