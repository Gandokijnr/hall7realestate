import { PDFDocument, StandardFonts, rgb, type PDFImage } from 'pdf-lib'

type Field = readonly [label: string, value: unknown]
export type LetterSection = { title: string; fields: Field[] }
type ApplicationLetter = {
  company: string; project: string; reference: string; status: string
  columns: [LetterSection[], LetterSection[]]
  logo?: Uint8Array | null; showHeaderLogo?: boolean; photo?: { bytes: Uint8Array; format: 'jpg' | 'png' | 'webp' }
  documentTitle?: string; opening?: string[]; closing?: string[]; footer?: string; showWatermark?: boolean
}

export async function renderApplicationLetter(letter: ApplicationLetter) {
  const pdf = await PDFDocument.create()
  pdf.setAuthor(letter.company)
  const title = letter.documentTitle ?? 'APPLICATION FORM'
  pdf.setTitle(letter.project + ' - ' + title + ' - ' + letter.reference)
  const [regular,bold] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica), pdf.embedFont(StandardFonts.HelveticaBold),
  ])
  const logo = letter.logo ? await pdf.embedPng(letter.logo) : undefined
  let photo: PDFImage | undefined
  if (letter.photo) {
    try {
      const { bytes, format } = letter.photo
      const png = format === 'webp' ? await (await import('sharp')).default(bytes,{ limitInputPixels:40_000_000 }).png().toBuffer() : bytes
      photo = await (format === 'jpg' ? pdf.embedJpg(bytes) : pdf.embedPng(png))
    } catch { /* Older or unreadable uploads leave the photograph space available. */ }
  }
  const paper: [number,number] = [595,842]
  const margin = 40
  const columnWidth = 247
  const ink = rgb(.13,.13,.13)
  const muted = rgb(.35,.35,.35)
  const rule = rgb(.8,.8,.8)
  const clean = (value: unknown) => String(value ?? '').normalize('NFKD').replace(/\p{M}/gu,'')
    .replace(/₦/g,'NGN ').replace(/[^\x20-\x7e\n]/g,'?').trim()

  function wrap(value: unknown, max: number, size: number, font = regular) {
    const lines: string[] = []
    for (const paragraph of clean(value).split('\n')) {
      let line = ''
      for (const word of paragraph.split(/\s+/)) {
        const joined = line ? line + ' ' + word : word
        if (font.widthOfTextAtSize(joined,size) <= max) { line = joined; continue }
        if (line) lines.push(line)
        line = ''
        for (const char of word) {
          if (font.widthOfTextAtSize(line + char,size) > max) { lines.push(line); line = '' }
          line += char
        }
      }
      lines.push(line)
    }
    return lines
  }

  const original = ['submitted','resubmitted','reviewed'].includes(letter.status)
  function addPage() {
    const page = pdf.addPage(paper)
    if ((letter.showWatermark ?? original) && logo) {
      const size = logo.scaleToFit(460,220)
      page.drawImage(logo,{ ...size,x:(paper[0]-size.width)/2,y:(paper[1]-size.height)/2,opacity:.10 })
    }
    return page
  }
  const pages = [addPage()]
  const front = pages[0]!
  const photoBox = { x:margin,y:701,width:75,height:92 }
  const headerX = letter.documentTitle ? margin : 130
  if (!letter.documentTitle) front.drawRectangle({ ...photoBox,borderWidth:.7,borderColor:rule })
  if (photo) {
    const size = photo.scaleToFit(67,75)
    front.drawImage(photo,{ ...size,x:photoBox.x+(75-size.width)/2,y:photoBox.y+13+(75-size.height)/2 })
  }
  if (!letter.documentTitle) front.drawText('Passport photo',{ x:photoBox.x+8,y:photoBox.y+4,size:8,font:regular,color:muted })
  if (logo && letter.showHeaderLogo !== false) {
    const size = logo.scaleToFit(100,45)
    front.drawImage(logo,{ ...size,x:paper[0]-margin-size.width,y:795-size.height })
  }
  let headerY = 786
  for (const line of wrap(letter.project,310,17,bold)) {
    front.drawText(line,{ x:headerX,y:headerY,size:17,font:bold,color:ink })
    headerY -= 20
  }
  for (const line of wrap(letter.company,310,9)) {
    front.drawText(line,{ x:headerX,y:headerY,size:9,font:regular,color:muted })
    headerY -= 13
  }
  front.drawText(title,{ x:headerX,y:headerY-5,size:12,font:bold,color:ink })
  front.drawText(clean(letter.reference) + '  |  ' + (original ? 'ORIGINAL' : clean(letter.status).replaceAll('_',' ')),
    { x:headerX,y:headerY-22,size:9,font:regular,color:muted })
  let contentTop = letter.documentTitle ? headerY-45 : Math.min(686,headerY-37)
  for (const paragraph of letter.opening ?? []) {
    for (const line of wrap(paragraph,paper[0]-margin*2,10)) {
      front.drawText(line,{ x:margin,y:contentTop,size:10,font:regular,color:ink })
      contentTop -= 14
    }
    contentTop -= 8
  }

  let lastColumnPage = 0
  let bottomOfColumns = contentTop
  function continuation() {
    const page = addPage()
    page.drawText(title + '  |  ' + clean(letter.reference),{ x:margin,y:790,size:11,font:bold,color:ink })
    pages.push(page)
  }
  for (const [index,sections] of letter.columns.entries()) {
    let pageIndex = 0
    let y = contentTop
    const x = margin + index * (columnWidth + 21)
    function ensure(height: number) {
      if (y - height >= 63) return
      pageIndex += 1
      if (!pages[pageIndex]) continuation()
      y = 766
    }
    for (const section of sections) {
      ensure(55)
      let page = pages[pageIndex]!
      page.drawRectangle({ x,y:y-19,width:columnWidth,height:19,color:rgb(.94,.94,.94) })
      page.drawText(section.title,{ x:x+6,y:y-13,size:10,font:bold,color:ink })
      y -= 23
      for (const [label,value] of section.fields) {
        const rows = wrap(value,columnWidth-12,9)
        const height = 18 + 11*rows.length
        ensure(height)
        page = pages[pageIndex]!
        page.drawText(label,{ x:x+6,y:y-9,size:8,font:bold,color:muted })
        rows.forEach((row,i) => {
          if (row) page.drawText(row,{ x:x+6,y:y-22-i*11,size:9,font:regular,color:ink })
        })
        y -= height
        page.drawLine({ start:{ x,y },end:{ x:x+columnWidth,y },thickness:.45,color:rule })
      }
      y -= 10
    }
    if (pageIndex > lastColumnPage) {
      lastColumnPage = pageIndex
      bottomOfColumns = y
    } else if (pageIndex === lastColumnPage) {
      bottomOfColumns = Math.min(bottomOfColumns,y)
    }
  }
  let closingY = bottomOfColumns - 10
  for (const paragraph of letter.closing ?? []) {
    for (const line of wrap(paragraph,paper[0]-margin*2,10)) {
      if (closingY < 68) { continuation(); closingY = 766 }
      pages[pages.length-1]!.drawText(line,{ x:margin,y:closingY,size:10,font:regular,color:ink })
      closingY -= 14
    }
    closingY -= 7
  }
  for (const [index,page] of pages.entries()) {
    page.drawText(letter.footer ?? 'This application is subject to the terms of the sales agreement.',
      { x:margin,y:39,size:8,font:regular,color:muted })
    page.drawText(String(index+1) + ' / ' + pages.length,{ x:510,y:39,size:8,font:regular,color:muted })
  }
  return pdf.save()
}
