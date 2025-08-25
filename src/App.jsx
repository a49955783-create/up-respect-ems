import React, { useEffect, useRef, useState } from 'react'
import { ocrExtract } from './ocr.js'

export default function App(){
  const [recipient, setRecipient] = useState('')
  const [deputy, setDeputy] = useState('')
  const [recipientErr, setRecipientErr] = useState(false)
  const [deputyErr, setDeputyErr] = useState(false)
  const [notes, setNotes] = useState('تحديث')
  const [people, setPeople] = useState([]) // {name, code, status}
  const [imageUrl, setImageUrl] = useState(null)
  const [finalText, setFinalText] = useState('')
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const imgRef = useRef(null)
  const canvasRef = useRef(null)
  const dropRef = useRef(null)

  // theme
  useEffect(()=>{
    const saved = localStorage.getItem('theme') || 'light'
    document.documentElement.classList.toggle('dark', saved==='dark')
  },[])
  function toggleTheme(){
    const isDark = document.documentElement.classList.toggle('dark')
    localStorage.setItem('theme', isDark ? 'dark' : 'light')
  }

  // prepare canvas
  useEffect(()=>{
    if(!imageUrl) return
    const img = imgRef.current
    if(!img) return
    const handle = ()=>{
      const cvs = canvasRef.current
      const ctx = cvs.getContext('2d', { willReadFrequently: true })
      cvs.width = img.naturalWidth
      cvs.height = img.naturalHeight
      ctx.drawImage(img, 0, 0)
    }
    img.addEventListener('load', handle)
    return ()=> img.removeEventListener('load', handle)
  },[imageUrl])

  // paste handler
  useEffect(()=>{
    function onPaste(e){
      const items = e.clipboardData?.items || []
      for(const it of items){
        if(it.type && it.type.startsWith('image/')){
          const file = it.getAsFile()
          const url = URL.createObjectURL(file)
          setImageUrl(url)
          e.preventDefault()
          break
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return ()=> window.removeEventListener('paste', onPaste)
  },[])

  // drag&drop
  useEffect(()=>{
    const el = dropRef.current
    if(!el) return
    function prevent(e){ e.preventDefault(); e.stopPropagation() }
    function drop(e){
      prevent(e)
      const f = e.dataTransfer?.files?.[0]
      if(f){
        const url = URL.createObjectURL(f)
        setImageUrl(url)
      }
    }
    el.addEventListener('dragover', prevent)
    el.addEventListener('dragenter', prevent)
    el.addEventListener('drop', drop)
    return ()=>{
      el.removeEventListener('dragover', prevent)
      el.removeEventListener('dragenter', prevent)
      el.removeEventListener('drop', drop)
    }
  },[])

  function onFile(e){
    const f = e.target.files?.[0]
    if(!f) return
    const url = URL.createObjectURL(f)
    setImageUrl(url)
  }

  // ---- color utils ----
  function hsvFromRgb(r,g,b){
    r/=255; g/=255; b/=255
    const max=Math.max(r,g,b), min=Math.min(r,g,b)
    let h,s,v=max
    const d=max-min
    s = max===0?0:d/max
    if(max===min){ h=0 }
    else{
      switch(max){
        case r: h=(g-b)/d + (g<b?6:0); break
        case g: h=(b-r)/d + 2; break
        case b: h=(r-g)/d + 4; break
      }
      h/=6
    }
    return { h:h*360, s, v }
  }

  function classifyHue(avg){
    if(avg.s < 0.35 || avg.v < 0.3) return 'unknown'
    const h = avg.h
    if(h >= 70 && h <= 170) return 'green'
    if(h >= 260 && h <= 320) return 'purple'
    if(h <= 20 || h >= 340) return 'red'
    return 'unknown'
  }

  function sampleColorNearBBox(b){
    const cvs = canvasRef.current
    if(!cvs) return 'unknown'
    const ctx = cvs.getContext('2d', { willReadFrequently: true })
    const w = cvs.width, h = cvs.height
    const x0 = Math.max(0, Math.floor(b.x0 || b.x))
    const x1 = Math.min(w-1, Math.floor(b.x1 || (b.x + b.w)))
    const y0 = Math.max(0, Math.floor(b.y0 || b.y))
    const y1 = Math.min(h-1, Math.floor(b.y1 || (b.y + b.h)))
    const lineH = Math.max(1, y1-y0)
    const pad = Math.floor(lineH * 0.3)
    const boxW = Math.max(10, Math.floor(lineH * 0.9))
    const midY = Math.floor((y0+y1)/2)

    function avgHSV(sx, sy, ex, ey){
      sx=Math.max(0,sx); sy=Math.max(0,sy); ex=Math.min(w,ex); ey=Math.min(h,ey);
      const width = Math.max(1, ex - sx), height = Math.max(1, ey - sy)
      const data = ctx.getImageData(sx, sy, width, height).data
      let sumH=0,sumS=0,sumV=0,cnt=0
      for(let i=0;i<data.length;i+=4){
        const r=data[i], g=data[i+1], b=data[i+2], a=data[i+3]
        if(a<10) continue
        const hsv = hsvFromRgb(r,g,b)
        if(hsv.s>0.5 && hsv.v>0.35){
          sumH+=hsv.h; sumS+=hsv.s; sumV+=hsv.v; cnt++
        }
      }
      if(cnt===0) return {h:0,s:0,v:0,count:0}
      return {h:sumH/cnt, s:sumS/cnt, v:sumV/cnt, count:cnt}
    }

    // Try right
    let avg = avgHSV(x1 + pad, midY - Math.floor(boxW/2), x1 + pad + boxW, midY + Math.floor(boxW/2))
    let cls = classifyHue(avg)
    if(cls!=='unknown') return cls
    // Try left
    avg = avgHSV(x0 - pad - boxW, midY - Math.floor(boxW/2), x0 - pad, midY + Math.floor(boxW/2))
    cls = classifyHue(avg)
    if(cls!=='unknown') return cls
    // Try inner-right
    avg = avgHSV(x1 - boxW, midY - Math.floor(boxW/2), x1, midY + Math.floor(boxW/2))
    cls = classifyHue(avg)
    return cls
  }

  // Parse text to name/code
  function parseNameCode(text){
    text = text.replace(/[🟢🟣🔴●•■□▪▫◦◉◎○]/g, '').trim()
    // Try: name ... code
    let m = text.match(/^(.+?)\\s+([A-Za-z]{1,4}-?\\d{1,4})$/)
    if(m) return { name: m[1].trim(), code: m[2].trim() }
    // Try: code - name
    m = text.match(/^([A-Za-z]{1,4}-?\\d{1,4})\\s*[-–—]?\\s*(.+)$/)
    if(m) return { name: m[2].trim(), code: m[1].trim() }
    return { name: text, code: '' }
  }

  async function extract(){
    if(!imageUrl){ alert('أضف صورة أولاً (رفع ملف أو لصق بالكيبورد)'); return }
    setBusy(true); setStatusMsg('جاري قراءة النص من الصورة…')
    try{
      const lines = await ocrExtract(imageUrl)
      const arr = []
      for(const line of lines){
        const txt = (line.text || '').trim()
        if(!txt) continue
        if(!/[\\u0600-\\u06FF]/.test(txt)) continue // Arabic presence
        const { name, code } = parseNameCode(txt)
        if(!name) continue
        const bbox = line.bbox || line
        const cls = sampleColorNearBBox(bbox)
        let status = 'field'
        if(cls==='purple') status='busy'
        else if(cls==='red') status='oos'
        else status='field'
        arr.push({ name, code, status })
      }
      // dedupe
      const map = new Map()
      for(const p of arr){
        const key = (p.name+'|'+p.code).trim()
        if(!map.has(key)) map.set(key, p)
      }
      setPeople(Array.from(map.values()))
      setStatusMsg('تم استخراج الأسماء وتحديد الحالات (لن تظهر رموز الألوان في النتيجة النهائية).')
    }catch(e){
      console.error(e)
      alert('حدث خطأ أثناء القراءة. جرّب صورة أوضح أو قصّ الجزء المطلوب.')
      setStatusMsg('')
    }finally{
      setBusy(false)
    }
  }

  function generate(){
    const rEmpty = !recipient.trim()
    const dEmpty = !deputy.trim()
    setRecipientErr(rEmpty)
    setDeputyErr(dEmpty)
    if(rEmpty || dEmpty) return

    const inField = people.filter(p=>p.status!=='oos')
    const oos = people.filter(p=>p.status==='oos')
    const totalField = inField.length + 1 // المستلم يُحتسب ضمن العدد

    const listField = inField.map(p => `${p.name}${p.code? ' ' + p.code : ''}${p.status==='busy' ? ' (مشغول)' : ''}`).join('\\n')
    const listOOS = oos.map(p => `${p.name}${p.code? ' ' + p.code : ''}`).join('\\n')

    const text = `📌 استلام العمليات 📌 

 المستلم : ${recipient}

 النائب : ${deputy}
 
عدد و اسماء الوحدات الاسعافيه في الميدان :{${totalField}}
${listField ? listField+'\\n' : ''}
خارج الخدمه : (${oos.length})
${listOOS ? listOOS+'\\n' : ''}
🎙️ تم استلام العمليات و جاهزون للتعامل مع البلاغات

الملاحظات : ${notes}`
    setFinalText(text)
  }

  async function copyFinal(){
    if(!finalText) return
    try{
      await navigator.clipboard.writeText(finalText)
      alert('تم النسخ ✅')
    }catch{
      alert('تعذّر النسخ تلقائيًا. انسخ يدويًا.')
    }
  }

  return (
    <div className="min-h-screen p-4 md:p-6 bg-gray-100 dark:bg-gray-900">
      <div className="max-w-3xl mx-auto space-y-4">
        
        <div className="card">
          <div className="header-wrap">
            <img src="/logo-right.png" alt="right logo" className="header-logo" />
            <h1 className="title">📌 نموذج تحديث سجل مركز العمليات للصحة</h1>
            <img src="/logo-left.png" alt="left logo" className="header-logo" />
          </div>
          <div className="flex items-center justify-center mt-3">
            <button onClick={toggleTheme} className="btn btn-ghost">الوضع الداكن/الفاتح</button>
          </div>
          <p className="small mt-2 text-center">
            الصق صورة بـ Ctrl+V أو ارفعها — سيتم استخراج الأسماء وتحديد الحالة من لون النقطة.
          </p>
        </div>

        <div className="card space-y-3">
          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label className="label">المستلم</label>
              <input className="input" value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="الاسم + الكود" />
              {recipientErr && <div className="text-red-500 text-xs mt-1">يجب عليك كتابة الاسم مع كود</div>}
            </div>
            <div>
              <label className="label">النائب</label>
              <input className="input" value={deputy} onChange={e=>setDeputy(e.target.value)} placeholder="الاسم + الكود" />
              {deputyErr && <div className="text-red-500 text-xs mt-1">يجب عليك كتابة الاسم مع كود</div>}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            <div>
              <label className="label">📷 ارفع صورة</label>
              <input type="file" accept="image/*" onChange={onFile} className="input" />
            </div>
            <div>
              <label className="label">أو ألصق/اسحب الصورة هنا</label>
              <div ref={dropRef} className="drop">Ctrl+V للصق أو اسحب الصورة وأفلِتها هنا</div>
            </div>
          </div>

          {imageUrl && (
            <div className="mt-2">
              <img ref={imgRef} src={imageUrl} className="max-w-full rounded-xl mx-auto" alt="preview" />
              <canvas ref={canvasRef} style={{display:'none'}} />
              <div className="small mt-1 text-center">تم تحميل الصورة — اضغط «استخراج من الصورة (OCR)» لقراءة الأسماء وتحديد الحالة من اللون.</div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button onClick={extract} disabled={busy} className="btn btn-primary">{busy ? 'جاري الاستخراج…' : 'استخراج من الصورة (OCR)'}</button>
            <button className="btn btn-ghost" onClick={()=>{ setPeople([]); setImageUrl(null); setFinalText(''); setStatusMsg(''); }}>إعادة تعيين</button>
          </div>
          {statusMsg && <div className="small mt-1">{statusMsg}</div>}
        </div>

        {people.length>0 && (
          <div className="card">
            <div className="small mb-2">القائمة المستخرجة (يمكن تعديل الحالة يدويًا):</div>
            <div className="list">
              {people.map((p,idx)=>(
                <div className="item" key={idx}>
                  <input className="input" value={p.name} onChange={e=>{
                    const copy=[...people]; copy[idx].name=e.target.value; setPeople(copy)
                  }} placeholder="الاسم" />
                  <input className="input" style={{maxWidth:160}} value={p.code} placeholder="الكود" onChange={e=>{
                    const copy=[...people]; copy[idx].code=e.target.value; setPeople(copy)
                  }} />
                  <select className="input" style={{maxWidth:180}} value={p.status} onChange={e=>{
                    const copy=[...people]; copy[idx].status=e.target.value; setPeople(copy)
                  }}>
                    <option value="field">في الميدان</option>
                    <option value="busy">مشغول (في الميدان)</option>
                    <option value="oos">خارج الخدمة</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="card space-y-2">
          <div className="flex flex-wrap gap-2">
            <button onClick={generate} className="btn btn-primary">توليد النص النهائي</button>
            <button onClick={copyFinal} className="btn btn-ghost" disabled={!finalText}>نسخ النتيجة</button>
          </div>
          <textarea value={finalText} onChange={e=>setFinalText(e.target.value)} placeholder="ستظهر هنا النتيجة النهائية بنفس النموذج…" />
        </div>
      </div>
    </div>
  )
}
