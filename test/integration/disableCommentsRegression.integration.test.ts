import { findDisabledMutations } from '../../src/service/disabledMutations.js'
import {
  MutantGenerator,
  registeredMutatorNames,
} from '../../src/service/mutantGenerator.js'
import { groupMutationsWithInternals } from '../../src/service/mutationGrouper.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { keyEchoingMessages } from '../utils/testUtil.js'

const DIRECTIVE_FREE_CLASS = `public class Mutation {
    String label = '';

    public static String run(Integer p) {
        if (((0 + 0) & 0) < 0 == false && true) {}
        List<String> l = new List<String>();
        String r = getString();
        Integer x = num(0);
        Mutation m = new Mutation();
        m.chain();
        switch on -++p {
            when 0 { String z = ''; }
            when else { String w = ''; }
        }
        return r;
    }

    public static Integer num(Integer p) {
        return p;
    }

    public static Boolean flag() {
        return true;
    }

    public static Boolean flag2() {
        return false;
    }

    public Mutation chain() {
        return this;
    }

    private static String getString() {
        return 'x';
    }
}`

describe('Mutation generation without directives', () => {
  it('Given the e2e fixture class with no directive, When mutations are generated and grouped, Then the mutation tuples and groups equal the characterization captured before directives existed', async () => {
    // Arrange
    const lineCount = DIRECTIVE_FREE_CLASS.split('\n').length
    const everyLine = new Set(
      Array.from({ length: lineCount }, (_, i) => i + 1)
    )
    const testMethodsPerLine = new Map(
      [...everyLine].map(l => [l, new Set([`MutationTest.m${l % 3}`])])
    )
    const { typeRegistry, tree, tokenStream } =
      await new TypeDiscoverer().analyzeFull(DIRECTIVE_FREE_CLASS)
    const sut = new MutantGenerator(keyEchoingMessages())

    // Act
    const { mutations } = sut.compute(
      DIRECTIVE_FREE_CLASS,
      everyLine,
      typeRegistry,
      undefined,
      [],
      undefined,
      { tree, tokenStream }
    )
    const { groups } = groupMutationsWithInternals(
      mutations,
      testMethodsPerLine
    )

    // Assert
    const tuples = mutations.map(m => [
      m.mutationName,
      m.target.startToken.line,
      m.target.startToken.charPositionInLine,
      m.target.startToken.tokenIndex,
      m.replacement,
    ])
    const grouped = groups.map(g =>
      g.mutations.map(m => mutations.findIndex(candidate => candidate === m))
    )
    expect(tuples).toEqual([
      ['MemberVariableMutator', 2, 11, 10, 'label'],
      ['RemoveConditionalsMutator', 5, 11, 34, '(true)'],
      ['RemoveConditionalsMutator', 5, 11, 34, '(false)'],
      ['LogicalOperatorMutator', 5, 39, 57, '||'],
      ['LogicalOperatorDeletionMutator', 5, 12, 35, 'true'],
      ['EqualityConditionMutator', 5, 30, 53, '!='],
      ['BoundaryConditionMutator', 5, 26, 49, '<='],
      ['BitwiseOperatorMutator', 5, 21, 44, '|'],
      ['ArithmeticOperatorMutator', 5, 16, 39, '-'],
      ['ArithmeticOperatorMutator', 5, 16, 39, '*'],
      ['ArithmeticOperatorMutator', 5, 16, 39, '/'],
      ['InlineConstantMutator', 5, 14, 37, '1'],
      ['InlineConstantMutator', 5, 14, 37, '-1'],
      ['InlineConstantMutator', 5, 18, 41, '1'],
      ['InlineConstantMutator', 5, 18, 41, '-1'],
      ['InlineConstantMutator', 5, 23, 46, '1'],
      ['InlineConstantMutator', 5, 23, 46, '-1'],
      ['InlineConstantMutator', 5, 28, 51, '1'],
      ['InlineConstantMutator', 5, 28, 51, '-1'],
      ['InlineConstantMutator', 5, 33, 55, 'true'],
      ['InlineConstantMutator', 5, 42, 59, 'false'],
      ['ConstructorCallMutator', 6, 25, 74, 'null'],
      ['NonVoidMethodCallMutator', 7, 19, 90, "''"],
      ['NonVoidMethodCallMutator', 8, 20, 101, '0'],
      ['ArgumentPropagationMutator', 8, 20, 101, '0'],
      ['InlineConstantMutator', 8, 24, 103, '1'],
      ['InlineConstantMutator', 8, 24, 103, '-1'],
      ['ConstructorCallMutator', 9, 21, 113, 'null'],
      ['VoidMethodCallMutator', 10, 8, 120, ''],
      ['NakedReceiverMutator', 10, 8, 120, 'm'],
      ['ExperimentalSwitchMutator', 13, 12, 154, ''],
      ['ExperimentalSwitchMutator', 13, 22, 158, "{ String z = ''; }"],
      ['InvertNegativesMutator', 11, 18, 131, '++p'],
      ['IncrementMutator', 11, 19, 132, '--'],
      ['RemoveIncrementsMutator', 11, 19, 132, 'p'],
      ['UnaryOperatorInsertionMutator', 11, 21, 133, 'p++'],
      ['UnaryOperatorInsertionMutator', 11, 21, 133, '++p'],
      ['UnaryOperatorInsertionMutator', 11, 21, 133, 'p--'],
      ['UnaryOperatorInsertionMutator', 11, 21, 133, '--p'],
      ['SwitchMutator', 12, 19, 141, '{}'],
      ['SwitchMutator', 13, 22, 158, '{}'],
      ['EmptyReturnMutator', 15, 15, 175, "''"],
      ['NullReturnMutator', 15, 15, 175, 'null'],
      ['EmptyReturnMutator', 19, 15, 197, '0'],
      ['NegationMutator', 19, 15, 197, '-p'],
      ['NullReturnMutator', 19, 15, 197, 'null'],
      ['UnaryOperatorInsertionMutator', 19, 15, 197, '++p'],
      ['UnaryOperatorInsertionMutator', 19, 15, 197, '--p'],
      ['FalseReturnMutator', 23, 15, 216, 'false'],
      ['NullReturnMutator', 23, 15, 216, 'null'],
      ['InlineConstantMutator', 23, 15, 216, 'false'],
      ['NullReturnMutator', 27, 15, 235, 'null'],
      ['TrueReturnMutator', 27, 15, 235, 'true'],
      ['InlineConstantMutator', 27, 15, 235, 'true'],
      ['EmptyReturnMutator', 35, 15, 271, "''"],
      ['NullReturnMutator', 35, 15, 271, 'null'],
      ['InlineConstantMutator', 35, 15, 271, "''"],
    ])
    expect(grouped).toEqual([
      [0, 21, 22],
      [1, 27, 28],
      [2, 29, 39],
      [3, 30, 41],
      [4, 31, 42],
      [5, 40, 51],
      [6, 43, 52],
      [7, 44, 53],
      [8, 45],
      [9, 46],
      [10, 47],
      [11],
      [12],
      [13],
      [14],
      [15],
      [16],
      [17],
      [18],
      [19],
      [20],
      [23],
      [24],
      [25],
      [26],
      [32],
      [33],
      [34],
      [35],
      [36],
      [37],
      [38],
      [48],
      [49],
      [50],
      [54],
      [55],
      [56],
    ])
  })

  it('Given the same class with no directive, When disabled mutations are searched, Then none is disabled and nothing is reported', async () => {
    // Arrange
    const lineCount = DIRECTIVE_FREE_CLASS.split('\n').length
    const everyLine = new Set(
      Array.from({ length: lineCount }, (_, i) => i + 1)
    )
    const { typeRegistry, tree, tokenStream } =
      await new TypeDiscoverer().analyzeFull(DIRECTIVE_FREE_CLASS)
    const { mutations } = new MutantGenerator(keyEchoingMessages()).compute(
      DIRECTIVE_FREE_CLASS,
      everyLine,
      typeRegistry,
      undefined,
      [],
      undefined,
      { tree, tokenStream }
    )

    // Act
    const result = findDisabledMutations(
      mutations,
      tokenStream,
      registeredMutatorNames()
    )

    // Assert
    expect(result.disabled.size).toBe(0)
    expect(result.problems).toEqual([])
  })
})
