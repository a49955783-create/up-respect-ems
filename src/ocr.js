// OCR wrapper: if PaddleOCR browser build is present in window, use it; else use Tesseract.js
export async function ocrExtract(imageUrl){
  if (window.PaddleOCR && typeof window.PaddleOCR.recognize === 'function') {
    try {
      const res = await window.PaddleOCR.recognize(imageUrl, { lang: 'arabic' })
      if (res && Array.isArray(res.lines)) {
        return res.lines.map(l => ({ text: (l.text || '').trim(), bbox: l.bbox || null }))
      }
    } catch (e) {
      console.warn('PaddleOCR failed, fallback to Tesseract', e)
    }
  }
  const { data } = await window.Tesseract.recognize(imageUrl, 'ara+eng', {
    tessedit_char_blacklist: '•●◦▪■□',
  })
  const lines = (data?.lines || []).map(l => ({ text: (l.text||'').trim(), bbox: l.bbox }))
  return lines
}
