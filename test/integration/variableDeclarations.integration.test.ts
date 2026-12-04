import { ParseTreeWalker } from 'apex-parser'
import { MutationListener } from '../../src/mutator/mutationListener.js'
import { UnaryOperatorInsertionMutator } from '../../src/mutator/unaryOperatorInsertionMutator.js'
import { TypeDiscoverer } from '../../src/service/typeDiscoverer.js'
import { AliasTypeMatcher } from '../../src/service/typeMatcher.js'
import { CLASS_SCOPE } from '../../src/type/scopeKey.js'

describe('Variable declarations', () => {
  const sut = async (code: string, coveredLine: number) => {
    const { typeRegistry, tree } = await new TypeDiscoverer()
      .withMatcher(new AliasTypeMatcher([]))
      .analyzeFull(code)
    const listener = new MutationListener(
      [new UnaryOperatorInsertionMutator(typeRegistry)],
      new Set([coveredLine])
    )
    ParseTreeWalker.DEFAULT.walk(listener, tree)
    return listener
      .getMutations()
      .filter(m => m.mutationName === 'UnaryOperatorInsertionMutator')
  }

  describe('Given an operand a unary operator cannot write', () => {
    it.each([
      {
        title: 'a final method parameter',
        code: `public class C {
  public void m(final Integer n) {
    Integer y = n;
  }
}`,
        line: 3,
      },
      {
        title: 'a final instance field',
        code: `public class C {
  private final Integer n = 1;
  public void m() {
    Integer y = n;
  }
}`,
        line: 4,
      },
      {
        title: 'a static final field',
        code: `public class C {
  private static final Integer N = 1;
  public void m() {
    Integer y = N;
  }
}`,
        line: 4,
      },
      {
        title: 'a final field assigned in a constructor',
        code: `public class C {
  private final Integer n;
  static void debug(Object o) {}
  C() {
    n = 1;
    debug(n);
  }
}`,
        line: 6,
      },
      {
        title: 'a final constructor parameter',
        code: `public class C {
  static void debug(Object o) {}
  C(final Integer p) {
    debug(p);
  }
}`,
        line: 4,
      },
      {
        title: 'the second declarator of a final field',
        code: `public class C {
  private final Integer A = 1, B = 2;
  public void m() {
    Integer y = B;
  }
}`,
        line: 4,
      },
      {
        title: 'a final field sharing its name with a final inner-class field',
        code: `public class C {
  private final Integer n = 1;
  public void m() {
    Integer y = n;
  }
  public class I { private final Integer n = 2; }
}`,
        line: 4,
      },
      {
        title: 'a final parameter read in another case',
        code: `public class C {
  public void m(final Integer n) {
    Integer y = N;
  }
}`,
        line: 3,
      },
      {
        title: 'a final field read in another case',
        code: `public class C {
  private final Integer n = 1;
  public void m() {
    Integer y = N;
  }
}`,
        line: 4,
      },
      {
        title: 'a non-numeric local read in another case',
        code: `public class C {
  static void debug(Object o) {}
  public void m() {
    String s = 'a';
    debug(S);
  }
}`,
        line: 5,
      },
    ])(
      'When mutating $title, Then no unary operator is inserted',
      async ({ code, line }) => {
        // Act
        const result = await sut(code, line)

        // Assert
        expect(result).toHaveLength(0)
      }
    )
  })

  describe('Given a non-final declaration read on a covered line', () => {
    it.each([
      {
        title: 'a non-final local shadowing a final field',
        code: `public class C {
  private final Integer n = 1;
  public void m() {
    Integer n = 2;
    Integer y = n;
  }
}`,
        line: 5,
      },
      {
        title: 'an outer field sharing its name with a final inner-class field',
        code: `public class C {
  private Integer n = 1;
  public void m() {
    Integer y = n;
  }
  public class I { private final Integer N = 2; }
}`,
        line: 4,
      },
      {
        title: 'a non-final constructor parameter',
        code: `public class C {
  static void debug(Object o) {}
  C(Integer p) {
    debug(p);
  }
}`,
        line: 4,
      },
    ])(
      'When mutating $title, Then the four unary operators are inserted',
      async ({ code, line }) => {
        // Act
        const result = await sut(code, line)

        // Assert
        expect(result).toHaveLength(4)
      }
    )
  })

  describe('Given a multi-declarator or typed local declaration', () => {
    it.each([
      {
        title: 'the second declarator of a final local',
        code: `public class C {
  public void m() {
    final Integer a = 1, b = 2;
    Integer c = a + b;
  }
}`,
        line: 4,
        expected: 0,
      },
      {
        title: 'the second declarator of a String local',
        code: `public class C {
  static void debug(Object o) {}
  public void m() {
    String a = 'x', b = 'y';
    debug(b);
  }
}`,
        line: 5,
        expected: 0,
      },
      {
        title: 'a final Integer local',
        code: `public class C {
  public void m() {
    final Integer n = 1;
    Integer y = n;
  }
}`,
        line: 4,
        expected: 0,
      },
      {
        title: 'a non-final field shadowed by a final local',
        code: `public class C {
  private Integer n = 1;
  public void m() {
    final Integer n = 2;
    Integer y = n;
  }
}`,
        line: 5,
        expected: 0,
      },
      {
        title: 'two non-final Integer declarators',
        code: `public class C {
  public void m() {
    Integer a = 1, b = 2;
    Integer c = a + b;
  }
}`,
        line: 4,
        expected: 8,
      },
    ])(
      'Given $title read on a covered line, When mutating, Then $expected unary mutations are created',
      async ({ code, line, expected }) => {
        // Act
        const result = await sut(code, line)

        // Assert
        expect(result).toHaveLength(expected)
      }
    )
  })

  describe('Given a field declaration', () => {
    it('When discovered, Then the statement terminator is not recorded as a field', async () => {
      // Arrange
      const code = `public class C {
  private Integer n = 1;
}`
      const sut = await new TypeDiscoverer().analyze(code)

      // Act
      const result = sut.resolveType(CLASS_SCOPE, ';')

      // Assert
      expect(result).toBeNull()
    })
  })
})
