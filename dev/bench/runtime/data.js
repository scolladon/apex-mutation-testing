window.BENCHMARK_DATA = {
  "lastUpdate": 1796397872941,
  "repoUrl": "https://github.com/scolladon/apex-mutation-testing",
  "entries": {
    "Runtime Benchmark": [
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "699884b7b7929418efb489be5a567a400a13fb5d",
          "message": "feat(perf): add comprehensive performance testing infrastructure (#115)",
          "timestamp": "2026-04-02T16:25:51+02:00",
          "tree_id": "64e35e982386a415accd6a6d98df1047527ee20b",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/699884b7b7929418efb489be5a567a400a13fb5d"
        },
        "date": 1775140079547,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 6056,
            "range": "±0.71%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 106,
            "range": "±5.26%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1294,
            "range": "±1.56%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 23,
            "range": "±2.35%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 402,
            "range": "±1.61%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 8,
            "range": "±3.50%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 77,
            "range": "±5.89%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 146,
            "range": "±5.26%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 19,
            "range": "±3.33%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 31,
            "range": "±2.89%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 6,
            "range": "±2.82%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 10,
            "range": "±4.18%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.97%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "17b0003d617ce596cd4e6e5af589095e0f205e97",
          "message": "chore(ci): compare perf benchmarks on same runner to eliminate CI noise (#118)",
          "timestamp": "2026-04-11T00:20:06+02:00",
          "tree_id": "6486f861fd728edd51ac1986b9ec143d576b6da3",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/17b0003d617ce596cd4e6e5af589095e0f205e97"
        },
        "date": 1775859717684,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 6285,
            "range": "±0.59%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 119,
            "range": "±3.72%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1329,
            "range": "±1.47%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±3.42%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 420,
            "range": "±1.03%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±1.46%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 71,
            "range": "±6.75%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 126,
            "range": "±4.04%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 18,
            "range": "±2.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 26,
            "range": "±1.51%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 6,
            "range": "±0.77%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 9,
            "range": "±2.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.32%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d1729f47b554e7b7ad870463c19a0daa563f9389",
          "message": "ci(perf): post same-runner perf comparison as PR comment (#119)",
          "timestamp": "2026-04-12T17:08:24+02:00",
          "tree_id": "6b1e9ed8a7d3a286b00e2068c28fbccd7eab223c",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/d1729f47b554e7b7ad870463c19a0daa563f9389"
        },
        "date": 1776006612926,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7186,
            "range": "±0.52%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 117,
            "range": "±5.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1505,
            "range": "±1.50%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±2.97%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 473,
            "range": "±1.04%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±3.51%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 84,
            "range": "±7.10%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 155,
            "range": "±6.11%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 22,
            "range": "±1.46%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 35,
            "range": "±1.93%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 7,
            "range": "±0.94%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±3.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±1.67%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "9f1d304c560755a90a4bbc2bc64ac2f59008e163",
          "message": "fix: performance, security, test and correctness issues (#120)",
          "timestamp": "2026-04-18T12:51:40+02:00",
          "tree_id": "f8ea11a2ca1229034ddfdc9ac3ec1ec2b912a4ce",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/9f1d304c560755a90a4bbc2bc64ac2f59008e163"
        },
        "date": 1776509622513,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7239,
            "range": "±0.65%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 117,
            "range": "±4.14%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1503,
            "range": "±1.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±3.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 470,
            "range": "±1.32%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±1.37%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 108,
            "range": "±5.52%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 153,
            "range": "±6.83%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 25,
            "range": "±4.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 34,
            "range": "±1.98%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 9,
            "range": "±3.58%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 11,
            "range": "±5.07%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.39%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2b04296513d2158b20149de4f9ece15991eedbab",
          "message": "feat: opt-in mutation grouping (DSATUR) to reduce deployments (#122)",
          "timestamp": "2026-05-05T17:07:23+02:00",
          "tree_id": "cae4e73e62833ee95d4d034b0afbcde1e388d379",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/2b04296513d2158b20149de4f9ece15991eedbab"
        },
        "date": 1777993872196,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7564,
            "range": "±0.82%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 124,
            "range": "±4.05%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1605,
            "range": "±1.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 26,
            "range": "±1.32%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 501,
            "range": "±1.56%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±2.45%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 111,
            "range": "±4.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 165,
            "range": "±4.26%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 28,
            "range": "±3.59%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 36,
            "range": "±1.87%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±0.95%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.56%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "saman.attar@outlook.com",
            "name": "Saman Attar",
            "username": "SamanAttar"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "a6fb2b78e865c19a5cf06917a32477b13423f907",
          "message": "fix: restrict UOI mutations to identifier primaries only (#127)\n\nCo-authored-by: Sébastien Colladon <colladonsebastien@gmail.com>",
          "timestamp": "2026-06-01T14:48:25+02:00",
          "tree_id": "bee60ced4d5a1213d7c72c7c924ed39ae7a5e993",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/a6fb2b78e865c19a5cf06917a32477b13423f907"
        },
        "date": 1780318269558,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 6455,
            "range": "±0.78%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 123,
            "range": "±4.29%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1384,
            "range": "±0.96%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 26,
            "range": "±1.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 436,
            "range": "±1.35%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±2.60%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 112,
            "range": "±4.66%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 167,
            "range": "±4.27%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 27,
            "range": "±3.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 35,
            "range": "±2.63%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.35%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±5.38%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.42%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "34024946+zanstaszek9@users.noreply.github.com",
            "name": "Stanislaw Zan",
            "username": "zanstaszek9"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "d904f59d763fc77f1a86ab3af273649f4ba39c14",
          "message": "fix: added handling for aggregated coverage when per-test data is una… (#129)\n\nCo-authored-by: Stanislaw Zan <szan@exactsciences.com>\nCo-authored-by: Sébastien Colladon <colladonsebastien@gmail.com>",
          "timestamp": "2026-07-15T08:04:23+02:00",
          "tree_id": "3b1bc0701ef6da1be275dcbfda764f07c0e01fe7",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/d904f59d763fc77f1a86ab3af273649f4ba39c14"
        },
        "date": 1784095580395,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7821,
            "range": "±0.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 132,
            "range": "±4.05%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1690,
            "range": "±0.62%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±7.06%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 523,
            "range": "±2.64%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.04%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 124,
            "range": "±4.06%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 161,
            "range": "±5.83%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 31,
            "range": "±3.15%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 32,
            "range": "±7.06%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±1.75%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±3.06%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.36%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "77828d88df121f57f62f40b4f5997d9683298727",
          "message": "chore: upgrade node engine floor to 22 with 22/24/26 support (#132)",
          "timestamp": "2026-07-15T13:04:53+02:00",
          "tree_id": "3979e68b0f917f505c5adb44d4233a3191689c13",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/77828d88df121f57f62f40b4f5997d9683298727"
        },
        "date": 1784113639571,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7189,
            "range": "±0.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 127,
            "range": "±4.51%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1546,
            "range": "±0.33%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 27,
            "range": "±4.14%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 471,
            "range": "±1.81%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.38%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 126,
            "range": "±5.09%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 167,
            "range": "±6.93%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±1.96%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 38,
            "range": "±2.35%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.68%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±1.72%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±1.25%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "99947d47ee86c40d2e9dc25fa256f278dbcc8e44",
          "message": "fix: allowlist re2 install script for npm 12 (#133)",
          "timestamp": "2026-07-15T15:28:23+02:00",
          "tree_id": "a9ab1d4a4e94ad522b7f5f54472a6babd20f415e",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/99947d47ee86c40d2e9dc25fa256f278dbcc8e44"
        },
        "date": 1784122223998,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7432,
            "range": "±0.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 123,
            "range": "±5.01%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1595,
            "range": "±0.52%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 27,
            "range": "±2.10%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 489,
            "range": "±2.14%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.85%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 100,
            "range": "±7.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 172,
            "range": "±5.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±3.20%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±3.33%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±3.06%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±3.29%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.20%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "fadb73c394a9b17d8b5c44535de8595ab3f354d7",
          "message": "fix: replace re2 with re2js to eliminate npm 12 install-script friction (#135)",
          "timestamp": "2026-07-15T17:44:15+02:00",
          "tree_id": "5b18f8b07034216f23046fad20e56cbb59c90f95",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/fadb73c394a9b17d8b5c44535de8595ab3f354d7"
        },
        "date": 1784130379631,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7484,
            "range": "±0.39%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 123,
            "range": "±5.07%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1620,
            "range": "±0.35%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 27,
            "range": "±1.94%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 495,
            "range": "±2.01%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±2.02%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 121,
            "range": "±5.49%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 177,
            "range": "±4.42%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±2.72%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 39,
            "range": "±1.34%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±3.04%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 10,
            "range": "±11.74%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.67%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c78f1a787c6a0cb0e592da21d5ff741d0fb697f9",
          "message": "ci: publish pull request previews to pkg.pr.new and modernise dependency management (#137)",
          "timestamp": "2026-08-06T15:18:53+02:00",
          "tree_id": "c282063b00be15cd2799a5216bf13a3b166bc240",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/c78f1a787c6a0cb0e592da21d5ff741d0fb697f9"
        },
        "date": 1786022489087,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 6844,
            "range": "±0.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 123,
            "range": "±4.36%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1483,
            "range": "±0.40%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±6.05%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 455,
            "range": "±1.78%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.62%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 117,
            "range": "±3.93%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 155,
            "range": "±6.69%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±3.29%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±4.68%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.52%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±2.61%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.19%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2f7ea8082132f946873fd595015bb7c7c24997dc",
          "message": "feat: accept multiple apex test classes in the mutation perimeter (#141)",
          "timestamp": "2026-08-07T10:04:40+02:00",
          "tree_id": "87f6a360fc540d73dc69b9da11a96acef6e557f2",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/2f7ea8082132f946873fd595015bb7c7c24997dc"
        },
        "date": 1786089994204,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7723,
            "range": "±0.56%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 120,
            "range": "±4.17%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1689,
            "range": "±0.51%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 24,
            "range": "±6.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 521,
            "range": "±1.86%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±2.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 120,
            "range": "±4.47%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 159,
            "range": "±5.61%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 29,
            "range": "±3.71%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 36,
            "range": "±5.28%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.41%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±3.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.24%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "b257c8b21bdcd79a69ec8df9ac427e58dfe4b434",
          "message": "feat: accept apex test suites as the mutation perimeter (#144)",
          "timestamp": "2026-08-07T14:11:32+02:00",
          "tree_id": "b281a4f3241c9655dc7b9318f93e00665e100a31",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/b257c8b21bdcd79a69ec8df9ac427e58dfe4b434"
        },
        "date": 1786104817506,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 8371,
            "range": "±0.40%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 134,
            "range": "±4.22%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1792,
            "range": "±0.51%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 26,
            "range": "±7.29%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 555,
            "range": "±1.77%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.13%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 127,
            "range": "±4.36%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 170,
            "range": "±6.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 32,
            "range": "±2.64%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 39,
            "range": "±5.40%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±1.29%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±2.77%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.32%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "0c1f51a554c69f9e59448140f5dea424b0ef2371",
          "message": "fix: validate apex class names against the identifier grammar before any org call (#146)",
          "timestamp": "2026-08-07T16:13:56+02:00",
          "tree_id": "27134b96b4afc3b359c91936e55af0b8b06c3b82",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/0c1f51a554c69f9e59448140f5dea424b0ef2371"
        },
        "date": 1786112174183,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 8049,
            "range": "±0.35%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 125,
            "range": "±4.32%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1716,
            "range": "±0.48%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±5.61%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 529,
            "range": "±2.04%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.41%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 124,
            "range": "±4.01%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 151,
            "range": "±8.25%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 28,
            "range": "±4.73%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±3.45%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.94%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±3.52%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.76%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "3f3a0d957354438de4194e1eee6f25482bed0f09",
          "message": "test: kill every killable mutant and document the equivalents (#147)",
          "timestamp": "2026-08-07T19:14:45+02:00",
          "tree_id": "bbbc099d3c8b217d1184d203bd331b3e5e722705",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/3f3a0d957354438de4194e1eee6f25482bed0f09"
        },
        "date": 1786123008091,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7780,
            "range": "±0.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 128,
            "range": "±4.68%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1695,
            "range": "±0.54%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±7.33%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 522,
            "range": "±2.36%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.82%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 127,
            "range": "±4.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 162,
            "range": "±6.57%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 32,
            "range": "±2.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 39,
            "range": "±4.54%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±2.25%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±3.02%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±4.25%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "103c335bb2e5c35670c97a848a6630a6cf6b80ee",
          "message": "feat: skip unusable test classes with a reason instead of aborting the run (#148)",
          "timestamp": "2026-08-08T08:53:31+02:00",
          "tree_id": "e5c22053c39d8f02797b20680619d22a3e049de5",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/103c335bb2e5c35670c97a848a6630a6cf6b80ee"
        },
        "date": 1786172131916,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 10672,
            "range": "±0.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 179,
            "range": "±3.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 2301,
            "range": "±0.36%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 35,
            "range": "±6.92%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 709,
            "range": "±1.62%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 13,
            "range": "±0.89%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 171,
            "range": "±3.68%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 204,
            "range": "±7.00%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 40,
            "range": "±3.15%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 51,
            "range": "±2.10%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±1.39%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 16,
            "range": "±3.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±0.60%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "2b737f3370d44c7e8fe7f10f1d1c14ee95ce7cde",
          "message": "feat: run single-class test payloads through the synchronous tooling resource (#150)",
          "timestamp": "2026-08-09T18:17:00+02:00",
          "tree_id": "70181048259c5b760519aff274c1f022a4f6d067",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/2b737f3370d44c7e8fe7f10f1d1c14ee95ce7cde"
        },
        "date": 1786292340988,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7138,
            "range": "±0.40%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 126,
            "range": "±4.13%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1528,
            "range": "±0.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±8.00%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 476,
            "range": "±2.12%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±2.83%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 121,
            "range": "±4.26%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 159,
            "range": "±5.43%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±4.18%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±4.85%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.81%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±2.79%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.23%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "bd77dcdd004c42e0cf095e666b1a16ba3e5974b7",
          "message": "fix: roll back the mutated apex class when the mutation loop fails (#151)",
          "timestamp": "2026-08-09T21:14:24+02:00",
          "tree_id": "21f2460565698482142cf172c57f43c443659018",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/bd77dcdd004c42e0cf095e666b1a16ba3e5974b7"
        },
        "date": 1786302985624,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7760,
            "range": "±0.47%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 124,
            "range": "±4.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1666,
            "range": "±0.53%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±7.06%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 490,
            "range": "±3.49%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.61%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 121,
            "range": "±3.80%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 159,
            "range": "±5.76%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±3.74%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±5.28%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.32%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±6.61%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±1.96%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f688817ec475e39860e07d0a2cb73a4fe75a85cb",
          "message": "refactor: decouple mutation orchestration from the org SDK behind ports (#153)",
          "timestamp": "2026-08-18T17:27:48+02:00",
          "tree_id": "fea35f987d1bef90b157cc61c34d63519bec2c83",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/f688817ec475e39860e07d0a2cb73a4fe75a85cb"
        },
        "date": 1787066978392,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7958,
            "range": "±0.88%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 130,
            "range": "±4.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1854,
            "range": "±0.42%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 27,
            "range": "±8.25%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 580,
            "range": "±1.74%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.12%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 129,
            "range": "±4.68%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 170,
            "range": "±5.79%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 33,
            "range": "±1.97%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±10.47%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±6.09%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±1.04%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±3.77%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "1192ff0f4b5fecb570a8dda7348979bfe0d487d5",
          "message": "chore: remove orphaned test fixtures and a stale vulnerability suppression (#154)",
          "timestamp": "2026-08-18T17:49:42+02:00",
          "tree_id": "8066cbb5b4db8f57a5efed8616232d76a9773ffd",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/1192ff0f4b5fecb570a8dda7348979bfe0d487d5"
        },
        "date": 1787068297286,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7417,
            "range": "±0.47%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 122,
            "range": "±4.28%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1608,
            "range": "±0.49%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±5.87%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 490,
            "range": "±2.51%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±2.02%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 118,
            "range": "±4.39%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 160,
            "range": "±5.74%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±3.94%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±4.39%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±6.09%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±3.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±2.43%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "88fc4969d942b0d7fa77e9367ba6f54ae2ff4f93",
          "message": "fix: resolve dependency type names to the org api name (#158)",
          "timestamp": "2026-08-21T12:10:48+02:00",
          "tree_id": "6d022601ad7a083b5669b54d48b4c86387c506e6",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/88fc4969d942b0d7fa77e9367ba6f54ae2ff4f93"
        },
        "date": 1787307175632,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 10796,
            "range": "±0.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 176,
            "range": "±3.18%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 2311,
            "range": "±0.37%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 34,
            "range": "±6.15%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 716,
            "range": "±1.67%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 13,
            "range": "±1.23%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 166,
            "range": "±3.47%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 203,
            "range": "±7.45%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 39,
            "range": "±3.80%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 50,
            "range": "±2.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±2.21%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 17,
            "range": "±3.46%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±0.62%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e7aae5e76918e1deef94b785dd60ea6312b98603",
          "message": "fix: support namespaced orgs by deciding mutability from ManageableState (#160)",
          "timestamp": "2026-08-25T13:52:11+02:00",
          "tree_id": "03e3e6a8d686e7b287a374553606624d74098a42",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/e7aae5e76918e1deef94b785dd60ea6312b98603"
        },
        "date": 1787658852538,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 8354,
            "range": "±0.39%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 127,
            "range": "±4.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1794,
            "range": "±0.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±6.76%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 546,
            "range": "±2.08%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.97%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 101,
            "range": "±5.80%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 161,
            "range": "±5.33%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 29,
            "range": "±3.57%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 37,
            "range": "±4.46%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.90%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±2.69%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.11%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "dd69ee20b47882c45b58845a56c39451ed6c3abd",
          "message": "fix: name the filter that emptied the mutation set (#162)",
          "timestamp": "2026-08-25T14:08:24+02:00",
          "tree_id": "df46fe0b763e42acd78c15a0a9e2e22944b79893",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/dd69ee20b47882c45b58845a56c39451ed6c3abd"
        },
        "date": 1787659828325,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7825,
            "range": "±0.44%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 134,
            "range": "±3.67%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1687,
            "range": "±0.49%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 26,
            "range": "±6.39%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 522,
            "range": "±2.76%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.26%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 127,
            "range": "±4.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 168,
            "range": "±6.19%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 31,
            "range": "±4.15%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 36,
            "range": "±4.51%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±2.02%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±2.90%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.57%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "18f0b7282b95933f82511fe4f047eb7c6dfad539",
          "message": "refactor: route the remaining user-facing errors through the message bundle (#164)",
          "timestamp": "2026-08-25T14:54:38+02:00",
          "tree_id": "f2fe3afbf2e5cbf578b4b358adcd40e1bcfcba07",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/18f0b7282b95933f82511fe4f047eb7c6dfad539"
        },
        "date": 1787662603761,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7750,
            "range": "±1.10%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 123,
            "range": "±4.68%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1700,
            "range": "±0.44%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 26,
            "range": "±7.66%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 504,
            "range": "±3.49%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.13%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 125,
            "range": "±4.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 163,
            "range": "±6.75%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 31,
            "range": "±2.42%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 39,
            "range": "±4.31%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 12,
            "range": "±9.95%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.70%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e362be643b91f387413ba55854c54c56701c9d7f",
          "message": "fix: enforce SOQL literal safety at the query sink (#165)",
          "timestamp": "2026-08-25T15:34:03+02:00",
          "tree_id": "fda585e5d3900593113729dc04199c716d597602",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/e362be643b91f387413ba55854c54c56701c9d7f"
        },
        "date": 1787664964802,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 8263,
            "range": "±0.50%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 129,
            "range": "±4.14%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1775,
            "range": "±0.54%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 25,
            "range": "±8.12%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 554,
            "range": "±2.07%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 9,
            "range": "±7.67%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 126,
            "range": "±4.27%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 160,
            "range": "±6.42%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 31,
            "range": "±2.48%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 38,
            "range": "±4.17%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±2.09%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±3.12%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.95%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "34024946+zanstaszek9@users.noreply.github.com",
            "name": "Stanislaw Zan",
            "username": "zanstaszek9"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "b015732d2fe44844725340c83d19ac6ba62e95b9",
          "message": "feat: adding flow mutations (#168)",
          "timestamp": "2026-11-20T19:14:50+01:00",
          "tree_id": "bed060353ba3a0684a29019ee14ae8a10d469655",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/b015732d2fe44844725340c83d19ac6ba62e95b9"
        },
        "date": 1795198636107,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 9195,
            "range": "±0.64%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 173,
            "range": "±4.19%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1954,
            "range": "±1.22%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 37,
            "range": "±2.27%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 578,
            "range": "±3.51%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 13,
            "range": "±1.13%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 155,
            "range": "±4.37%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 205,
            "range": "±10.12%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 39,
            "range": "±2.86%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 50,
            "range": "±1.28%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±1.79%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 17,
            "range": "±2.41%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±1.81%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f12492f80b40c7d0656f6c0309c60f93d8021191",
          "message": "feat!: refuse to run the apex command against a production org (#170)",
          "timestamp": "2026-11-30T16:47:43+01:00",
          "tree_id": "7542bd0e099fbfd2e7ce17064b6cab300eeb9426",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/f12492f80b40c7d0656f6c0309c60f93d8021191"
        },
        "date": 1796053799488,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 9497,
            "range": "±0.68%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 167,
            "range": "±4.48%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 2057,
            "range": "±0.62%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 36,
            "range": "±3.60%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 640,
            "range": "±1.81%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 13,
            "range": "±1.08%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 154,
            "range": "±4.39%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 240,
            "range": "±3.73%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 39,
            "range": "±3.22%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 51,
            "range": "±1.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±1.36%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 17,
            "range": "±1.30%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±2.71%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "799d3539b3dea278d57f61068b38bab921dec469",
          "message": "perf: cut the org round trips a campaign makes (#171)",
          "timestamp": "2026-11-30T18:27:42+01:00",
          "tree_id": "6e0655fa44a36f1a8f616a4d3b2859263aaf399b",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/799d3539b3dea278d57f61068b38bab921dec469"
        },
        "date": 1796059799514,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 10055,
            "range": "±0.26%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 195,
            "range": "±2.11%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 2138,
            "range": "±0.26%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 38,
            "range": "±0.85%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 663,
            "range": "±0.61%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 13,
            "range": "±1.88%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 182,
            "range": "±1.52%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 247,
            "range": "±1.87%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 40,
            "range": "±1.43%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 52,
            "range": "±1.73%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±1.15%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 17,
            "range": "±1.92%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±0.66%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "ce692bbf5615a1c217395d9d004750c50e08313d",
          "message": "fix: restore aer server support (#173)",
          "timestamp": "2026-11-30T19:30:40+01:00",
          "tree_id": "e0928db3fb508f0e5ae128857dfc3759002e1658",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/ce692bbf5615a1c217395d9d004750c50e08313d"
        },
        "date": 1796063606631,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7318,
            "range": "±0.29%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 144,
            "range": "±2.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1556,
            "range": "±0.31%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 29,
            "range": "±0.82%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 491,
            "range": "±0.58%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±1.39%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 109,
            "range": "±4.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 167,
            "range": "±3.00%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±1.73%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 38,
            "range": "±1.61%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.67%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±0.81%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.30%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "c070810278cc5286da066c888a2b55a8164241a3",
          "message": "feat: disable mutants with apex-mutation-testing comments (#174)",
          "timestamp": "2026-12-01T14:16:36+01:00",
          "tree_id": "413eb69cee2444e2c8f111bccd31e1d7ab338828",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/c070810278cc5286da066c888a2b55a8164241a3"
        },
        "date": 1796131147405,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 8176,
            "range": "±0.43%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 163,
            "range": "±2.67%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1772,
            "range": "±0.38%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 33,
            "range": "±1.44%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 549,
            "range": "±0.70%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 11,
            "range": "±1.09%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 147,
            "range": "±2.52%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 213,
            "range": "±1.96%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 34,
            "range": "±2.35%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 45,
            "range": "±2.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 12,
            "range": "±1.19%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 15,
            "range": "±0.93%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 4,
            "range": "±0.40%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "3774e61da236929712f7b12e0539704c9987761b",
          "message": "fix: verify and fix the open follow-ups (#176)",
          "timestamp": "2026-12-01T18:29:25+01:00",
          "tree_id": "ce0b08153f9e57d362ffa9cd56ea996e18ecfe66",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/3774e61da236929712f7b12e0539704c9987761b"
        },
        "date": 1796146382951,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7108,
            "range": "±0.39%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 135,
            "range": "±3.57%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1538,
            "range": "±0.32%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 28,
            "range": "±0.86%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 479,
            "range": "±0.59%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.76%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 126,
            "range": "±3.24%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 181,
            "range": "±2.44%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 30,
            "range": "±2.14%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 39,
            "range": "±1.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 10,
            "range": "±1.30%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±1.93%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.44%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "6d57d7ab5f1f56ab2eec9e26b82d8c9c7fc090d2",
          "message": "fix: deploy each class at its own API version (#178)",
          "timestamp": "2026-12-01T20:33:20+01:00",
          "tree_id": "9bf352daceb550f6aa82b6964e8bd6707ad0c586",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/6d57d7ab5f1f56ab2eec9e26b82d8c9c7fc090d2"
        },
        "date": 1796153759765,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 7703,
            "range": "±0.38%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 140,
            "range": "±3.87%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1649,
            "range": "±0.35%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 29,
            "range": "±0.56%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 505,
            "range": "±1.06%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.74%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 134,
            "range": "±3.26%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 193,
            "range": "±2.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 31,
            "range": "±3.08%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 40,
            "range": "±1.69%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±1.06%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±0.89%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.19%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "f572960187d19c1efcb04a70f7ab586e5d6113c4",
          "message": "fix: aer 1.6.31 triage — empty-return mutants, n/a score, drop aer shims (#179)",
          "timestamp": "2026-12-04T13:02:37+01:00",
          "tree_id": "1eea435eac8953f03f67750f160a7132594ea3d7",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/f572960187d19c1efcb04a70f7ab586e5d6113c4"
        },
        "date": 1796385921124,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 6834,
            "range": "±0.33%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 147,
            "range": "±2.96%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 1464,
            "range": "±0.32%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 30,
            "range": "±0.79%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 449,
            "range": "±0.78%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 10,
            "range": "±0.68%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 135,
            "range": "±2.80%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 191,
            "range": "±2.16%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 32,
            "range": "±1.80%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 40,
            "range": "±1.53%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 11,
            "range": "±1.21%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 13,
            "range": "±1.34%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 3,
            "range": "±0.11%",
            "unit": "ops/sec"
          }
        ]
      },
      {
        "commit": {
          "author": {
            "email": "colladonsebastien@gmail.com",
            "name": "Sebastien",
            "username": "scolladon"
          },
          "committer": {
            "email": "noreply@github.com",
            "name": "GitHub",
            "username": "web-flow"
          },
          "distinct": true,
          "id": "e74ac6c7caba5d0d53b9a98c38242ec355577f6f",
          "message": "fix: stop wasted and free-kill unary and propagation mutants (#181)",
          "timestamp": "2026-12-04T16:21:16+01:00",
          "tree_id": "04154826a5b0dc6ef65651bfddd6badebaf6122d",
          "url": "https://github.com/scolladon/apex-mutation-testing/commit/e74ac6c7caba5d0d53b9a98c38242ec355577f6f"
        },
        "date": 1796397872303,
        "tool": "customBiggerIsBetter",
        "benches": [
          {
            "name": "antlr-lex-small",
            "value": 12876,
            "range": "±0.29%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-small",
            "value": 264,
            "range": "±2.21%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-medium",
            "value": 2806,
            "range": "±0.39%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-medium",
            "value": 52,
            "range": "±1.49%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-lex-large",
            "value": 859,
            "range": "±1.01%",
            "unit": "ops/sec"
          },
          {
            "name": "antlr-parse-large",
            "value": 18,
            "range": "±1.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-compute-mutations",
            "value": 187,
            "range": "±5.31%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-small-type-discovery",
            "value": 255,
            "range": "±7.43%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-compute-mutations",
            "value": 40,
            "range": "±3.05%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-medium-type-discovery",
            "value": 53,
            "range": "±4.46%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-compute-mutations",
            "value": 14,
            "range": "±2.70%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-large-type-discovery",
            "value": 16,
            "range": "±3.45%",
            "unit": "ops/sec"
          },
          {
            "name": "pipeline-apply-all-mutations",
            "value": 6,
            "range": "±2.66%",
            "unit": "ops/sec"
          }
        ]
      }
    ]
  }
}