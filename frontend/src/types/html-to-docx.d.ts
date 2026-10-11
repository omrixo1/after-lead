declare module 'html-to-docx' {
  type HtmlToDocxOptions = {
    title?: string
    font?: string
    fontSize?: number
    table?: { row?: { cantSplit?: boolean } }
  }

  export default function HTMLtoDOCX(
    html: string,
    headerHtml: string | null,
    options?: HtmlToDocxOptions,
  ): Promise<ArrayBuffer>
}
