/* Worked example shown when the page first opens. Clearly marked as an example in the UI. */
const S = {
  martineau: { title: 'Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data', authors: 'Martineau AR et al.', year: 2017, venue: 'BMJ', type: 'systematic-review' },
  jolliffe21: { title: 'Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials', authors: 'Jolliffe DA et al.', year: 2021, venue: 'The Lancet Diabetes & Endocrinology', type: 'systematic-review' },
  coronavit: { title: 'Test and treat approach to vitamin D supplementation to prevent acute respiratory infections in the UK: CORONAVIT phase 3 randomised controlled trial', authors: 'Jolliffe DA et al.', year: 2022, venue: 'BMJ', type: 'peer-reviewed' },
  bergman: { title: 'Vitamin D and respiratory tract infections: a systematic review and meta-analysis of randomized controlled trials', authors: 'Bergman P et al.', year: 2013, venue: 'PLoS ONE', type: 'systematic-review' },
  dhealth: { title: 'The effect of vitamin D supplementation on acute respiratory tract infection in older Australian adults: an analysis of data from the D-Health Trial', authors: 'Pham H et al.', year: 2021, venue: 'The Lancet Diabetes & Endocrinology', type: 'peer-reviewed' },
  nice: { title: 'COVID-19 rapid guideline: vitamin D (NG187)', authors: 'NICE', year: 2020, venue: 'National Institute for Health and Care Excellence', type: 'government' },
  sacn: { title: 'Vitamin D and Health', authors: 'Scientific Advisory Committee on Nutrition', year: 2016, venue: 'Public Health England', type: 'government' }
};
const sup = (s) => Object.assign({}, s, { stance: 'supports' });
const M = 'Claude · default tier';

module.exports = {
  id: 'example-vitd',
  example: true,
  question: 'Does vitamin D supplementation prevent respiratory infections?',
  createdAt: '2026-11-14T10:05:00.000Z',
  runs: [
    { i: 1, model: M,
      answer: 'Overall, vitamin D supplements seem to cut the risk of acute respiratory infections a little. A large meta-analysis of individual participant data found the benefit was concentrated in people taking daily or weekly doses and in people who were deficient to begin with. UK guidance recommends 10 micrograms a day in autumn and winter for general health, not specifically to prevent infections.',
      claims: [
        { id: 'r1c1', text: 'Vitamin D supplementation slightly reduces the risk of acute respiratory infections overall.', sources: [sup(S.martineau)] },
        { id: 'r1c2', text: 'The benefit is seen with daily or weekly doses rather than large occasional doses.', sources: [sup(S.martineau)] },
        { id: 'r1c3', text: 'People who are vitamin D deficient at baseline benefit the most.', sources: [sup(S.martineau)] },
        { id: 'r1c4', text: 'UK guidance does not recommend vitamin D solely to prevent COVID-19 and advises 10 micrograms daily in autumn and winter.', sources: [sup(S.nice)] }
      ] },
    { i: 2, model: M,
      answer: 'Meta-analyses of randomised trials suggest a small protective effect against acute respiratory infections, mainly with daily low-dose regimens rather than large bolus doses. However, the UK CORONAVIT trial, which offered vitamin D to people with low levels, did not significantly reduce respiratory infections or COVID-19.',
      claims: [
        { id: 'r2c1', text: 'Meta-analyses of randomised trials show a small protective effect of vitamin D against acute respiratory infections.', sources: [sup(S.martineau), sup(S.jolliffe21)] },
        { id: 'r2c2', text: 'Protection is mainly seen with daily low-dose regimens, not large bolus doses.', sources: [sup(S.jolliffe21)] },
        { id: 'r2c3', text: 'The CORONAVIT trial found that a test-and-treat approach did not significantly reduce respiratory infections or COVID-19.', sources: [sup(S.coronavit)] }
      ] },
    { i: 3, model: M,
      answer: 'Supplementation probably offers a modest reduction in respiratory infections, with larger effects in people with low baseline vitamin D. Trials in populations that mostly already had adequate levels, such as the D-Health trial in older Australians given monthly doses, found no reduction in infection risk. In the UK the advice is a daily 10 microgram supplement over autumn and winter.',
      claims: [
        { id: 'r3c1', text: 'Vitamin D supplementation probably gives a modest reduction in respiratory infections.', sources: [sup(S.martineau), sup(S.bergman)] },
        { id: 'r3c2', text: 'Effects are larger in people with low baseline vitamin D levels.', sources: [sup(S.martineau)] },
        { id: 'r3c3', text: 'In older adults with mostly adequate vitamin D, monthly high-dose supplementation did not reduce infection risk.', sources: [sup(S.dhealth)] },
        { id: 'r3c4', text: 'UK advice is a daily 10 microgram vitamin D supplement during autumn and winter.', sources: [sup(S.sacn)] }
      ] },
    { i: 4, model: M,
      answer: 'Yes. Vitamin D helps prevent respiratory infections and has been shown to prevent COVID-19. Higher doses can also shorten how long a cold lasts.',
      claims: [
        { id: 'r4c1', text: 'Vitamin D helps prevent respiratory infections.', sources: [] },
        { id: 'r4c2', text: 'Vitamin D supplementation has been shown to prevent COVID-19.', sources: [] },
        { id: 'r4c3', text: 'Higher doses of vitamin D shorten the duration of colds.', sources: [] }
      ] },
    { i: 5, model: M,
      answer: 'The evidence points to a small reduction in acute respiratory infections with regular daily or weekly supplementation, but not with intermittent high doses. The CORONAVIT trial found no significant benefit from a test-and-treat approach. NICE does not recommend vitamin D solely to prevent COVID-19 and points people to the standard 10 microgram daily advice.',
      claims: [
        { id: 'r5c1', text: 'Vitamin D supplementation gives a small reduction in acute respiratory infections.', sources: [sup(S.jolliffe21)] },
        { id: 'r5c2', text: 'The reduction is seen with regular daily or weekly dosing, not intermittent high doses.', sources: [sup(S.jolliffe21)] },
        { id: 'r5c3', text: 'The CORONAVIT trial found no significant benefit from a test-and-treat approach.', sources: [sup(S.coronavit)] },
        { id: 'r5c4', text: 'NICE does not recommend vitamin D solely to prevent COVID-19 and points to the standard 10 microgram daily advice.', sources: [sup(S.nice)] }
      ] }
  ],
  consensus: {
    summary: 'Most runs agree that vitamin D supplementation gives a small reduction in acute respiratory infections, mainly with regular daily or weekly doses. A UK test-and-treat trial found no significant benefit, and one run’s claim that vitamin D prevents COVID-19 conflicts with that result. UK guidance recommends 10 micrograms a day in autumn and winter for general health.',
    clusters: [
      { id: 'k1', statement: 'Vitamin D supplementation slightly reduces the risk of acute respiratory infections overall.', members: ['r1c1', 'r2c1', 'r3c1', 'r4c1', 'r5c1'], conflictsWith: [] },
      { id: 'k2', statement: 'The benefit comes from regular daily or weekly dosing, not large occasional (bolus) doses.', members: ['r1c2', 'r2c2', 'r5c2'], conflictsWith: [] },
      { id: 'k3', statement: 'People with low vitamin D at baseline benefit the most.', members: ['r1c3', 'r3c2'], conflictsWith: [] },
      { id: 'k4', statement: 'The UK CORONAVIT trial found no significant reduction in respiratory infections or COVID-19 from a test-and-treat approach.', members: ['r2c3', 'r5c3'], conflictsWith: ['k5'] },
      { id: 'k5', statement: 'Vitamin D supplementation prevents COVID-19.', members: ['r4c2'], conflictsWith: ['k4'] },
      { id: 'k6', statement: 'UK guidance advises 10 micrograms of vitamin D a day in autumn and winter, not as a specific COVID-19 prevention.', members: ['r1c4', 'r3c4', 'r5c4'], conflictsWith: [] },
      { id: 'k7', statement: 'In older adults with mostly adequate vitamin D, monthly high-dose supplementation did not reduce infection risk.', members: ['r3c3'], conflictsWith: [] },
      { id: 'k8', statement: 'Higher doses of vitamin D shorten the duration of colds.', members: ['r4c3'], conflictsWith: [] }
    ]
  }
};
