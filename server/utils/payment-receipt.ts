import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

type PaymentReceipt = {
  reference: string; number: string; date: string; company: string; logo?: Uint8Array | null
  customer: string; address: string | null; amount: number; outstanding: number
  property: string; bank?: string; officer?: string
}

const small = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen']
const tens = ['', '', 'twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety']
const scales = ['', 'thousand', 'million', 'billion', 'trillion']

function numberWords(value: number): string {
  if (value < 20) return small[value]!
  if (value < 100) return tens[Math.floor(value / 10)]! + (value % 10 ? '-' + small[value % 10] : '')
  if (value < 1000) return small[Math.floor(value / 100)] + ' hundred' + (value % 100 ? ' and ' + numberWords(value % 100) : '')
  const scale = Math.floor((String(value).length - 1) / 3)
  const divisor = 1000 ** scale
  return numberWords(Math.floor(value / divisor)) + ' ' + scales[scale]
    + (value % divisor ? (value % divisor < 100 ? ' and ' : ' ') + numberWords(value % divisor) : '')
}

export async function renderPaymentReceipt(receipt: PaymentReceipt) {
  const pdf = await PDFDocument.create()
  pdf.setTitle('Payment receipt ' + receipt.number)
  pdf.setAuthor(receipt.company)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const logo = receipt.logo ? await pdf.embedPng(receipt.logo) : undefined
  const width = 595
  const page = pdf.addPage([width,842])
  const margin = 36
  const wine = rgb(0.36,0.12,0.29)
  const ink = rgb(0.12,0.12,0.14)
  const white = rgb(1,1,1)
  const clean = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\x20-\x7e\n]/g,' ')
  const draw = (value: string, y: number, size: number, options: { center?: boolean; strong?: boolean; light?: boolean } = {}) => {
    const typeface = options.strong ? bold : font
    const text = clean(value)
    const x = options.center ? (width - typeface.widthOfTextAtSize(text,size))/2 : margin
    page.drawText(text,{ x,y,size,font:typeface,color:options.light ? white : ink })
  }
  const money = (amount: number) => 'NGN ' + amount.toLocaleString('en-NG',{ minimumFractionDigits:2,maximumFractionDigits:2 })
  const [whole, fraction] = receipt.amount.toFixed(2).split('.')
  const words = numberWords(Number(whole)) + ' naira' + (Number(fraction) ? ' and ' + numberWords(Number(fraction)) + ' kobo' : '') + ' only'
  draw(receipt.reference,784,12,{ strong:true })
  if (logo) {
    const size = logo.scaleToFit(150,66)
    page.drawImage(logo,{ ...size,x:width-margin-size.width,y:806-size.height })
  }
  draw(receipt.date,695,11,{ strong:true })
  draw(receipt.customer,658,12,{ strong:true })
  if (receipt.address) {
    page.drawText(clean(receipt.address).replace(/\s+/g,' ').trim(),{ x:margin,y:640,maxWidth:width-2*margin,lineHeight:14,size:11,font,color:ink })
  }
  page.drawRectangle({ x:0,y:513,width,height:55,color:wine })
  draw('PAYMENT RECEIPT',533,24,{ center:true,light:true })

  const sections = [
    `${money(receipt.amount)} (${words[0]!.toUpperCase() + words.slice(1)})`,
    receipt.bank ? `Bank transfer: ${receipt.bank}` : 'Bank transfer',
    `Payment for ${receipt.property}.`,
    `Outstanding amount: ${receipt.outstanding > 0 ? money(receipt.outstanding) : 'NIL'}`,
    `Company receipt no. ${receipt.number}`,
  ]
  const textWidth = width - 2 * margin - 32
  const lines = sections.map(section => clean(section).split(/\s+/).reduce<string[]>((rows, word) => {
    const row = rows.at(-1) ?? ''
    const next = row ? row + ' ' + word : word
    if (!rows.length || font.widthOfTextAtSize(next,11) > textWidth) rows.push(word)
    else rows[rows.length - 1] = next
    return rows
  }, []))
  const top = 485
  const blockHeight = 32 + lines.reduce((height, rows) => height + rows.length * 15 + 8,0)
  page.drawRectangle({ x:margin,y:top-blockHeight,width:width-2*margin,height:blockHeight,borderColor:wine,borderWidth:0.8 })
  let y = top - 22
  for (const rows of lines) {
    for (const row of rows) {
      draw(row,y,11,{ center:true })
      y -= 15
    }
    y -= 8
  }
  if (receipt.officer) draw(receipt.officer,top-blockHeight-47,11)
  draw('Authorised signatory',top-blockHeight-65,11,{ strong:true })
  draw(receipt.company,59,11,{ strong:true,center:true })
  page.drawLine({ start:{ x:margin,y:44 },end:{ x:width-margin,y:44 },color:wine,thickness:0.8 })
  return pdf.save()
}
