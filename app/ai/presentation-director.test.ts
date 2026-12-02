import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Atlas } from '../anatomy';
import {
  getActiveConceptsForSex,
  getActivePartsForSex,
  type FemaleAtlasManifest,
} from '../female-atlas';
import {
  compileAiDraftToPresentation,
  estimateDirectorReserveCredits,
  buildAiDirectorSystemPrompt,
} from './presentation-director';

const ROOT = process.cwd();
const maleAtlas = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/models/atlas.json'), 'utf8'),
) as Atlas;
const femaleManifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/models/female/female-atlas.json'), 'utf8'),
) as FemaleAtlasManifest;

const femaleAtlas: Atlas = {
  ...maleAtlas,
  sex: 'female',
  parts: getActivePartsForSex(maleAtlas, femaleManifest, 'female'),
  concepts: getActiveConceptsForSex(maleAtlas, femaleManifest, 'female'),
};

test('estimateDirectorReserveCredits scales monotonically within safe step bounds', () => {
  assert.equal(estimateDirectorReserveCredits(1), estimateDirectorReserveCredits(3));
  assert.ok(estimateDirectorReserveCredits(7) > estimateDirectorReserveCredits(5));
  assert.ok(estimateDirectorReserveCredits(99) <= 4_200);
});

test('buildAiDirectorSystemPrompt embeds candidate FMA concepts and surgical regions', () => {
  const prompt = buildAiDirectorSystemPrompt({
    topic: 'Coronary Ischemia',
    stepCount: 5,
    anatomySex: 'male',
    candidateConcepts: [{ id: 'FMA7088', name: 'Heart' }],
  });
  assert.ok(prompt.includes('FMA7088:Heart'));
  assert.ok(prompt.includes('heart-coronary'));
  assert.ok(prompt.includes('5 progressive steps'));
});

test('compileAiDraftToPresentation compiles multi-step male cardiac draft into validated presentation', () => {
  const result = compileAiDraftToPresentation(
    {
      title: 'Anterior Coronary Supply & LAD Territory',
      category: 'pathophysiology',
      mechanismDomain: 'cardiovascular_pathophysiology',
      region: 'Thorax & Mediastinum',
      difficultyLevel: 'MBBS / Allied Health',
      recommendedSex: 'male',
      summary: 'Traces thoracic wall dissection and left coronary perfusion.',
      learningObjectives: ['Locate the heart and aorta after sternum peel.'],
      mechanismProfile: {
        normalAnatomy: 'Normal oxygenated myocardial perfusion.',
        mechanism: 'Focal luminal narrowing reduces distal LAD flow.',
        structuralConsequences: 'Subendocardial ischemic zone.',
        functionalConsequences: 'Regional wall motion abnormality.',
        clinicalCorrelations: 'ST elevations across precordial leads.',
        datasetLimitations: 'Conceptual ischemic color overlay over macroscopic meshes.',
      },
      steps: [
        {
          title: 'Thoracic Orientation',
          stageRole: 'normal_anatomy',
          durationSec: 10,
          captionText: 'Anterior thoracic wall protecting mediastinal viscera.',
          narrationText: 'Begin in anterior view to orient the ribcage and mediastinum.',
          cameraView: 'front',
          visibleSystems: ['skeletal', 'cardiovascular'],
          selectedStructureQueries: ['Heart'],
          surgicalRegionId: 'heart-coronary',
          peeledLayerCount: 0,
        },
        {
          title: 'Coronary Focus & Peel',
          stageRole: 'affected_territory',
          durationSec: 12,
          captionText: 'Peeling anterior thoracic cage exposes cardiac chambers and great vessels.',
          narrationText: 'Surgical layers peel away overlying ribs to isolate the heart.',
          cameraView: 'three-quarter',
          visibleSystems: ['cardiovascular'],
          selectedStructureQueries: ['Heart', 'Aorta'],
          hiddenStructureQueries: ['Sternum'],
          surgicalRegionId: 'heart-coronary',
          peeledLayerCount: 9,
          ghostSurroundings: true,
          colorCallouts: [{ query: 'Heart', hex: '#d33' }],
          annotations: [
            { label: 'Myocardium', anchorQuery: 'Heart', tone: 'clinical' },
            { label: 'Ischemic Border Zone', tone: 'warning' },
          ],
          visualDiagram: {
            diagramType: 'pathway_flow',
            title: 'Coronary Perfusion Flow',
            nodes: [
              { id: 'v1', label: 'Aortic Root', role: 'origin', conceptQuery: 'Aorta' },
              { id: 'v2', label: 'Myocardium', role: 'target', conceptQuery: 'Heart' },
            ],
            edges: [{ fromId: 'v1', toId: 'v2', relation: 'diastolic perfusion' }],
          },
          assessmentCheck: {
            question: 'Which layer lies immediately anterior to the pericardial sac?',
            options: ['Sternum and costal cartilages', 'Esophagus'],
            correctIndex: 0,
            explanation: 'The sternum and costal cartilages form the anterior thoracic shield.',
          },
        },
      ],
    },
    maleAtlas,
    {
      femaleManifest,
      requestedTopic: 'Anterior Coronary Supply',
      fallbackSex: 'male',
    },
  );

  assert.deepEqual(result.validationErrors, []);
  assert.equal(result.recommendedSex, 'male');
  assert.ok(result.resolvedConceptIds.includes('FMA7088'));
  assert.equal(result.presentation.steps.length, 2);
  assert.equal(result.presentation.steps[1].scene.peeledLayerCount, 4);
  assert.equal(result.presentation.steps[1].scene.conceptColorOverrides?.FMA7088, '#dd3333');
  assert.equal(result.presentation.steps[1].isConceptualOverlay, true);
  assert.equal(result.presentation.steps[1].annotations[0].isConceptual, false);
  assert.equal(result.presentation.steps[1].annotations[1].isConceptual, true);
  assert.equal(result.presentation.steps[1].visualDiagram?.nodes.length, 2);
});

test('compileAiDraftToPresentation infers female sex cleanly for female pelvic topics', () => {
  const result = compileAiDraftToPresentation(
    {
      title: 'Female Pelvic Viscera Walkthrough',
      category: 'anatomical',
      region: 'Female Pelvis',
      summary: 'Explores uterus and surrounding pelvic organs.',
      steps: [
        {
          title: 'Uterus Isolation',
          captionText: 'Sagittal cross-section centering on the uterus.',
          narrationText: 'Inspecting uterine position relative to pelvic landmarks.',
          cameraView: 'left',
          visibleSystems: ['reproductive'],
          selectedStructureQueries: ['Uterus'],
          isolate: true,
          durationSec: 10,
        },
      ],
    },
    femaleAtlas,
    {
      femaleManifest,
      requestedTopic: 'Female pelvic floor and uterus',
      fallbackSex: 'male',
    },
  );

  assert.equal(result.recommendedSex, 'female');
  assert.ok(result.resolvedConceptIds.includes('FMA17558'));
  assert.deepEqual(result.validationErrors, []);
});
