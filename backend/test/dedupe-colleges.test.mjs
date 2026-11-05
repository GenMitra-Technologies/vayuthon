import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanInstituteBaseName,
  isGenericHead,
  extractCampusBranch,
  findDuplicateGroups,
  chooseKeeperAndDuplicates,
  toCleanTitleCase,
} from '../scripts/dedupe-colleges.mjs';

test('College Deduplication Suite', async (t) => {
  await t.test('1. cleanInstituteBaseName strips address clutter, punctuation and normalizes common synonyms', () => {
    const rawChalapathi = 'Chalapathi Institute of Technology, A.R.Nagar, Amaravathi Road, Mothadaka, Tadikonda(Md), PIN-522016 (CC-HT)';
    const cleanCit = cleanInstituteBaseName(rawChalapathi);
    assert.equal(cleanCit, 'chalapathi institute of technology');

    const rawLoyola = 'Andhra Loyola Institute of Engineering & Technology, Polytechnic Post Office, Loyola Campus,Vijayawada, PIN-520008. (CC-HP)';
    assert.equal(cleanInstituteBaseName(rawLoyola), 'andhra loyola institute of engineering and technology');

    const premierCit = 'Chalapathi Institute of Technology (CIT)';
    assert.equal(cleanInstituteBaseName(premierCit), 'chalapathi institute of technology');

    const rawBec = 'Bapatla Engineering College';
    const premierBec = 'Bapatla Engineering College (BEC)';
    assert.equal(cleanInstituteBaseName(rawBec), cleanInstituteBaseName(premierBec));
  });

  await t.test('2. isGenericHead identifies non-branded educational classifications vs branded entities', () => {
    assert.equal(isGenericHead('Chalapathi Institute of Technology'), false);
    assert.equal(isGenericHead('Bapatla Engineering College'), false);
    assert.equal(isGenericHead('Andhra Loyola College'), false);
    assert.equal(isGenericHead('R.V.R. & J.C. College of Engineering'), false);

    assert.equal(isGenericHead('University College of Engineering'), true);
    assert.equal(isGenericHead('University College of Nursing'), true);
    assert.equal(isGenericHead('Government Degree College'), true);
    assert.equal(isGenericHead('Government Polytechnic'), true);
    assert.equal(isGenericHead('College of Engineering'), true);
  });

  await t.test('3. extractCampusBranch distinguishes multi-campus branches accurately', () => {
    // Explicit campuses
    assert.equal(extractCampusBranch('Birla Institute of Technology and Science (BITS) Pilani - Hyderabad Campus'), 'hyderabad');
    assert.equal(extractCampusBranch('Birla Institute of Technology and Science (BITS) Pilani - Goa Campus'), 'goa');

    // VIT branches
    assert.equal(extractCampusBranch('Vellore Institute of Technology (VIT Chennai)'), 'chennai');
    assert.equal(extractCampusBranch('Vellore Institute of Technology (VIT Vellore)'), 'vellore');
    assert.equal(extractCampusBranch('Vellore Institute of Technology (VIT-AP University)'), 'amaravati');
    assert.equal(extractCampusBranch('Vellore Institute of Technology, Vellore'), 'vellore');

    // Unrelated road names must NOT trigger false campus branches
    assert.equal(extractCampusBranch('Chalapathi Institute of Technology, A.R.Nagar, Amaravathi Road, Mothadaka...'), '');
  });

  await t.test('4. chooseKeeperAndDuplicates prioritizes curated entries, protects designated IDs, and merges aliases', () => {
    const list = [
      {
        id: 'dup-1',
        name: 'Chalapathi Institute of Technology, A.R.Nagar, Amaravathi Road, Mothadaka, Tadikonda(Md), PIN-522016 (CC-HT)',
        city: 'Guntur',
        state: 'Andhra Pradesh',
        aliases: ['CIT Lam'],
        student_strength: 2500,
      },
      {
        id: 'keeper-1',
        name: 'Chalapathi Institute of Technology (CIT)',
        city: 'Guntur',
        state: 'Andhra Pradesh',
        aliases: ['CIT', 'Chalapathi Tech'],
        student_strength: 3500,
      },
    ];

    const result = chooseKeeperAndDuplicates(list);
    assert.equal(result.keeper.id, 'keeper-1');
    assert.equal(result.duplicates.length, 1);
    assert.equal(result.duplicates[0].id, 'dup-1');
    assert.ok(result.mergedAliases.includes('CIT'));
    assert.ok(result.mergedAliases.includes('Chalapathi Tech'));
    assert.ok(result.mergedAliases.includes('CIT Lam'));
  });

  await t.test('5. findDuplicateGroups correctly groups duplicates and separates distinct multi-campuses and generic constituent colleges', async () => {
    const mockDb = [
      // Chalapathi duplicates
      { id: '1', name: 'Chalapathi Institute of Technology (CIT)', state: 'Andhra Pradesh', city: 'Guntur' },
      { id: '2', name: 'Chalapathi Institute of Technology, A.R.Nagar, Amaravathi Road, Mothadaka, Tadikonda(Md), PIN-522016 (CC-HT)', state: 'Andhra Pradesh', city: 'Guntur' },

      // VIT multi-campus entities (must NOT merge VIT Chennai with VIT Vellore)
      { id: '3', name: 'Vellore Institute of Technology (VIT Vellore)', state: 'Tamil Nadu', city: 'Vellore' },
      { id: '4', name: 'Vellore Institute of Technology, Vellore', state: 'Tamil Nadu', city: 'Kancheepuram' },
      { id: '5', name: 'Vellore Institute of Technology (VIT Chennai)', state: 'Tamil Nadu', city: 'Chennai' },

      // Generic constituent colleges in different towns (must NOT merge)
      { id: '6', name: 'University College of Engineering, Osmania University (UCEOU)', state: 'Telangana', city: 'Hyderabad' },
      { id: '7', name: 'University college of Engineering,Kothagudam', state: 'Telangana', city: 'Khammam' },
    ];

    const groups = await findDuplicateGroups(mockDb);

    // Group for Chalapathi must exist and contain exactly 2 records
    const citGroup = groups.find((g) => g.key.includes('chalapathi institute of technology'));
    assert.ok(citGroup, 'Chalapathi group should be identified');
    assert.equal(citGroup.list.length, 2);

    // Group for VIT Vellore must contain exactly 2 records (VIT Vellore + Vellore Institute of Technology, Vellore)
    const vitVelloreGroup = groups.find((g) => g.key.includes('vellore institute of technology') && g.key.includes('vellore'));
    assert.ok(vitVelloreGroup, 'VIT Vellore group should be identified');
    assert.equal(vitVelloreGroup.list.length, 2);

    // VIT Chennai must NOT be grouped into VIT Vellore
    const hasChennaiInVellore = vitVelloreGroup.list.some((c) => c.name.includes('Chennai'));
    assert.equal(hasChennaiInVellore, false, 'VIT Chennai must not be in VIT Vellore group');

    // UCEOU and Kothagudem must NOT be grouped together
    const uceGroup = groups.find((g) => g.list.some((c) => c.name.includes('UCEOU') && g.list.some((c) => c.name.includes('Kothagudam'))));
    assert.equal(uceGroup, undefined, 'UCEOU and Kothagudem constituent colleges must not be grouped together');
  });

  await t.test('6. toCleanTitleCase formats ALL CAPS raw names cleanly', () => {
    assert.equal(toCleanTitleCase('ANDHRA LOYOLA COLLEGE'), 'Andhra Loyola College');
    assert.equal(toCleanTitleCase('Chalapathi Institute of Technology (CIT)'), 'Chalapathi Institute of Technology (CIT)');
  });
});
