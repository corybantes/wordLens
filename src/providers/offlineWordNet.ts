import { sanitizePlainText } from '../core/sanitizer';
import {
  DictionaryError,
  type DefinitionItem,
  type DictionaryEntry,
  type DictionaryProvider,
  type LookupOptions,
  type MeaningGroup,
} from '../types/dictionary';
import { OfflineDictionaryDatabase, type CompactSynsetTuple } from './offlineDb';

const POS_LABELS: Record<string, string> = {
  n: 'noun',
  v: 'verb',
  a: 'adjective',
  s: 'adjective',
  r: 'adverb',
};

/**
 * Common English irregular verbs, irregular plurals, and irregular comparatives/superlatives
 * that regular suffix rules cannot reduce to WordNet base lemmas.
 */
const IRREGULAR_LEMMAS: Readonly<Record<string, string>> = {
  // Irregular verbs (past / participle / 3rd person)
  was: 'be',
  were: 'be',
  been: 'be',
  am: 'be',
  is: 'be',
  are: 'be',
  had: 'have',
  has: 'have',
  did: 'do',
  done: 'do',
  does: 'do',
  went: 'go',
  gone: 'go',
  goes: 'go',
  ran: 'run',
  saw: 'see',
  seen: 'see',
  ate: 'eat',
  eaten: 'eat',
  gave: 'give',
  given: 'give',
  took: 'take',
  taken: 'take',
  made: 'make',
  came: 'come',
  knew: 'know',
  known: 'know',
  found: 'find',
  told: 'tell',
  felt: 'feel',
  left: 'leave',
  kept: 'keep',
  held: 'hold',
  brought: 'bring',
  bought: 'buy',
  thought: 'think',
  caught: 'catch',
  taught: 'teach',
  fought: 'fight',
  sought: 'seek',
  drank: 'drink',
  drunk: 'drink',
  sang: 'sing',
  sung: 'sing',
  swam: 'swim',
  swum: 'swim',
  began: 'begin',
  begun: 'begin',
  broke: 'break',
  broken: 'break',
  chose: 'choose',
  chosen: 'choose',
  drove: 'drive',
  driven: 'drive',
  fell: 'fall',
  fallen: 'fall',
  flew: 'fly',
  flown: 'fly',
  forgot: 'forget',
  forgotten: 'forget',
  froze: 'freeze',
  frozen: 'freeze',
  grew: 'grow',
  grown: 'grow',
  hid: 'hide',
  hidden: 'hide',
  rode: 'ride',
  ridden: 'ride',
  rose: 'rise',
  risen: 'rise',
  shook: 'shake',
  shaken: 'shake',
  spoke: 'speak',
  spoken: 'speak',
  stole: 'steal',
  stolen: 'steal',
  swore: 'swear',
  sworn: 'swear',
  threw: 'throw',
  thrown: 'throw',
  woke: 'wake',
  woken: 'wake',
  wore: 'wear',
  worn: 'wear',
  wrote: 'write',
  written: 'write',
  said: 'say',
  paid: 'pay',
  laid: 'lay',
  built: 'build',
  sent: 'send',
  spent: 'spend',
  lent: 'lend',
  bent: 'bend',
  meant: 'mean',
  dealt: 'deal',
  slept: 'sleep',
  swept: 'sweep',
  wept: 'weep',
  crept: 'creep',
  leapt: 'leap',
  knelt: 'kneel',
  sold: 'sell',
  stood: 'stand',
  understood: 'understand',
  sat: 'sit',
  won: 'win',
  lost: 'lose',
  met: 'meet',
  fed: 'feed',
  led: 'lead',
  bled: 'bleed',
  bred: 'breed',
  fled: 'flee',
  sped: 'speed',
  lit: 'light',
  shot: 'shoot',
  got: 'get',
  gotten: 'get',
  drew: 'draw',
  drawn: 'draw',
  blew: 'blow',
  blown: 'blow',
  tore: 'tear',
  torn: 'tear',
  bore: 'bear',
  borne: 'bear',
  heard: 'hear',
  rang: 'ring',
  rung: 'ring',
  sank: 'sink',
  sunk: 'sink',
  shrank: 'shrink',
  shrunk: 'shrink',
  sprang: 'spring',
  sprung: 'spring',
  stung: 'sting',
  swung: 'swing',
  hung: 'hang',
  dug: 'dig',
  stuck: 'stick',
  struck: 'strike',
  clung: 'cling',
  flung: 'fling',
  slung: 'sling',
  spun: 'spin',
  wrung: 'wring',
  // Irregular plurals
  children: 'child',
  people: 'person',
  men: 'man',
  women: 'woman',
  feet: 'foot',
  teeth: 'tooth',
  geese: 'goose',
  mice: 'mouse',
  lice: 'louse',
  oxen: 'ox',
  cacti: 'cactus',
  fungi: 'fungus',
  nuclei: 'nucleus',
  radii: 'radius',
  alumni: 'alumnus',
  stimuli: 'stimulus',
  syllabi: 'syllabus',
  criteria: 'criterion',
  phenomena: 'phenomenon',
  analyses: 'analysis',
  bases: 'basis',
  crises: 'crisis',
  diagnoses: 'diagnosis',
  hypotheses: 'hypothesis',
  oases: 'oasis',
  parentheses: 'parenthesis',
  synopses: 'synopsis',
  theses: 'thesis',
  indices: 'index',
  matrices: 'matrix',
  vertices: 'vertex',
  appendices: 'appendix',
  // Irregular comparatives & superlatives
  better: 'good',
  best: 'good',
  worse: 'bad',
  worst: 'bad',
  farther: 'far',
  farthest: 'far',
  further: 'far',
  furthest: 'far',
  elder: 'old',
  eldest: 'old',
};

/**
 * Generates deterministic English lemma candidates when an inflected or possessive
 * surface form (e.g. "running", "stories", "ran", "children", "mother's", "bigger")
 * is not directly indexed in WordNet.
 */
export function getMorphologicalCandidates(lowerWord: string): string[] {
  const candidates: string[] = [];
  const add = (w: string) => {
    const trimmed = w.trim().toLowerCase();
    if (trimmed && trimmed !== lowerWord && trimmed.length >= 2 && !candidates.includes(trimmed)) {
      candidates.push(trimmed);
    }
  };

  // Strip English possessives ("mother's" -> "mother", "children's" -> "children" -> "child")
  let baseInput = lowerWord;
  if (lowerWord.endsWith("'s") && lowerWord.length > 3) {
    baseInput = lowerWord.slice(0, -2);
    add(baseInput);
  } else if (lowerWord.endsWith("'") && lowerWord.length > 3) {
    baseInput = lowerWord.slice(0, -1);
    add(baseInput);
  }

  // Irregular lemma map lookup (check both raw and de-possessed form)
  const irregularDirect = IRREGULAR_LEMMAS[lowerWord] ?? IRREGULAR_LEMMAS[baseInput];
  if (irregularDirect) {
    add(irregularDirect);
  }

  // Normalize hyphen <-> space for compound expressions (e.g. "well being" <-> "well-being")
  if (baseInput.includes('-')) {
    add(baseInput.replace(/-/g, ' '));
  } else if (baseInput.includes(' ')) {
    add(baseInput.replace(/\s+/g, '-'));
  }

  // Only run regular morphological suffix rules on single words
  if (baseInput.includes(' ')) {
    return candidates;
  }

  // Plural / 3rd person singular
  if (baseInput.endsWith('ies') && baseInput.length > 4) {
    add(`${baseInput.slice(0, -3)}y`);
  }
  if (baseInput.endsWith('ves') && baseInput.length > 4) {
    add(`${baseInput.slice(0, -3)}f`);
    add(`${baseInput.slice(0, -3)}fe`);
  }
  if (baseInput.endsWith('es') && baseInput.length > 3) {
    add(baseInput.slice(0, -2));
    add(baseInput.slice(0, -1));
  }
  if (baseInput.endsWith('s') && !baseInput.endsWith('ss') && baseInput.length > 3) {
    add(baseInput.slice(0, -1));
  }

  // Past tense / past participle
  if (baseInput.endsWith('ied') && baseInput.length > 4) {
    add(`${baseInput.slice(0, -3)}y`);
  }
  if (baseInput.endsWith('ed') && baseInput.length > 4) {
    const stem = baseInput.slice(0, -2);
    add(stem);
    add(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }

  // Progressive -ing (including -ying -> -ie: lying -> lie, dying -> die, tying -> tie)
  if (baseInput.endsWith('ying') && baseInput.length > 4) {
    add(`${baseInput.slice(0, -4)}ie`);
  }
  if (baseInput.endsWith('ing') && baseInput.length > 5) {
    const stem = baseInput.slice(0, -3);
    add(stem);
    add(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }

  // Comparatives & superlatives (including doubled consonants: bigger -> big, hottest -> hot)
  if (baseInput.endsWith('ier') && baseInput.length > 4) {
    add(`${baseInput.slice(0, -3)}y`);
  }
  if (baseInput.endsWith('iest') && baseInput.length > 5) {
    add(`${baseInput.slice(0, -4)}y`);
  }
  if (baseInput.endsWith('er') && baseInput.length > 4) {
    const stem = baseInput.slice(0, -2);
    add(stem);
    add(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }
  if (baseInput.endsWith('est') && baseInput.length > 5) {
    const stem = baseInput.slice(0, -3);
    add(stem);
    add(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      add(stem.slice(0, -1));
    }
  }

  return candidates;
}

export class OfflineWordNetProvider implements DictionaryProvider {
  public readonly id = 'offline-wordnet' as const;
  public readonly name = 'Offline WordNet Dictionary';
  public readonly isOffline = true;

  private readonly db: OfflineDictionaryDatabase;

  constructor(db: OfflineDictionaryDatabase) {
    this.db = db;
  }

  public async lookup(word: string, _options?: LookupOptions): Promise<DictionaryEntry> {
    const lower = word.trim().toLowerCase();

    let matchedWord = lower;
    let queryResult = await this.db.queryWord(lower);

    if (!queryResult) {
      for (const candidate of getMorphologicalCandidates(lower)) {
        const candidateResult = await this.db.queryWord(candidate);
        if (candidateResult) {
          matchedWord = candidate;
          queryResult = candidateResult;
          break;
        }
      }
    }

    if (!queryResult) {
      throw new DictionaryError(
        'NOT_FOUND',
        `No offline definition found for "${word}" in the local WordNet dictionary.`,
      );
    }

    return buildOfflineEntry(word, matchedWord, queryResult.synsets, queryResult.metadata);
  }
}

function buildOfflineEntry(
  originalQuery: string,
  matchedLemma: string,
  synsets: CompactSynsetTuple[],
  metadata: {
    datasetName: string;
    license: string;
    attribution: string;
    version: string;
  },
): DictionaryEntry {
  const posMap = new Map<string, DefinitionItem[]>();

  for (const [posCode, rawDef, rawExample, rawSynonyms] of synsets) {
    const pos = POS_LABELS[posCode] ?? sanitizePlainText(posCode, 30) ?? 'other';
    const definition = sanitizePlainText(rawDef, 500);
    if (!definition) {
      continue;
    }

    const example = rawExample ? sanitizePlainText(rawExample, 300) || undefined : undefined;
    const synonyms = rawSynonyms
      ? rawSynonyms
          .split('|')
          .map((s) => sanitizePlainText(s, 60))
          .filter((s) => s.length > 0 && s.toLowerCase() !== matchedLemma.toLowerCase())
          .slice(0, 6)
      : [];

    const bucket = posMap.get(pos) ?? [];
    if (!bucket.some((d) => d.definition.toLowerCase() === definition.toLowerCase())) {
      bucket.push({
        definition,
        example,
        synonyms,
      });
    }
    posMap.set(pos, bucket);
  }

  const meanings: MeaningGroup[] = Array.from(posMap.entries()).map(
    ([partOfSpeech, definitions]) => ({
      partOfSpeech,
      definitions,
    }),
  );

  if (meanings.length === 0) {
    throw new DictionaryError(
      'NOT_FOUND',
      `No offline definitions available for "${originalQuery}".`,
    );
  }

  return {
    word: matchedLemma,
    query: originalQuery,
    phonetic: undefined,
    phonetics: [],
    meanings,
    source: {
      id: 'offline-wordnet',
      name: `${metadata.datasetName} (Offline)`,
      url: 'https://wordnet.princeton.edu/',
      license: metadata.license,
      attribution: metadata.attribution,
    },
    retrievedFrom: 'offline',
    fetchedAt: Date.now(),
  };
}
