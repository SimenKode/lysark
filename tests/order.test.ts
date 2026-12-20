// The order of the lecture: slides and whole chapters that are moved, where a
// new chapter begins, and which chapters stay folded in the list after a
// change. A lecture is written here as a line: "[X] A B [Y] C a" is the
// chapter X with the slides A and B, and the chapter Y with C and A shown
// once more. No window is used.
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { newProject, newScene } from '../src/shared/format/factory';
import type { Project, Scene } from '../src/shared/format/schema';
import {
  canMoveChapter,
  chapterStarts,
  foldsAfter,
  moveChapter,
  moveSlide,
  newChapterPlace,
  sectionOf,
  sections,
  stepPlace,
  type Place,
} from '../src/shared/layout/order';
import { chapters } from '../src/shared/layout/slides';
import { placeTracks, schedule } from '../src/shared/render/clock';
import { cloneScene } from '../src/renderer/src/ops';

/** The slides of a line. Capital letters are slides, small ones are the same slides once more. */
function slides(line: string): Scene[] {
  let chapter: string | undefined;
  const scenes: Scene[] = [];
  for (const word of line.split(' ').filter(Boolean)) {
    const heading = /^\[(.*)\]$/.exec(word);
    if (heading) {
      chapter = heading[1]!;
      continue;
    }
    const of = word.toUpperCase();
    const scene = newScene('content', of);
    scene.id = word;
    if (word !== of) scene.repeat = { of, shown: [] };
    else if (chapter !== undefined) scene.chapter = chapter;
    if (word === of) chapter = undefined;
    scenes.push(scene);
  }
  return scenes;
}

/** The line of the slides, with the headings where the list shows them. */
const line = (scenes: ReadonlyArray<Scene>): string =>
  sections(scenes)
    .flatMap((part) => [
      ...(part.chapter === null ? [] : [`[${part.name}]`]),
      ...part.scenes.map((s) => s.id),
    ])
    .join(' ');

/** The line after a step up or down, with the name of a chapter that went. */
function step(before: string, id: string, delta: -1 | 1): string {
  const scenes = slides(before);
  const place = stepPlace(scenes, id, delta);
  if (!place) return 'stands';
  const moved = moveSlide(scenes, id, place);
  if (!moved) return 'unchanged';
  return line(scenes) + (moved.emptied === undefined ? '' : ` -${moved.emptied}`);
}

function put(before: string, id: string, to: Place): string {
  const scenes = slides(before);
  const moved = moveSlide(scenes, id, to);
  if (!moved) return 'unchanged';
  return line(scenes) + (moved.emptied === undefined ? '' : ` -${moved.emptied}`);
}

function shift(before: string, chapter: string, to: -1 | 1 | string | null): string {
  const scenes = slides(before);
  return moveChapter(scenes, chapter, to) ? line(scenes) : 'unchanged';
}

describe('sections', () => {
  it('always begins with what stands before the first chapter', () => {
    const named = (text: string) => sections(slides(text)).map((p) => [p.chapter, p.scenes.length]);
    expect(named('')).toEqual([[null, 0]]);
    expect(named('A B')).toEqual([[null, 2]]);
    expect(named('[X] A B')).toEqual([
      [null, 0],
      ['A', 2],
    ]);
    expect(named('A [X] B a [Y] C')).toEqual([
      [null, 1],
      ['B', 2],
      ['C', 1],
    ]);
  });

  it('counts a repeat before a heading to the section before it, as the contents do', () => {
    const scenes = slides('[X] A a [Y] B');
    expect(sectionOf(scenes, 'a')!.name).toBe('X');
    expect(chapters(scenes).map((c) => [c.name, c.first, c.last])).toEqual([
      ['X', 0, 1],
      ['Y', 2, 2],
    ]);
    expect(sectionOf(scenes, 'nowhere')).toBeUndefined();
  });
});

describe('a slide that is moved a step', () => {
  it('changes places with its neighbour inside a chapter', () => {
    expect(step('[X] A B C', 'B', 1)).toBe('[X] A C B');
    expect(step('[X] A B C', 'C', -1)).toBe('[X] A C B');
  });

  it('leaves the heading where it is when the first slide of a chapter goes down', () => {
    expect(step('[X] A B C', 'A', 1)).toBe('[X] B A C');
    expect(step('[X] A B C', 'B', -1)).toBe('[X] B A C');
  });

  it('goes over the heading to the chapter before, as the last there', () => {
    expect(step('[X] A [Y] B C', 'B', -1)).toBe('[X] A B [Y] C');
    expect(step('A [X] B C', 'B', -1)).toBe('A B [X] C');
  });

  it('goes over the heading to the next chapter, as the first there', () => {
    expect(step('[X] A B [Y] C', 'B', 1)).toBe('[X] A [Y] B C');
    expect(step('A B [X] C', 'B', 1)).toBe('A [X] B C');
  });

  it('stands before the first chapter when the very first slide goes up from it', () => {
    expect(step('[X] A B', 'A', -1)).toBe('A [X] B');
    expect(step('A [X] B', 'A', -1)).toBe('stands');
  });

  it('has nowhere to go at the ends of the lecture', () => {
    expect(step('A B', 'A', -1)).toBe('stands');
    expect(step('A B', 'B', 1)).toBe('stands');
    expect(step('[X] A [Y] B', 'B', 1)).toBe('stands');
    expect(step('A', 'nowhere', 1)).toBe('stands');
  });

  it('takes an emptied chapter away, and says its name', () => {
    expect(step('[X] A [Y] B [Z] C', 'B', -1)).toBe('[X] A B [Z] C -Y');
    expect(step('[X] A [Y] B [Z] C', 'B', 1)).toBe('[X] A [Z] B C -Y');
    expect(step('[X] A [Y] B', 'A', -1)).toBe('A [Y] B -X');
    // A chapter without a name is said too.
    expect(step('[] A [Y] B', 'A', 1)).toBe('[Y] A B -');
  });

  it('puts only the marks in order when no slide changes place', () => {
    const scenes = slides('[X] A [Y] B C');
    moveSlide(scenes, 'B', { chapter: 'A', at: 1 });
    expect(scenes.map((s) => s.id)).toEqual(['A', 'B', 'C']);
    expect(scenes.map((s) => s.chapter)).toEqual(['X', undefined, 'Y']);
    expect('chapter' in scenes[1]!).toBe(false);
  });
});

describe('repeats', () => {
  it('never begin a chapter: one that comes first belongs to the section before', () => {
    expect(step('[X] A [Y] B a C', 'a', -1)).toBe('[X] A a [Y] B C');
    expect(step('[X] A a [Y] B C', 'a', 1)).toBe('[X] A [Y] B a C');
    expect(put('[X] A [Y] B C a', 'a', { chapter: 'B', at: 0 })).toBe('[X] A a [Y] B C');
  });

  it('are passed by the slides like any other', () => {
    expect(step('[X] A a B', 'B', -1)).toBe('[X] A B a');
    expect(step('[X] A b [Y] B', 'B', -1)).toBe('[X] A b B -Y');
    // What is left first under the heading is a repeat: the chapter begins on the next slide.
    expect(step('[X] A [Y] B a C', 'B', -1)).toBe('[X] A B a [Y] C');
    expect(step('[X] A a B', 'A', 1)).toBe('a [X] A B');
  });

  it('do not hold a chapter up by themselves', () => {
    expect(step('[X] A [Y] B a [Z] C', 'B', -1)).toBe('[X] A B a [Z] C -Y');
  });

  it('stop at the ends of the lecture', () => {
    expect(step('a A', 'a', -1)).toBe('stands');
    expect(step('[X] A a', 'a', 1)).toBe('stands');
    expect(step('[X] A a', 'a', -1)).toBe('a [X] A');
  });
});

describe('a slide that is put somewhere', () => {
  it('lands at the top, at the bottom and in the middle of any chapter', () => {
    const lecture = 'A [X] B C [Y] D E';
    expect(put(lecture, 'A', { chapter: 'B', at: 0 })).toBe('[X] A B C [Y] D E');
    expect(put(lecture, 'A', { chapter: 'D', at: 1 })).toBe('[X] B C [Y] D A E');
    expect(put(lecture, 'E', { chapter: null, at: 0 })).toBe('E A [X] B C [Y] D');
    expect(put(lecture, 'E', { chapter: 'B', at: 2 })).toBe('A [X] B C E [Y] D');
    expect(put(lecture, 'B', { chapter: 'D', at: 99 })).toBe('A [X] C [Y] D E B');
    expect(put('[X] A B', 'B', { chapter: null, at: 0 })).toBe('B [X] A');
  });

  it('leaves the list alone when it stands there already, or the place is not there', () => {
    const scenes = slides('[X] A B [Y] C');
    const same = (id: string, to: Place): boolean =>
      produce(scenes, (draft) => void moveSlide(draft, id, to)) === scenes;
    expect(same('A', { chapter: 'A', at: 0 })).toBe(true);
    expect(same('B', { chapter: 'A', at: 1 })).toBe(true);
    expect(same('B', { chapter: 'A', at: 99 })).toBe(true);
    expect(same('B', { chapter: 'gone', at: 0 })).toBe(true);
    expect(same('gone', { chapter: 'A', at: 0 })).toBe(true);
    expect(same('B', { chapter: 'C', at: 0 })).toBe(false);
  });

  it('keeps every slide that was not touched the same object', () => {
    const scenes = slides('[X] A B [Y] C D');
    const next = produce(scenes, (draft) => void moveSlide(draft, 'B', { chapter: 'C', at: 2 }));
    expect(line(next)).toBe('[X] A [Y] C D B');
    for (const id of ['A', 'B', 'C', 'D']) {
      expect(next.find((s) => s.id === id)).toBe(scenes.find((s) => s.id === id));
    }
  });
});

describe('a chapter that is moved', () => {
  const lecture = 'A [X] B a [Y] C [Z] D E';
  it('goes a step up or down with everything in it', () => {
    expect(shift(lecture, 'B', 1)).toBe('A [Y] C [X] B a [Z] D E');
    expect(shift(lecture, 'D', -1)).toBe('A [X] B a [Z] D E [Y] C');
    expect(shift(lecture, 'C', 1)).toBe('A [X] B a [Z] D E [Y] C');
  });

  it('never goes above what stands before the first chapter', () => {
    expect(shift(lecture, 'B', -1)).toBe('unchanged');
    expect(canMoveChapter(slides(lecture), 'B', -1)).toBe(false);
    expect(canMoveChapter(slides(lecture), 'B', 1)).toBe(true);
    expect(canMoveChapter(slides(lecture), 'D', 1)).toBe(false);
    expect(canMoveChapter(slides('[X] A'), 'A', 1)).toBe(false);
    expect(canMoveChapter(slides('A'), 'A', 1)).toBe(false);
  });

  it('stands before the chapter it is put before, or last', () => {
    expect(shift(lecture, 'D', 'B')).toBe('A [Z] D E [X] B a [Y] C');
    expect(shift(lecture, 'B', null)).toBe('A [Y] C [Z] D E [X] B a');
    expect(shift(lecture, 'B', 'D')).toBe('A [Y] C [X] B a [Z] D E');
  });

  it('is left alone where it stands already', () => {
    expect(shift(lecture, 'B', 'B')).toBe('unchanged');
    expect(shift(lecture, 'B', 'C')).toBe('unchanged');
    expect(shift(lecture, 'D', null)).toBe('unchanged');
    expect(shift(lecture, 'A', null)).toBe('unchanged');
    expect(shift(lecture, 'B', 'gone')).toBe('unchanged');
  });
});

describe('a new chapter', () => {
  const place = (text: string, id: string) => {
    const scenes = slides(text);
    return newChapterPlace(
      scenes,
      scenes.findIndex((s) => s.id === id),
    );
  };
  it('begins on the slide one is on', () => {
    expect(place('A B', 'B')).toEqual({ on: 'B' });
    expect(place('[X] A B', 'B')).toEqual({ on: 'B' });
  });
  it('gets a new slide after the chapter when one begins there already', () => {
    expect(place('[X] A B a [Y] C', 'A')).toEqual({ at: 3 });
    expect(place('[X] A', 'A')).toEqual({ at: 1 });
  });
  it('begins on the next slide when one is on a repeat, or on a new one', () => {
    expect(place('A a B', 'a')).toEqual({ on: 'B' });
    expect(place('A a b B', 'a')).toEqual({ on: 'B' });
    expect(place('A B a b', 'a')).toEqual({ at: 4 });
    expect(place('A a [X] B', 'a')).toEqual({ at: 2 });
  });
  it('gets the first slide of an empty lecture', () => {
    expect(newChapterPlace([], -1)).toEqual({ at: 0 });
  });
  it('is not taken along by a copy of the slide it begins on', () => {
    const [scene] = slides('[X] A');
    const copy = cloneScene(scene!);
    expect('chapter' in copy).toBe(false);
    expect(scene!.chapter).toBe('X');
  });
});

describe('folded chapters after a change', () => {
  const after = (
    before: string,
    folded: string[],
    change: (scenes: Scene[]) => void,
    current: string | null = null,
  ): ReadonlyArray<string> => {
    const scenes = slides(before);
    return foldsAfter(scenes, produce(scenes, change), folded, current);
  };

  it('stay folded when the chapter is renamed or moved', () => {
    expect(after('[X] A B [Y] C', ['A'], (s) => void (s[0]!.chapter = 'Z'))).toEqual(['A']);
    expect(after('[X] A B [Y] C', ['A'], (s) => void moveChapter(s, 'A', 1))).toEqual(['A']);
  });

  it('stay folded when the chapter begins on another slide', () => {
    expect(
      after('A [X] B C', ['B'], (s) => void moveSlide(s, 'B', { chapter: null, at: 1 })),
    ).toEqual(['C']);
    expect(
      after('A [X] B C', ['B'], (s) => void moveSlide(s, 'A', { chapter: 'B', at: 0 })),
    ).toEqual(['A']);
    // The slide it began on begins another chapter now: that one was not folded.
    expect(
      after('[X] A B [Y] C', ['A'], (s) => void moveSlide(s, 'A', { chapter: 'C', at: 0 })),
    ).toEqual(['B']);
  });

  it('are forgotten when the chapter is gone', () => {
    expect(after('[X] A [Y] B', ['B'], (s) => void delete s[1]!.chapter)).toEqual([]);
    expect(
      after('[X] A [Y] B C', ['A'], (s) => void moveSlide(s, 'A', { chapter: 'B', at: 0 })),
    ).toEqual([]);
  });

  it('keep to the old chapter when a new one with the same name begins in it', () => {
    expect(after('[X] A B C', ['A'], (s) => void (s[1]!.chapter = 'X'), 'B')).toEqual(['A']);
  });

  it('never put the slide one is on out of sight, but leave it so where it was', () => {
    const into = (s: Scene[]): void => void moveSlide(s, 'A', { chapter: 'B', at: 1 });
    expect(after('A [X] B C', ['B'], into, 'A')).toEqual([]);
    expect(after('A [X] B C', ['B'], into, 'C')).toEqual(['B']);
  });

  it('are the same list when nothing is different', () => {
    const folded = ['A'];
    const scenes = slides('[X] A B');
    expect(foldsAfter(scenes, scenes, folded, null)).toBe(folded);
    expect(foldsAfter(scenes, slides('[X] A B C'), folded, null)).toBe(folded);
  });
});

describe('music on the lecture’s own tracks', () => {
  function lecture(text: string): Project {
    const project = newProject('Test');
    project.scenes = slides(text);
    for (const scene of project.scenes) scene.seconds = 10;
    project.tracks = {
      music: [{ id: 'm_1', asset: 'a_1', scene: 'C', offset: 2, from: 0, to: 5 }],
      sound: [],
    };
    return project;
  }
  const starts = (project: Project): number[] => placeTracks(project).map((c) => c.start);

  it('follows its slide when the chapter is moved, and is not changed itself', () => {
    const project = lecture('[X] A B [Y] C D');
    expect(starts(project)).toEqual([22]);
    const next = produce(project, (draft) => void moveChapter(draft.scenes, 'C', -1));
    expect(line(next.scenes)).toBe('[Y] C D [X] A B');
    expect(starts(next)).toEqual([2]);
    expect(next.tracks).toBe(project.tracks);
    expect(schedule(next.scenes).total).toBe(schedule(project.scenes).total);
  });

  it('follows its slide into another chapter', () => {
    const next = produce(
      lecture('[X] A B [Y] C D'),
      (draft) => void moveSlide(draft.scenes, 'C', { chapter: 'A', at: 1 }),
    );
    expect(starts(next)).toEqual([12]);
    expect(chapterStarts(next.scenes)).toEqual(['A', 'D']);
  });
});
