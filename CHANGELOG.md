# Changelog

<!-- markdownlint-disable MD024 -->

## [2.1.3](https://github.com/scolladon/apex-mutation-testing/compare/v2.1.2...v2.1.3) (2026-12-04)


### Bug Fixes

* stop wasted and free-kill unary and propagation mutants ([#181](https://github.com/scolladon/apex-mutation-testing/issues/181)) ([e74ac6c](https://github.com/scolladon/apex-mutation-testing/commit/e74ac6c7caba5d0d53b9a98c38242ec355577f6f))

## [2.1.2](https://github.com/scolladon/apex-mutation-testing/compare/v2.1.1...v2.1.2) (2026-12-04)


### Bug Fixes

* aer 1.6.31 triage — empty-return mutants, n/a score, drop aer shims ([#179](https://github.com/scolladon/apex-mutation-testing/issues/179)) ([f572960](https://github.com/scolladon/apex-mutation-testing/commit/f572960187d19c1efcb04a70f7ab586e5d6113c4))

## [2.1.1](https://github.com/scolladon/apex-mutation-testing/compare/v2.1.0...v2.1.1) (2026-12-01)


### Bug Fixes

* deploy each class at its own API version ([#178](https://github.com/scolladon/apex-mutation-testing/issues/178)) ([6d57d7a](https://github.com/scolladon/apex-mutation-testing/commit/6d57d7ab5f1f56ab2eec9e26b82d8c9c7fc090d2))
* verify and fix the open follow-ups ([#176](https://github.com/scolladon/apex-mutation-testing/issues/176)) ([3774e61](https://github.com/scolladon/apex-mutation-testing/commit/3774e61da236929712f7b12e0539704c9987761b))

## [2.1.0](https://github.com/scolladon/apex-mutation-testing/compare/v2.0.0...v2.1.0) (2026-12-01)


### Features

* disable mutants with apex-mutation-testing comments ([#174](https://github.com/scolladon/apex-mutation-testing/issues/174)) ([c070810](https://github.com/scolladon/apex-mutation-testing/commit/c070810278cc5286da066c888a2b55a8164241a3))

## [2.0.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.10.0...v2.0.0) (2026-11-30)


### ⚠ BREAKING CHANGES

* refuse to run the apex command against a production org ([#170](https://github.com/scolladon/apex-mutation-testing/issues/170))

### Features

* refuse to run the apex command against a production org ([#170](https://github.com/scolladon/apex-mutation-testing/issues/170)) ([f12492f](https://github.com/scolladon/apex-mutation-testing/commit/f12492f80b40c7d0656f6c0309c60f93d8021191))


### Bug Fixes

* restore aer server support ([#173](https://github.com/scolladon/apex-mutation-testing/issues/173)) ([ce692bb](https://github.com/scolladon/apex-mutation-testing/commit/ce692bbf5615a1c217395d9d004750c50e08313d))


### Performance Improvements

* cut the org round trips a campaign makes ([#171](https://github.com/scolladon/apex-mutation-testing/issues/171)) ([799d353](https://github.com/scolladon/apex-mutation-testing/commit/799d3539b3dea278d57f61068b38bab921dec469))

## [1.10.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.9.1...v1.10.0) (2026-11-20)


### Features

* adding flow mutations ([#168](https://github.com/scolladon/apex-mutation-testing/issues/168)) ([b015732](https://github.com/scolladon/apex-mutation-testing/commit/b015732d2fe44844725340c83d19ac6ba62e95b9))

## [1.9.1](https://github.com/scolladon/apex-mutation-testing/compare/v1.9.0...v1.9.1) (2026-08-25)


### Bug Fixes

* enforce SOQL literal safety at the query sink ([#165](https://github.com/scolladon/apex-mutation-testing/issues/165)) ([e362be6](https://github.com/scolladon/apex-mutation-testing/commit/e362be643b91f387413ba55854c54c56701c9d7f))

## [1.9.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.8.0...v1.9.0) (2026-08-25)


### Features

* run mutation testing against a local aer server ([#155](https://github.com/scolladon/apex-mutation-testing/issues/155)) ([d9be712](https://github.com/scolladon/apex-mutation-testing/commit/d9be7128752cbe31f3132754cb134b4d07c8a3fc))


### Bug Fixes

* name the filter that emptied the mutation set ([#162](https://github.com/scolladon/apex-mutation-testing/issues/162)) ([dd69ee2](https://github.com/scolladon/apex-mutation-testing/commit/dd69ee20b47882c45b58845a56c39451ed6c3abd))
* resolve dependency type names to the org api name ([#158](https://github.com/scolladon/apex-mutation-testing/issues/158)) ([88fc496](https://github.com/scolladon/apex-mutation-testing/commit/88fc4969d942b0d7fa77e9367ba6f54ae2ff4f93))
* support namespaced orgs by deciding mutability from ManageableState ([#160](https://github.com/scolladon/apex-mutation-testing/issues/160)) ([e7aae5e](https://github.com/scolladon/apex-mutation-testing/commit/e7aae5e76918e1deef94b785dd60ea6312b98603))

## [1.8.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.7.4...v1.8.0) (2026-08-09)


### Features

* accept apex test suites as the mutation perimeter ([#144](https://github.com/scolladon/apex-mutation-testing/issues/144)) ([b257c8b](https://github.com/scolladon/apex-mutation-testing/commit/b257c8b21bdcd79a69ec8df9ac427e58dfe4b434))
* accept multiple apex test classes in the mutation perimeter ([#141](https://github.com/scolladon/apex-mutation-testing/issues/141)) ([2f7ea80](https://github.com/scolladon/apex-mutation-testing/commit/2f7ea8082132f946873fd595015bb7c7c24997dc))
* run single-class test payloads through the synchronous tooling resource ([#150](https://github.com/scolladon/apex-mutation-testing/issues/150)) ([2b737f3](https://github.com/scolladon/apex-mutation-testing/commit/2b737f3370d44c7e8fe7f10f1d1c14ee95ce7cde))
* skip unusable test classes with a reason instead of aborting the run ([#148](https://github.com/scolladon/apex-mutation-testing/issues/148)) ([103c335](https://github.com/scolladon/apex-mutation-testing/commit/103c335bb2e5c35670c97a848a6630a6cf6b80ee))


### Bug Fixes

* roll back the mutated apex class when the mutation loop fails ([#151](https://github.com/scolladon/apex-mutation-testing/issues/151)) ([bd77dcd](https://github.com/scolladon/apex-mutation-testing/commit/bd77dcdd004c42e0cf095e666b1a16ba3e5974b7))
* validate apex class names against the identifier grammar before any org call ([#146](https://github.com/scolladon/apex-mutation-testing/issues/146)) ([0c1f51a](https://github.com/scolladon/apex-mutation-testing/commit/0c1f51a554c69f9e59448140f5dea424b0ef2371))

## [1.7.4](https://github.com/scolladon/apex-mutation-testing/compare/v1.7.3...v1.7.4) (2026-07-15)


### Bug Fixes

* replace re2 with re2js to eliminate npm 12 install-script friction ([#135](https://github.com/scolladon/apex-mutation-testing/issues/135)) ([fadb73c](https://github.com/scolladon/apex-mutation-testing/commit/fadb73c394a9b17d8b5c44535de8595ab3f354d7))

## [1.7.3](https://github.com/scolladon/apex-mutation-testing/compare/v1.7.2...v1.7.3) (2026-07-15)


### Bug Fixes

* allowlist re2 install script for npm 12 ([#133](https://github.com/scolladon/apex-mutation-testing/issues/133)) ([99947d4](https://github.com/scolladon/apex-mutation-testing/commit/99947d47ee86c40d2e9dc25fa256f278dbcc8e44))

## [1.7.2](https://github.com/scolladon/apex-mutation-testing/compare/v1.7.1...v1.7.2) (2026-07-15)


### Bug Fixes

* added handling for aggregated coverage when per-test data is una… ([#129](https://github.com/scolladon/apex-mutation-testing/issues/129)) ([d904f59](https://github.com/scolladon/apex-mutation-testing/commit/d904f59d763fc77f1a86ab3af273649f4ba39c14))

## [1.7.1](https://github.com/scolladon/apex-mutation-testing/compare/v1.7.0...v1.7.1) (2026-06-01)


### Bug Fixes

* restrict UOI mutations to identifier primaries only ([#127](https://github.com/scolladon/apex-mutation-testing/issues/127)) ([a6fb2b7](https://github.com/scolladon/apex-mutation-testing/commit/a6fb2b78e865c19a5cf06917a32477b13423f907))

## [1.7.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.6.1...v1.7.0) (2026-05-05)


### Features

* opt-in mutation grouping (DSATUR) to reduce deployments ([#122](https://github.com/scolladon/apex-mutation-testing/issues/122)) ([2b04296](https://github.com/scolladon/apex-mutation-testing/commit/2b04296513d2158b20149de4f9ece15991eedbab))

## [1.6.1](https://github.com/scolladon/apex-mutation-testing/compare/v1.6.0...v1.6.1) (2026-04-18)


### Bug Fixes

* performance, security, test and correctness issues ([#120](https://github.com/scolladon/apex-mutation-testing/issues/120)) ([9f1d304](https://github.com/scolladon/apex-mutation-testing/commit/9f1d304c560755a90a4bbc2bc64ac2f59008e163))

## [1.6.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.5.2...v1.6.0) (2026-04-02)


### Features

* **perf:** add comprehensive performance testing infrastructure ([#115](https://github.com/scolladon/apex-mutation-testing/issues/115)) ([699884b](https://github.com/scolladon/apex-mutation-testing/commit/699884b7b7929418efb489be5a567a400a13fb5d))

## [1.5.2](https://github.com/scolladon/apex-mutation-testing/compare/v1.5.1...v1.5.2) (2026-03-30)


### Bug Fixes

* reduce equivalent mutant generation ([#111](https://github.com/scolladon/apex-mutation-testing/issues/111)) ([0c082b7](https://github.com/scolladon/apex-mutation-testing/commit/0c082b7cac496954b0fb2c35a81fbff52c281ed9))

## [1.5.1](https://github.com/scolladon/apex-mutation-testing/compare/v1.5.0...v1.5.1) (2026-03-27)


### Bug Fixes

* adding condition to skip mutations if parsing a throw statement ([#107](https://github.com/scolladon/apex-mutation-testing/issues/107)) ([c00a3fe](https://github.com/scolladon/apex-mutation-testing/commit/c00a3febaeb716e60ca9e787502c792469fb20b5))
* filter ApexClasses by Namespace ([#104](https://github.com/scolladon/apex-mutation-testing/issues/104)) ([c02d257](https://github.com/scolladon/apex-mutation-testing/commit/c02d25724cc65ec42cec11cf6db6482ace6bc7ef))
* skip UOI Mutator For Non-Numeric References ([#109](https://github.com/scolladon/apex-mutation-testing/issues/109)) ([9cecbb5](https://github.com/scolladon/apex-mutation-testing/commit/9cecbb51affd9e82daf8dad550e369a205a3e436))

## [1.5.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.4.0...v1.5.0) (2026-02-27)


### Features

* add pertinent mutant detection (skip-patterns & line ranges) ([#102](https://github.com/scolladon/apex-mutation-testing/issues/102)) ([717d311](https://github.com/scolladon/apex-mutation-testing/commit/717d31141bbb9396cf175a7710827d1f8d780dc1))
* add plugin configurability via config file and CLI flags ([#101](https://github.com/scolladon/apex-mutation-testing/issues/101)) ([5aff2cf](https://github.com/scolladon/apex-mutation-testing/commit/5aff2cf06aad6625f955a77c6fbc90e022505ddd))
* dry-run mode ([#98](https://github.com/scolladon/apex-mutation-testing/issues/98)) ([4cc86ce](https://github.com/scolladon/apex-mutation-testing/commit/4cc86ce453e85c279465d4f03007bd1df3082f13))
* time estimation and remaining ([#100](https://github.com/scolladon/apex-mutation-testing/issues/100)) ([4da340a](https://github.com/scolladon/apex-mutation-testing/commit/4da340a1e16fb76a7db8a3eeb85edbcd9eece303))

## [1.4.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.3.0...v1.4.0) (2026-02-24)


### Features

* add Argument Propagation Mutator ([#93](https://github.com/scolladon/apex-mutation-testing/issues/93)) ([5a4b596](https://github.com/scolladon/apex-mutation-testing/commit/5a4b596ec598a01594eb87f230870f4848b6453a))
* add Arithmetic Operator Deletion Mutator ([#94](https://github.com/scolladon/apex-mutation-testing/issues/94)) ([18f082c](https://github.com/scolladon/apex-mutation-testing/commit/18f082ca7f75517b5da7eee881e0ef2260e15d8c))
* add Bitwise Operator Mutator ([#85](https://github.com/scolladon/apex-mutation-testing/issues/85)) ([4537673](https://github.com/scolladon/apex-mutation-testing/commit/453767342da6686b9dc09bd729f0323a5c48e932))
* add Inline Constant Mutator ([#74](https://github.com/scolladon/apex-mutation-testing/issues/74)) ([#96](https://github.com/scolladon/apex-mutation-testing/issues/96)) ([211a1e5](https://github.com/scolladon/apex-mutation-testing/commit/211a1e5b4b137858e323495a31c3c103f0ec3d01))
* add Member Variable Mutator ([#88](https://github.com/scolladon/apex-mutation-testing/issues/88)) ([0dee688](https://github.com/scolladon/apex-mutation-testing/commit/0dee68823f7618acf3ff6869538f927bbae1c3d8))
* add Naked Receiver Mutator ([#90](https://github.com/scolladon/apex-mutation-testing/issues/90)) ([8d14f3c](https://github.com/scolladon/apex-mutation-testing/commit/8d14f3c283e10b3c57a5e371b4b48068c90e0cd6))
* add NonVoidMethodCallMutator with type aware defaults + refactor ([#91](https://github.com/scolladon/apex-mutation-testing/issues/91)) ([d3f6415](https://github.com/scolladon/apex-mutation-testing/commit/d3f6415029a1d91b458fbebc8b8aa0cb4c783870))
* add Unary Operator Insertion Mutator ([#87](https://github.com/scolladon/apex-mutation-testing/issues/87)) ([e1fa182](https://github.com/scolladon/apex-mutation-testing/commit/e1fa182cd656dc76055818c7ab3a09b3da50b7b4))

## [1.3.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.2.0...v1.3.0) (2026-02-14)


### Features

* add experimental switch mutator ([#73](https://github.com/scolladon/apex-mutation-testing/issues/73)) ([d7fe14e](https://github.com/scolladon/apex-mutation-testing/commit/d7fe14e65a6a30098b652f3b0a986a19fd69fbdc))


### Bug Fixes

* mark compile errors ([#72](https://github.com/scolladon/apex-mutation-testing/issues/72)) ([eec6d4d](https://github.com/scolladon/apex-mutation-testing/commit/eec6d4d535f3f8ffcb2118af21c249bf922ee6cb))
* **negation:** type-aware NegationMutator with double negation prevention ([#82](https://github.com/scolladon/apex-mutation-testing/issues/82)) ([d851ba7](https://github.com/scolladon/apex-mutation-testing/commit/d851ba71e464a64831d20e8e25c87a70ea3a4126))
* type-aware ArithmeticOperatorMutator to suppress string concatenation mutations ([#84](https://github.com/scolladon/apex-mutation-testing/issues/84)) ([fe7de7e](https://github.com/scolladon/apex-mutation-testing/commit/fe7de7e536957f17a36c63950127dd0f150fccb9))

## [1.2.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.1.0...v1.2.0) (2026-02-03)


### Features

* add arithmetic operator + test ([85ab90c](https://github.com/scolladon/apex-mutation-testing/commit/85ab90cb9d2a6b2252d8b9a32e7b88b7c87c147c))
* add arithmetic operator + test ([e9f8de2](https://github.com/scolladon/apex-mutation-testing/commit/e9f8de298b451cc4f70bfff2791781012a6f4031))
* add constructor call mutator ([#65](https://github.com/scolladon/apex-mutation-testing/issues/65)) ([aaecf1f](https://github.com/scolladon/apex-mutation-testing/commit/aaecf1ff986b5709967bbdf5894a8195e90ab299))
* add invert negatives mutator ([#60](https://github.com/scolladon/apex-mutation-testing/issues/60)) ([6268ede](https://github.com/scolladon/apex-mutation-testing/commit/6268ede244d144ccf58a4cbb03224747eb079a8a))
* add Logical Operator Mutator ([#59](https://github.com/scolladon/apex-mutation-testing/issues/59)) ([7f81a80](https://github.com/scolladon/apex-mutation-testing/commit/7f81a80a23f21c8326f351b6304c34cea599615d))
* add negation mutator ([#61](https://github.com/scolladon/apex-mutation-testing/issues/61)) ([5de9a50](https://github.com/scolladon/apex-mutation-testing/commit/5de9a50942b0119c68874c82ee359c5cc763ee89))
* add remove conditionals mutator ([#66](https://github.com/scolladon/apex-mutation-testing/issues/66)) ([bf36df6](https://github.com/scolladon/apex-mutation-testing/commit/bf36df69ce47870b2d78e00f272aa4d8ae50a0fb))
* add remove increments mutator ([#62](https://github.com/scolladon/apex-mutation-testing/issues/62)) ([903778c](https://github.com/scolladon/apex-mutation-testing/commit/903778c95aa88bf633c89e5101772869fd564e86))
* add switch mutator ([#67](https://github.com/scolladon/apex-mutation-testing/issues/67)) ([6763227](https://github.com/scolladon/apex-mutation-testing/commit/67632273e854b257738e7b71ed99faa766359fef))
* add void method call mutator ([#64](https://github.com/scolladon/apex-mutation-testing/issues/64)) ([12c3d5b](https://github.com/scolladon/apex-mutation-testing/commit/12c3d5bee0ed17993d1d42335098bf2b8ffb0d2e))
* compute test methods per line ([#55](https://github.com/scolladon/apex-mutation-testing/issues/55)) ([f44f890](https://github.com/scolladon/apex-mutation-testing/commit/f44f89042569e0c18285869faef04d7ed8bd4843))
* return type aware mutators ([#50](https://github.com/scolladon/apex-mutation-testing/issues/50)) ([6657c22](https://github.com/scolladon/apex-mutation-testing/commit/6657c22b76aa7dd8699faaec727650d97bc76ea9))


### Bug Fixes

* add helpful error messages when zero mutations are generated ([#58](https://github.com/scolladon/apex-mutation-testing/issues/58)) ([18110ee](https://github.com/scolladon/apex-mutation-testing/commit/18110ee41475ed30886609028355c63f64d8bb87))
* ci build and dependencies ([#52](https://github.com/scolladon/apex-mutation-testing/issues/52)) ([c0af3dc](https://github.com/scolladon/apex-mutation-testing/commit/c0af3dce3bb981bb5be941e05c15894bae9564e6))
* poll for deployment completion before running tests ([#57](https://github.com/scolladon/apex-mutation-testing/issues/57)) ([8e19996](https://github.com/scolladon/apex-mutation-testing/commit/8e199960c7905d678eea07c53055f3d9cf783d1c))

## [1.1.0](https://github.com/scolladon/apex-mutation-testing/compare/v1.0.0...v1.1.0) (2025-03-02)


### Features

* generate mutation only for covered lines ([#15](https://github.com/scolladon/apex-mutation-testing/issues/15)) ([e726e57](https://github.com/scolladon/apex-mutation-testing/commit/e726e57571d4cd84db82eae6b150a85d77ecb0f0))

## 1.0.0 (2025-02-27)


### Features

* implement first mutant generators ([#6](https://github.com/scolladon/apex-mutation-testing/issues/6)) ([3309f64](https://github.com/scolladon/apex-mutation-testing/commit/3309f6415272975534d194f04e8e7b666335b338))
