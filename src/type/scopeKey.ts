import type {
  ConstructorDeclarationContext,
  FormalParametersContext,
  MethodDeclarationContext,
} from 'apex-parser'

// Never a valid Apex identifier, so it cannot collide with a member key.
export const CLASS_SCOPE = '<class>'

const parameterTypes = (params: FormalParametersContext): string =>
  params
    .formalParameterList()
    ?.formalParameter()
    .map(p => p.typeRef().text)
    .join(',') ?? ''

export const methodScopeKey = (ctx: MethodDeclarationContext): string =>
  `${ctx.id().text}(${parameterTypes(ctx.formalParameters())})`.toLowerCase()

export const constructorScopeKey = (
  ctx: ConstructorDeclarationContext
): string =>
  `new ${ctx.qualifiedName().text}(${parameterTypes(ctx.formalParameters())})`.toLowerCase()
