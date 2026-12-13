/**
 * Turns what OCR read off a number plate into an Indian registration number, fixing the usual
 * letter/digit mix-ups by position (a plate is letters, digits, letters, digits).
 */

const STATES = new Set(
  (
    'AN AP AR AS BR CG CH DD DL GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD PB PY RJ SK TN ' +
    'TR TS UK UP WB'
  ).split(' '),
);

const AS_LETTER: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '6': 'G',
  '8': 'B',
};
const AS_DIGIT: Record<string, string> = {
  O: '0',
  D: '0',
  Q: '0',
  U: '0',
  I: '1',
  L: '1',
  J: '1',
  Z: '2',
  S: '5',
  G: '6',
  T: '7',
  B: '8',
};

type Kind = 'L' | 'D';

interface Fit {
  plate: string;
  fixes: number;
  knownState: boolean;
}

/** Reads `text` as the kinds in `shape`, fixing characters; null if a character cannot fit. */
function fit(text: string, shape: Kind[]): { plate: string; fixes: number } | null {
  let plate = '';
  let fixes = 0;
  for (let i = 0; i < shape.length; i++) {
    const c = text[i]!;
    const isDigit = c >= '0' && c <= '9';
    if (shape[i] === 'D') {
      if (isDigit) plate += c;
      else if (AS_DIGIT[c]) {
        plate += AS_DIGIT[c];
        fixes++;
      } else return null;
    } else if (!isDigit) plate += c;
    else if (AS_LETTER[c]) {
      plate += AS_LETTER[c];
      fixes++;
    } else return null;
  }
  return { plate, fixes };
}

/** Every plate layout for a string of this length: standard (XX 00 XXX 0000) and Bharat (00 BH 0000 XX). */
function shapes(length: number): Kind[][] {
  const out: Kind[][] = [];
  for (const district of [1, 2]) {
    for (const series of [0, 1, 2, 3]) {
      if (2 + district + series + 4 === length) {
        out.push([
          'L',
          'L',
          ...Array<Kind>(district).fill('D'),
          ...Array<Kind>(series).fill('L'),
          'D',
          'D',
          'D',
          'D',
        ]);
      }
    }
  }
  for (const tail of [1, 2]) {
    if (8 + tail === length)
      out.push(['D', 'D', 'L', 'L', 'D', 'D', 'D', 'D', ...Array<Kind>(tail).fill('L')]);
  }
  return out;
}

function better(a: Fit, b: Fit | null): boolean {
  if (!b) return true;
  if (a.knownState !== b.knownState) return a.knownState;
  // A shorter reading has dropped a real character, which no number of fixes makes up for.
  if (a.plate.length !== b.plate.length) return a.plate.length > b.plate.length;
  return a.fixes < b.fixes;
}

/**
 * The most likely registration number in OCR output, compact and upper case ("DL3CAB1234"), or null.
 * Tries every stretch of the text, so stray marks at either end (or the "IND" badge) do not matter.
 */
export function parsePlate(raw: string): string | null {
  let best: Fit | null = null;
  for (const line of [raw, ...raw.split(/\n/)]) {
    const text = line.toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (let start = 0; start < text.length; start++) {
      for (let end = start + 7; end <= Math.min(text.length, start + 10); end++) {
        const part = text.slice(start, end);
        for (const shape of shapes(part.length)) {
          const found = fit(part, shape);
          if (!found) continue;
          const bharat = shape[2] === 'L';
          let plate = found.plate;
          let fixes = found.fixes;
          // A leading D is often read as 0 or O (DL, Delhi, becomes OL).
          if (!bharat && plate[0] === 'O' && STATES.has(`D${plate[1]}`)) {
            plate = `D${plate.slice(1)}`;
            fixes++;
          }
          const candidate: Fit = {
            plate,
            fixes,
            knownState: bharat ? plate.slice(2, 4) === 'BH' : STATES.has(plate.slice(0, 2)),
          };
          if (bharat && !candidate.knownState) continue;
          if (better(candidate, best)) best = candidate;
        }
      }
    }
  }
  return best && (best.knownState || best.fixes <= 1) ? best.plate : null;
}
