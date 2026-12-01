import type { Connection } from '@salesforce/core'
import { z } from 'zod'
import { escapeXmlText } from '../../flow/xml/FlowXmlDom.js'
import type { ApexClass } from '../../type/ApexClass.js'
import { DeploymentFailedError } from './apexClassRepository.js'

// The Apex SOAP API's compileClasses compiles and saves a class in the one
// call that carries it: no container, no deploy request, nothing to poll.
// Measured against the container cycle on a Developer Edition org, a deploy
// went from 2.5 s (nine calls) to 0.8 s (one).
const SOAP_ENVELOPE_NAMESPACE = 'http://schemas.xmlsoap.org/soap/envelope/'
const APEX_NAMESPACE = 'http://soap.sforce.com/2006/08/apex'

const problemSchema = z.object({
  line: z.string(),
  column: z.string(),
  message: z.string(),
})

// jsforce parses the XML answer into one object per element: text comes back
// as strings, and a repeated element as an array only when it repeats.
const resultSchema = z.discriminatedUnion('success', [
  z.object({ success: z.literal('true') }),
  z.object({
    success: z.literal('false'),
    name: z.string(),
    problems: z.union([problemSchema, z.array(problemSchema)]),
  }),
])

const answerSchema = z.object({
  'soapenv:Envelope': z.object({
    'soapenv:Body': z.object({
      compileClassesResponse: z.object({ result: resultSchema }),
    }),
  }),
})

type CompileResult = z.infer<typeof resultSchema>

type CompilableClass = Pick<ApexClass, 'Body' | 'ApiVersion'>

// compileClasses saves the class at the version of the URL it is posted to,
// so the URL carries the class's own version, never the connection's.
const soapPath = (apiVersion: number): string =>
  `/services/Soap/s/${apiVersion.toFixed(1)}`

// An XML parser reads a raw CRLF as a bare LF, which would save the class
// with other line endings than the ones it was given; a character reference
// carries the carriage return through.
const escapeScript = (body: string): string =>
  escapeXmlText(body).replace(/\r/g, '&#13;')

// A SOAP endpoint refuses with a fault envelope, which jsforce hands over raw
// as the message of its rejection. That message is what the fallback notice
// shows, cut at a display bound the envelope's own header would fill, so the
// fault's sentence is lifted out of it; the raw failure stays as the cause.
const FAULT_SENTENCE = /<faultstring>([^<]*)<\/faultstring>/

const readableFailure = (failure: unknown): unknown => {
  if (!(failure instanceof Error)) {
    return failure
  }
  const sentence = FAULT_SENTENCE.exec(failure.message)?.[1]
  return sentence === undefined
    ? failure
    : new Error(sentence, { cause: failure })
}

export class ApexClassCompiler {
  constructor(private readonly connection: Connection) {}

  // Resolves once the org compiled and saved `Body` at `ApiVersion`. Rejects with a
  // DeploymentFailedError when the org refuses the source — worded exactly
  // as a container deploy words it, and nothing is saved — and with any
  // other error when the call did not produce a compile result at all.
  public async compile({ Body, ApiVersion }: CompilableClass): Promise<void> {
    const result = this.resultOf(await this.post(Body, ApiVersion))
    if (result.success === 'false') {
      const problems = [result.problems].flat()
      throw new DeploymentFailedError(
        `Deployment failed:\n${problems
          .map(
            problem =>
              `[classes/${result.name}.cls:${problem.line}:${problem.column}] ${problem.message}`
          )
          .join('\n')}`
      )
    }
  }

  private async post(body: string, apiVersion: number): Promise<unknown> {
    try {
      return await this.connection.request({
        method: 'POST',
        url: soapPath(apiVersion),
        headers: {
          'content-type': 'text/xml; charset=UTF-8',
          SOAPAction: '""',
        },
        body: this.envelope(body),
      })
    } catch (failure: unknown) {
      throw readableFailure(failure)
    }
  }

  private envelope(body: string): string {
    const session = escapeXmlText(String(this.connection.accessToken))
    return (
      '<?xml version="1.0" encoding="UTF-8"?>' +
      `<soapenv:Envelope xmlns:soapenv="${SOAP_ENVELOPE_NAMESPACE}" xmlns:apex="${APEX_NAMESPACE}">` +
      `<soapenv:Header><apex:SessionHeader><apex:sessionId>${session}</apex:sessionId></apex:SessionHeader></soapenv:Header>` +
      `<soapenv:Body><apex:compileClasses><apex:scripts>${escapeScript(body)}</apex:scripts></apex:compileClasses></soapenv:Body>` +
      '</soapenv:Envelope>'
    )
  }

  private resultOf(answer: unknown): CompileResult {
    const parsed = answerSchema.safeParse(answer)
    if (!parsed.success) {
      throw new Error(
        `Unexpected answer to compileClasses: ${parsed.error.message}`
      )
    }
    return parsed.data['soapenv:Envelope']['soapenv:Body']
      .compileClassesResponse.result
  }
}
