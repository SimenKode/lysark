// The colours sound is drawn in: the voice, the music and other sound. What
// is drawn on a canvas cannot take its colour from the style sheet, so they
// are given here, for the same two looks as in styles.css.
import type { Project, TrackName } from '../../shared/format/schema';
import { getTheme } from '../../shared/theme/theme';

type SoundColors = Record<TrackName | 'voice', string>;

const NEUTRAL: SoundColors = { voice: '#1f5f8b', music: '#14263a', sound: '#a35600' };
const USN: SoundColors = { voice: '#7800f0', music: '#2f0b63', sound: '#a34000' };

export function soundColors(project: Project): SoundColors {
  return getTheme(project).brand ? USN : NEUTRAL;
}
