
# 📌 نموذج تحديث سجل مركز العمليات للصحة — React (Vite + Tailwind)

- لصق/رفع صورة (Ctrl+V / Upload / Drag&Drop)
- OCR: يحاول **PaddleOCR** إذا كان متوفر في `window.PaddleOCR`، وإلا يعمل فورًا بـ **Tesseract.js (ara+eng)**.
- تحديد الحالة تلقائيًا من لون النقطة: أخضر=الميدان، بنفسجي=مشغول (يضاف "(مشغول)"), أحمر=خارج الخدمة.
- المستلم يُحتسب ضمن العدد ولا يُعرض ضمن الأسماء.
- النتيجة النهائية **نص فقط** بدون رموز الألوان، كل اسم في سطر مثل: `قصي حمد d1`.
- زر نسخ + وضع داكن/فاتح + شعارين أعلى الصفحة.

## التشغيل محليًا
```bash
npm install
npm run dev
```

## النشر على Vercel
- Import من GitHub
- Framework: **Vite**
- Build Command: `npm run build`
- Output Directory: `dist`
