import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURATED_DEMO_VISUAL_LESSONS,
  VERIFIED_VISUAL_PLATES,
  matchVerifiedVisualPlates,
  validateAndNormalizeVisualSpec,
} from './visual-diagram';

test('validateAndNormalizeVisualSpec clamps fields, preserves valid edges, and auto-chains omitted edges', () => {
  const normalized = validateAndNormalizeVisualSpec({
    diagramType: 'mechanism_cascade',
    title: '  Coronary Perfusion & Ischemic Cascade ',
    subtitle: 'Ventricular supply breakdown',
    nodes: [
      { id: 'a', label: 'Ascending Aorta', role: 'origin', conceptQuery: 'FMA3736' },
      { id: 'b', label: 'Heart Ventricles', role: 'pathway', conceptQuery: 'FMA7088' },
      { id: 'c', label: 'Subendocardial Zone', role: 'clinical' },
    ],
    edges: [
      { fromId: 'a', toId: 'b', relation: 'perfuses' },
      { fromId: 'b', toId: 'missing', relation: 'drop-invalid' },
      { fromId: 'b', toId: 'b', relation: 'drop-self-loop' },
    ],
    comparison: {
      leftHeading: 'LAD',
      rightHeading: 'RCA',
      rows: [{ label: 'Wall', left: 'Anterior LV', right: 'Inferior LV' }],
    },
    checkpoint: {
      question: 'When does LV coronary flow peak?',
      options: ['Diastole', 'Systole'],
      correctIndex: 9,
      explanation: 'Ventricular diastole relieves systolic compression.',
    },
    matchedPlateIds: ['hist-muscle-cardiac', 'nonexistent-plate'],
  });

  assert.ok(normalized);
  assert.equal(normalized.diagramType, 'mechanism_cascade');
  assert.equal(normalized.nodes.length, 3);
  assert.deepEqual(normalized.edges, [{ fromId: 'a', toId: 'b', relation: 'perfuses' }]);
  assert.equal(normalized.checkpoint?.correctIndex, 1);
  assert.deepEqual(normalized.matchedPlateIds, ['hist-muscle-cardiac']);

  const autoLinked = validateAndNormalizeVisualSpec({
    diagramType: 'pathway_flow',
    title: 'Simple Chain',
    nodes: [
      { id: 's1', label: 'Step 1', role: 'origin' },
      { id: 's2', label: 'Step 2', role: 'target' },
    ],
  });
  assert.deepEqual(autoLinked?.edges, [{ fromId: 's1', toId: 's2' }]);
});

test('validateAndNormalizeVisualSpec rejects empty or malformed payloads', () => {
  assert.equal(validateAndNormalizeVisualSpec(null), undefined);
  assert.equal(validateAndNormalizeVisualSpec({ title: 'Only 1 node', nodes: [{ label: 'One' }] }), undefined);
});

test('matchVerifiedVisualPlates locates bundled local histology and radiology plates accurately', () => {
  assert.ok(VERIFIED_VISUAL_PLATES.length >= 14);
  const heartPlates = matchVerifiedVisualPlates('coronary heart chest supply', 2, 'FMA7088');
  assert.ok(heartPlates.length > 0);
  assert.ok(heartPlates.some((p) => p.imageUrl.startsWith('/media/')));

  const renalPlates = matchVerifiedVisualPlates('kidney nephron filtration ultrasound', 2);
  assert.ok(renalPlates.some((p) => p.id === 'rad-kidney-ultrasound' || p.id === 'hist-organ-renal-corpuscle'));

  for (const preset of CURATED_DEMO_VISUAL_LESSONS) {
    const revalidated = validateAndNormalizeVisualSpec(preset.spec);
    assert.ok(revalidated, `Preset ${preset.id} must pass normalization`);
  }
});
