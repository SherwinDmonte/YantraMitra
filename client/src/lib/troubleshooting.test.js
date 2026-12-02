import { describe, expect, test } from 'vitest';

import { FEEDBACK_LABEL, PROBLEMS } from './feedback';
import { pagesText, sourceKind } from './troubleshooting';

describe('sourceKind', () => {
  test('knowledge-base documents are "Your document"', () => {
    expect(sourceKind({ origin: 'knowledge_base' }).label).toBe('Your document');
  });

  test('web sources are labelled by trust class', () => {
    expect(sourceKind({ origin: 'web', sourceClass: 'official' }).label).toBe('Official');
    expect(sourceKind({ origin: 'web', sourceClass: 'forum' }).tone).toBe('warning');
    expect(sourceKind({ origin: 'web', sourceClass: 'third_party' }).label).toBe('Third-party');
  });

  test('older reports without a class fall back to the official flag (Phase 11 fix)', () => {
    expect(sourceKind({ origin: 'web', isOfficial: true }).label).toBe('Official');
    expect(sourceKind({ origin: 'web' }).label).toBe('Third-party');
  });
});

describe('pagesText', () => {
  test('single page, range and none', () => {
    expect(pagesText({ pageStart: 4 })).toBe('p. 4');
    expect(pagesText({ pageStart: 4, pageEnd: 4 })).toBe('p. 4');
    expect(pagesText({ pageStart: 4, pageEnd: 6 })).toBe('pp. 4-6');
    expect(pagesText({})).toBeNull();
  });
});

describe('feedback labels', () => {
  test('every server feedback type has a label', () => {
    for (const type of [
      'helpful',
      'not_helpful',
      'incorrect_diagnosis',
      'missing_documentation',
      'incorrect_source',
    ]) {
      expect(FEEDBACK_LABEL[type]).toBeTruthy();
    }
    expect(PROBLEMS.map((p) => p.value)).not.toContain('helpful');
  });
});
