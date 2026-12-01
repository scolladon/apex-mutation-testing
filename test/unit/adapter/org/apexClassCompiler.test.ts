import type { Connection } from '@salesforce/core'
import { ApexClassCompiler } from '../../../../src/adapter/org/apexClassCompiler.js'
import { DeploymentFailedError } from '../../../../src/adapter/org/apexClassRepository.js'

// The shape jsforce hands back for the Apex SOAP answer: one object per
// element, text as strings, a repeated element as an array.
const answer = (result: Record<string, unknown>) => ({
  'soapenv:Envelope': {
    'soapenv:Body': { compileClassesResponse: { result } },
  },
})

const SAVED = answer({
  bodyCrc: '771574018',
  column: '-1',
  id: '01pjV000000EE9ZQAW',
  line: '-1',
  name: 'Mutation',
  success: 'true',
})

const CLASS_API_VERSION = 66
const compilable = (Body: string) => ({
  Body,
  ApiVersion: CLASS_API_VERSION,
})

describe('ApexClassCompiler', () => {
  let requestMock: ReturnType<typeof vi.fn>
  let sut: ApexClassCompiler

  beforeEach(() => {
    requestMock = vi.fn().mockResolvedValue(SAVED)
    sut = new ApexClassCompiler({
      accessToken: '00D!session<token>',
      getApiVersion: () => '68.0',
      request: requestMock,
    } as unknown as Connection)
  })

  describe('Given a class body', () => {
    it.each([
      [66, '66.0'],
      [31, '31.0'],
      [30, '30.0'],
    ])(
      'Given a class saved at %s and a connection at 68.0, When compiling, Then one compileClasses call is posted to the Apex SOAP endpoint of version %s',
      async (version, expected) => {
        // Act
        await sut.compile({
          Body: 'public class Mutation {}',
          ApiVersion: version,
        })

        // Assert
        expect(requestMock).toHaveBeenCalledOnce()
        expect(requestMock.mock.calls[0][0]).toMatchObject({
          method: 'POST',
          url: `/services/Soap/s/${expected}`,
          headers: {
            'content-type': 'text/xml; charset=UTF-8',
            SOAPAction: '""',
          },
        })
      }
    )

    it('When compiling, Then the envelope carries the session and the body as one script', async () => {
      // Act
      await sut.compile(compilable('public class Mutation {}'))

      // Assert
      expect(requestMock.mock.calls[0][0].body).toBe(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:apex="http://soap.sforce.com/2006/08/apex">' +
          '<soapenv:Header><apex:SessionHeader><apex:sessionId>00D!session&lt;token&gt;</apex:sessionId></apex:SessionHeader></soapenv:Header>' +
          '<soapenv:Body><apex:compileClasses><apex:scripts>public class Mutation {}</apex:scripts></apex:compileClasses></soapenv:Body>' +
          '</soapenv:Envelope>'
      )
    })

    it('When the body holds markup characters and carriage returns, Then they are escaped so the org saves it byte for byte', async () => {
      // Arrange — an XML parser turns a raw CRLF into a bare LF; only a
      // character reference carries the carriage return through.
      const body = "if (a < b && c > d) {\r\n  s = '&';\r\n}"

      // Act
      await sut.compile(compilable(body))

      // Assert
      expect(requestMock.mock.calls[0][0].body).toContain(
        "<apex:scripts>if (a &lt; b &amp;&amp; c &gt; d) {&#13;\n  s = '&amp;';&#13;\n}</apex:scripts>"
      )
    })

    it('When the org saves it, Then compile resolves', async () => {
      // Act & Assert
      await expect(
        sut.compile(compilable('public class Mutation {}'))
      ).resolves.toBeUndefined()
    })
  })

  describe('Given a body the org refuses to compile', () => {
    it('When it reports one problem, Then compile rejects with the DeploymentFailedError a container deploy raises for it', async () => {
      // Arrange — a single repeated element arrives as an object, not an array.
      requestMock.mockResolvedValue(
        answer({
          column: '51',
          id: { $: { 'xsi:nil': 'true' } },
          line: '2',
          name: 'Mutation',
          problem: "Unexpected token ';'.",
          problems: {
            column: '51',
            line: '2',
            message: "Unexpected token ';'.",
          },
          success: 'false',
        })
      )

      // Act
      const caught = await sut
        .compile(compilable('public class Mutation { Integer broken = ; }'))
        .catch((error: unknown) => error)

      // Assert
      expect(caught).toBeInstanceOf(DeploymentFailedError)
      expect((caught as Error).message).toBe(
        "Deployment failed:\n[classes/Mutation.cls:2:51] Unexpected token ';'."
      )
    })

    it('When it reports several problems, Then every one is listed, one per line', async () => {
      // Arrange
      requestMock.mockResolvedValue(
        answer({
          name: 'Mutation',
          problems: [
            { column: '51', line: '2', message: "Unexpected token ';'." },
            { column: '2', line: '38', message: 'Invalid type: Strin' },
          ],
          success: 'false',
        })
      )

      // Act & Assert
      await expect(sut.compile(compilable('broken'))).rejects.toThrow(
        "Deployment failed:\n[classes/Mutation.cls:2:51] Unexpected token ';'.\n[classes/Mutation.cls:38:2] Invalid type: Strin"
      )
    })
  })

  describe('Given an answer that is not a compile result', () => {
    it.each([
      ['an empty object', {}],
      [
        'a refusal with no problem listed',
        answer({ name: 'Mutation', success: 'false' }),
      ],
      ['a result with no success flag', answer({ name: 'Mutation' })],
    ])(
      'When the org answers %s, Then compile rejects with an error that is not a compile verdict',
      async (_, response) => {
        // Arrange
        requestMock.mockResolvedValue(response)

        // Act
        const caught = await sut
          .compile(compilable('public class Mutation {}'))
          .catch((error: unknown) => error)

        // Assert
        expect(caught).toBeInstanceOf(Error)
        expect(caught).not.toBeInstanceOf(DeploymentFailedError)
        expect((caught as Error).message).toMatch(
          /^Unexpected answer to compileClasses: /
        )
      }
    )
  })

  describe('Given the call itself fails', () => {
    it('When the failure carries no SOAP fault, Then it propagates untouched', async () => {
      // Arrange
      const failure = new Error('socket hang up')
      requestMock.mockRejectedValue(failure)

      // Act & Assert
      await expect(
        sut.compile(compilable('public class Mutation {}'))
      ).rejects.toBe(failure)
    })

    it('When the endpoint answers with a SOAP fault, Then compile rejects with the sentence of the fault and keeps the raw failure as its cause', async () => {
      // Arrange — the envelope a backend without the operation answers
      // with, handed over raw as the message of the rejection
      const failure = new Error(
        '<?xml version="1.0" encoding="UTF-8"?>\n<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">\n  <soapenv:Body>\n    <soapenv:Fault>\n      <faultcode>soapenv:Client</faultcode>\n      <faultstring>Operation not implemented</faultstring>\n    </soapenv:Fault>\n  </soapenv:Body>\n</soapenv:Envelope>'
      )
      requestMock.mockRejectedValue(failure)

      // Act
      const caught = await sut
        .compile(compilable('public class Mutation {}'))
        .catch((error: unknown) => error)

      // Assert
      expect(caught).toBeInstanceOf(Error)
      expect(caught).not.toBeInstanceOf(DeploymentFailedError)
      expect((caught as Error).message).toBe('Operation not implemented')
      expect((caught as Error).cause).toBe(failure)
    })

    it('When the rejection is not an Error, Then it propagates untouched, whatever it carries', async () => {
      // Arrange — only an Error has a message this adapter is entitled to
      // read; a look-alike is somebody else's value
      const lookAlike = {
        message: '<faultstring>not an Error</faultstring>',
      }
      requestMock.mockRejectedValue(lookAlike)

      // Act & Assert
      await expect(
        sut.compile(compilable('public class Mutation {}'))
      ).rejects.toBe(lookAlike)
    })
  })
})
