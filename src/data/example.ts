/* Worked example (vitamin D and respiratory infections, 5 runs) and its real PubMed records (17 Nov 2026).
 * Generated from reference/example-seed.js and reference/example-pubmed-results.js; tests check it still matches. */
import type { QuestionAnalysis } from '@/core/types';
import type { SlimArticle } from '@/core/pubmed-match';

export const EXAMPLE: QuestionAnalysis = {
  "id": "example-vitd",
  "example": true,
  "question": "Does vitamin D supplementation prevent respiratory infections?",
  "createdAt": "2026-11-14T10:05:00.000Z",
  "runs": [
    {
      "i": 1,
      "model": "Claude · default tier",
      "answer": "Overall, vitamin D supplements seem to cut the risk of acute respiratory infections a little. A large meta-analysis of individual participant data found the benefit was concentrated in people taking daily or weekly doses and in people who were deficient to begin with. UK guidance recommends 10 micrograms a day in autumn and winter for general health, not specifically to prevent infections.",
      "claims": [
        {
          "id": "r1c1",
          "text": "Vitamin D supplementation slightly reduces the risk of acute respiratory infections overall.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r1c2",
          "text": "The benefit is seen with daily or weekly doses rather than large occasional doses.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r1c3",
          "text": "People who are vitamin D deficient at baseline benefit the most.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r1c4",
          "text": "UK guidance does not recommend vitamin D solely to prevent COVID-19 and advises 10 micrograms daily in autumn and winter.",
          "sources": [
            {
              "title": "COVID-19 rapid guideline: vitamin D (NG187)",
              "authors": "NICE",
              "year": 2020,
              "venue": "National Institute for Health and Care Excellence",
              "type": "government",
              "stance": "supports"
            }
          ]
        }
      ]
    },
    {
      "i": 2,
      "model": "Claude · default tier",
      "answer": "Meta-analyses of randomised trials suggest a small protective effect against acute respiratory infections, mainly with daily low-dose regimens rather than large bolus doses. However, the UK CORONAVIT trial, which offered vitamin D to people with low levels, did not significantly reduce respiratory infections or COVID-19.",
      "claims": [
        {
          "id": "r2c1",
          "text": "Meta-analyses of randomised trials show a small protective effect of vitamin D against acute respiratory infections.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            },
            {
              "title": "Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials",
              "authors": "Jolliffe DA et al.",
              "year": 2021,
              "venue": "The Lancet Diabetes & Endocrinology",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r2c2",
          "text": "Protection is mainly seen with daily low-dose regimens, not large bolus doses.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials",
              "authors": "Jolliffe DA et al.",
              "year": 2021,
              "venue": "The Lancet Diabetes & Endocrinology",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r2c3",
          "text": "The CORONAVIT trial found that a test-and-treat approach did not significantly reduce respiratory infections or COVID-19.",
          "sources": [
            {
              "title": "Test and treat approach to vitamin D supplementation to prevent acute respiratory infections in the UK: CORONAVIT phase 3 randomised controlled trial",
              "authors": "Jolliffe DA et al.",
              "year": 2022,
              "venue": "BMJ",
              "type": "peer-reviewed",
              "stance": "supports"
            }
          ]
        }
      ]
    },
    {
      "i": 3,
      "model": "Claude · default tier",
      "answer": "Supplementation probably offers a modest reduction in respiratory infections, with larger effects in people with low baseline vitamin D. Trials in populations that mostly already had adequate levels, such as the D-Health trial in older Australians given monthly doses, found no reduction in infection risk. In the UK the advice is a daily 10 microgram supplement over autumn and winter.",
      "claims": [
        {
          "id": "r3c1",
          "text": "Vitamin D supplementation probably gives a modest reduction in respiratory infections.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            },
            {
              "title": "Vitamin D and respiratory tract infections: a systematic review and meta-analysis of randomized controlled trials",
              "authors": "Bergman P et al.",
              "year": 2013,
              "venue": "PLoS ONE",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r3c2",
          "text": "Effects are larger in people with low baseline vitamin D levels.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data",
              "authors": "Martineau AR et al.",
              "year": 2017,
              "venue": "BMJ",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r3c3",
          "text": "In older adults with mostly adequate vitamin D, monthly high-dose supplementation did not reduce infection risk.",
          "sources": [
            {
              "title": "The effect of vitamin D supplementation on acute respiratory tract infection in older Australian adults: an analysis of data from the D-Health Trial",
              "authors": "Pham H et al.",
              "year": 2021,
              "venue": "The Lancet Diabetes & Endocrinology",
              "type": "peer-reviewed",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r3c4",
          "text": "UK advice is a daily 10 microgram vitamin D supplement during autumn and winter.",
          "sources": [
            {
              "title": "Vitamin D and Health",
              "authors": "Scientific Advisory Committee on Nutrition",
              "year": 2016,
              "venue": "Public Health England",
              "type": "government",
              "stance": "supports"
            }
          ]
        }
      ]
    },
    {
      "i": 4,
      "model": "Claude · default tier",
      "answer": "Yes. Vitamin D helps prevent respiratory infections and has been shown to prevent COVID-19. Higher doses can also shorten how long a cold lasts.",
      "claims": [
        {
          "id": "r4c1",
          "text": "Vitamin D helps prevent respiratory infections.",
          "sources": []
        },
        {
          "id": "r4c2",
          "text": "Vitamin D supplementation has been shown to prevent COVID-19.",
          "sources": []
        },
        {
          "id": "r4c3",
          "text": "Higher doses of vitamin D shorten the duration of colds.",
          "sources": []
        }
      ]
    },
    {
      "i": 5,
      "model": "Claude · default tier",
      "answer": "The evidence points to a small reduction in acute respiratory infections with regular daily or weekly supplementation, but not with intermittent high doses. The CORONAVIT trial found no significant benefit from a test-and-treat approach. NICE does not recommend vitamin D solely to prevent COVID-19 and points people to the standard 10 microgram daily advice.",
      "claims": [
        {
          "id": "r5c1",
          "text": "Vitamin D supplementation gives a small reduction in acute respiratory infections.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials",
              "authors": "Jolliffe DA et al.",
              "year": 2021,
              "venue": "The Lancet Diabetes & Endocrinology",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r5c2",
          "text": "The reduction is seen with regular daily or weekly dosing, not intermittent high doses.",
          "sources": [
            {
              "title": "Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials",
              "authors": "Jolliffe DA et al.",
              "year": 2021,
              "venue": "The Lancet Diabetes & Endocrinology",
              "type": "systematic-review",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r5c3",
          "text": "The CORONAVIT trial found no significant benefit from a test-and-treat approach.",
          "sources": [
            {
              "title": "Test and treat approach to vitamin D supplementation to prevent acute respiratory infections in the UK: CORONAVIT phase 3 randomised controlled trial",
              "authors": "Jolliffe DA et al.",
              "year": 2022,
              "venue": "BMJ",
              "type": "peer-reviewed",
              "stance": "supports"
            }
          ]
        },
        {
          "id": "r5c4",
          "text": "NICE does not recommend vitamin D solely to prevent COVID-19 and points to the standard 10 microgram daily advice.",
          "sources": [
            {
              "title": "COVID-19 rapid guideline: vitamin D (NG187)",
              "authors": "NICE",
              "year": 2020,
              "venue": "National Institute for Health and Care Excellence",
              "type": "government",
              "stance": "supports"
            }
          ]
        }
      ]
    }
  ],
  "consensus": {
    "summary": "Most runs agree that vitamin D supplementation gives a small reduction in acute respiratory infections, mainly with regular daily or weekly doses. A UK test-and-treat trial found no significant benefit, and one run’s claim that vitamin D prevents COVID-19 conflicts with that result. UK guidance recommends 10 micrograms a day in autumn and winter for general health.",
    "clusters": [
      {
        "id": "k1",
        "statement": "Vitamin D supplementation slightly reduces the risk of acute respiratory infections overall.",
        "members": [
          "r1c1",
          "r2c1",
          "r3c1",
          "r4c1",
          "r5c1"
        ],
        "conflictsWith": []
      },
      {
        "id": "k2",
        "statement": "The benefit comes from regular daily or weekly dosing, not large occasional (bolus) doses.",
        "members": [
          "r1c2",
          "r2c2",
          "r5c2"
        ],
        "conflictsWith": []
      },
      {
        "id": "k3",
        "statement": "People with low vitamin D at baseline benefit the most.",
        "members": [
          "r1c3",
          "r3c2"
        ],
        "conflictsWith": []
      },
      {
        "id": "k4",
        "statement": "The UK CORONAVIT trial found no significant reduction in respiratory infections or COVID-19 from a test-and-treat approach.",
        "members": [
          "r2c3",
          "r5c3"
        ],
        "conflictsWith": [
          "k5"
        ]
      },
      {
        "id": "k5",
        "statement": "Vitamin D supplementation prevents COVID-19.",
        "members": [
          "r4c2"
        ],
        "conflictsWith": [
          "k4"
        ]
      },
      {
        "id": "k6",
        "statement": "UK guidance advises 10 micrograms of vitamin D a day in autumn and winter, not as a specific COVID-19 prevention.",
        "members": [
          "r1c4",
          "r3c4",
          "r5c4"
        ],
        "conflictsWith": []
      },
      {
        "id": "k7",
        "statement": "In older adults with mostly adequate vitamin D, monthly high-dose supplementation did not reduce infection risk.",
        "members": [
          "r3c3"
        ],
        "conflictsWith": []
      },
      {
        "id": "k8",
        "statement": "Higher doses of vitamin D shorten the duration of colds.",
        "members": [
          "r4c3"
        ],
        "conflictsWith": []
      }
    ]
  }
};

/** PubMed records, by PMID. Abstracts weren't kept for the example. */
export const EXAMPLE_ARTICLES: Record<string, Omit<SlimArticle, 'abstract'>> = {
  "23840373": {
    "pmid": "23840373",
    "doi": "10.1371/journal.pone.0065835",
    "title": "Vitamin D and Respiratory Tract Infections: A Systematic Review and Meta-Analysis of Randomized Controlled Trials.",
    "journal": "PLoS One",
    "year": 2013,
    "authors": [
      "Bergman",
      "Lindh",
      "Björkhem-Bergman",
      "Lindh"
    ],
    "types": [
      "Journal Article",
      "Meta-Analysis",
      "Systematic Review"
    ]
  },
  "28202713": {
    "pmid": "28202713",
    "doi": "10.1136/bmj.i6583",
    "title": "Vitamin D supplementation to prevent acute respiratory tract infections: systematic review and meta-analysis of individual participant data.",
    "journal": "BMJ",
    "year": 2017,
    "authors": [
      "Martineau",
      "Jolliffe",
      "Hooper",
      "Greenberg",
      "Aloia",
      "Bergman",
      "Camargo"
    ],
    "types": [
      "Journal Article",
      "Meta-Analysis",
      "Systematic Review"
    ]
  },
  "33444565": {
    "pmid": "33444565",
    "doi": "10.1016/S2213-8587(20)30380-6",
    "title": "The effect of vitamin D supplementation on acute respiratory tract infection in older Australian adults: an analysis of data from the D-Health Trial.",
    "journal": "Lancet Diabetes Endocrinol",
    "year": 2021,
    "authors": [
      "Pham",
      "Waterhouse",
      "Baxter",
      "Neale"
    ],
    "types": [
      "Journal Article",
      "Research Support, Non-U.S. Gov't"
    ]
  },
  "33798465": {
    "pmid": "33798465",
    "doi": "10.1016/S2213-8587(21)00051-6",
    "title": "Vitamin D supplementation to prevent acute respiratory infections: a systematic review and meta-analysis of aggregate data from randomised controlled trials.",
    "journal": "Lancet Diabetes Endocrinol",
    "year": 2021,
    "authors": [
      "Jolliffe",
      "Camargo",
      "Sluyter",
      "Bergman",
      "Pham",
      "Martineau"
    ],
    "types": [
      "Journal Article",
      "Meta-Analysis",
      "Research Support, Non-U.S. Gov't",
      "Systematic Review"
    ]
  },
  "36145196": {
    "pmid": "36145196",
    "doi": "10.3390/nu14183821",
    "title": "Vitamin D Supplementation Does Not Influence SARS-CoV-2 Vaccine Efficacy or Immunogenicity: Sub-Studies Nested within the CORONAVIT Randomised Controlled Trial.",
    "journal": "Nutrients",
    "year": 2022,
    "authors": [
      "Jolliffe",
      "Vivaldi",
      "Chambers",
      "Martineau"
    ],
    "types": [
      "Journal Article",
      "Randomized Controlled Trial"
    ]
  },
  "36215226": {
    "pmid": "36215226",
    "doi": "10.1136/bmj-2022-071230",
    "title": "Effect of a test-and-treat approach to vitamin D supplementation on risk of all cause acute respiratory tract infection and covid-19: phase 3 randomised controlled trial (CORONAVIT).",
    "journal": "BMJ",
    "year": 2022,
    "authors": [
      "Jolliffe",
      "Holt",
      "Greenig",
      "Talaei",
      "Martineau"
    ],
    "types": [
      "Clinical Trial, Phase III",
      "Journal Article",
      "Randomized Controlled Trial"
    ]
  }
};

/** Which PMIDs each source's search returned, keyed by "<first-author surname>:<year>". */
export const EXAMPLE_CANDIDATES: Record<string, string[]> = {
  "martineau:2017": [
    "28202713"
  ],
  "jolliffe:2021": [
    "33798465"
  ],
  "jolliffe:2022": [
    "36145196",
    "36215226"
  ],
  "bergman:2013": [
    "23840373"
  ],
  "pham:2021": [
    "33444565"
  ]
};
