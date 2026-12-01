import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { useEdu } from '../context/EduContext';
import { GRADES_DATA } from '../data/initialData';
import { GradeId, Question, QuizAttempt } from '../types';
import { FileJson, Upload, Trash2, ClipboardList, BarChart3, ShieldCheck, CheckCircle2, AlertTriangle, Crown, Eye, EyeOff } from 'lucide-react';

type ManagedExam = {
  id: string; title: string; description?: string; gradeId: GradeId; subjectId: string;
  chapterIds?: string[]; questionIds: string[]; questionCount: number; durationMinutes: number;
  passPercentage: number; isPublished: boolean; isVipOnly: boolean; createdAt: string;
};

const SUBJECTS: Record<GradeId, { id: string; name: string }[]> = {
  'grade-1': [{id:'ar-1',name:'قراءتي'},{id:'math-1',name:'الرياضيات'},{id:'sci-1',name:'العلوم'},{id:'isl-1',name:'التربية الإسلامية'},{id:'eng-1',name:'اللغة الإنجليزية'}],
  'grade-2': [{id:'ar-2',name:'اللغة العربية'},{id:'math-2',name:'الرياضيات'},{id:'sci-2',name:'العلوم'},{id:'isl-2',name:'التربية الإسلامية'},{id:'eng-2',name:'اللغة الإنجليزية'}],
  'grade-3': [{id:'ar-3',name:'اللغة العربية'},{id:'math-3',name:'الرياضيات'},{id:'sci-3',name:'العلوم'},{id:'isl-3',name:'التربية الإسلامية'},{id:'eng-3',name:'اللغة الإنجليزية'}],
  'grade-4': [{id:'ar-4',name:'اللغة العربية'},{id:'math-4',name:'الرياضيات'},{id:'sci-4',name:'العلوم'},{id:'soc-4',name:'الاجتماعيات'},{id:'isl-4',name:'التربية الإسلامية'},{id:'eng-4',name:'اللغة الإنجليزية'}],
  'grade-5': [{id:'ar-5',name:'اللغة العربية'},{id:'math-5',name:'الرياضيات'},{id:'sci-5',name:'العلوم'},{id:'soc-5',name:'الاجتماعيات'},{id:'isl-5',name:'التربية الإسلامية'},{id:'eng-5',name:'اللغة الإنجليزية'}],
  'grade-6': [{id:'ar-6',name:'اللغة العربية'},{id:'math-6',name:'الرياضيات'},{id:'sci-6',name:'العلوم'},{id:'soc-6',name:'الاجتماعيات'},{id:'isl-6',name:'التربية الإسلامية'},{id:'eng-6',name:'اللغة الإنجليزية'}],
};

function mapQuestion(raw: any, gradeId: GradeId, subjectId: string, chapterTitle: string, lessonTitle: string): Question {
  const type = String(raw.type || 'multiple_choice');
  const options = Array.isArray(raw.options) ? raw.options.map(String) : (type === 'true_false' ? ['صح','خطأ'] : []);
  const correct = raw.correctAnswer ?? raw.answerText ?? '';
  let correctAnswerIndex = typeof correct === 'number' ? correct : options.findIndex((o: string) => o.trim() === String(correct).trim());
  if (type === 'true_false' && correctAnswerIndex < 0) correctAnswerIndex = /^(true|صح|yes|1)$/i.test(String(correct)) ? 0 : 1;
  return {
    id: `${gradeId}_${subjectId}_${String(raw.id || `q-${Date.now()}-${Math.random().toString(36).slice(2,8)}`)}`.replace(/[^a-zA-Z0-9_-]/g,'_'),
    gradeId, subjectId, chapter: chapterTitle, lessonName: lessonTitle,
    questionText: String(raw.question || raw.questionText || ''),
    answerText: String(raw.answerText || (typeof correct === 'string' ? correct : options[correctAnswerIndex] || '')),
    options, correctAnswerIndex,
    explanation: String(raw.explanation || ''), isVipOnly: Boolean(raw.isVipOnly),
    difficulty: ['easy','medium','hard'].includes(raw.difficulty) ? raw.difficulty : 'medium',
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    questionType: (['multiple_choice','true_false','fill_blank','definition','reasoning','short_answer'].includes(type) ? type : 'multiple_choice') as Question['questionType'],
    correctAnswerValue: typeof correct === 'string' ? correct : (options[correctAnswerIndex] || ''),
    chapterId: String(raw.chapterId || ''), lessonId: String(raw.lessonId || ''),
  } as Question;
}

export const AdminLearningManager: React.FC = () => {
  const { questions, quizAttempts } = useEdu();
  const [tab, setTab] = useState<'import'|'exams'|'reports'|'cleanup'>('import');
  const [parsed, setParsed] = useState<any | null>(null);
  const [fileName, setFileName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [exams, setExams] = useState<ManagedExam[]>([]);
  const [examGrade, setExamGrade] = useState<GradeId>('grade-1');
  const [examSubject, setExamSubject] = useState('ar-1');
  const [examTitle, setExamTitle] = useState('');
  const [examDuration, setExamDuration] = useState(30);
  const [examVip, setExamVip] = useState(false);
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [reportAttempt, setReportAttempt] = useState<QuizAttempt | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => onSnapshot(collection(db, 'managed_exams'), snap => {
    setExams(snap.docs.map(d => ({ id:d.id, ...d.data() } as ManagedExam)));
  }), []);

  const parsedCounts = useMemo(() => {
    const chapters = parsed?.chapters || [];
    const lessons = chapters.flatMap((c:any) => c.lessons || []);
    return { chapters: chapters.length, lessons: lessons.length, questions: lessons.reduce((n:number,l:any)=>n+(l.questions?.length||0),0), exams: parsed?.exams?.length || 0 };
  }, [parsed]);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setMessage(''); setParsed(null); setFileName(file.name);
    try {
      const json = JSON.parse(await file.text());
      if (!json.grade?.id || !json.subject?.id || !Array.isArray(json.chapters)) throw new Error('الملف لا يحتوي grade و subject و chapters بالشكل المطلوب.');
      if (!GRADES_DATA.some(g => g.id === json.grade.id)) throw new Error('الصف غير معروف. استخدم grade-1 إلى grade-6.');
      setParsed(json);
      setMessage('تم فحص الملف بنجاح. راجع الأعداد ثم اضغط استيراد.');
    } catch (e:any) { setMessage(`تعذر قراءة الملف: ${e.message || 'تأكد من صحة JSON'}`); }
  };

  const importContent = async () => {
    if (!parsed) return;
    setBusy(true); setMessage('جارٍ استيراد المحتوى...');
    try {
      const batch = writeBatch(db);
      let writes = 0;
      for (const chapter of parsed.chapters || []) {
        for (const lesson of chapter.lessons || []) {
          const lessonId = `${parsed.grade.id}_${parsed.subject.id}_${lesson.id || Date.now()}`.replace(/[^a-zA-Z0-9_-]/g,'_');
          batch.set(doc(db,'curriculum_lessons',lessonId), {
            id: lessonId, gradeId: parsed.grade.id, gradeName: parsed.grade.name,
            subjectId: parsed.subject.id, subjectName: parsed.subject.name,
            chapterId: chapter.id || '', chapterTitle: chapter.title || 'فصل',
            title: lesson.title || 'درس جديد', order: lesson.order || 0,
            explanation: lesson.explanation || {}, importedAt: new Date().toISOString(),
          }); writes++;
          for (const raw of lesson.questions || []) {
            const q = mapQuestion(raw, parsed.grade.id, parsed.subject.id, chapter.title || 'فصل', lesson.title || 'درس');
            batch.set(doc(db,'questions',q.id), q); writes++;
          }
        }
      }
      for (const rawExam of parsed.exams || []) {
        const examId = String(rawExam.id || `exam-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g,'_');
        batch.set(doc(db,'managed_exams',examId), {
          ...rawExam, id: examId, gradeId: parsed.grade.id, subjectId: parsed.subject.id,
          questionIds: (rawExam.questionIds || []).map((qid: string) => `${parsed.grade.id}_${parsed.subject.id}_${qid}`.replace(/[^a-zA-Z0-9_-]/g,'_')),
          createdAt: new Date().toISOString(), isPublished: Boolean(rawExam.isPublished),
          isVipOnly: Boolean(rawExam.isVipOnly),
        }); writes++;
      }
      if (writes > 450) throw new Error('الملف كبير جداً لدفعة واحدة. قسّمه إلى ملفات أصغر حسب الفصل.');
      await batch.commit();
      setMessage(`نجح الاستيراد: ${parsedCounts.chapters} فصل، ${parsedCounts.lessons} درس، ${parsedCounts.questions} سؤال، ${parsedCounts.exams} امتحان.`);
      setParsed(null); setFileName(''); if (fileRef.current) fileRef.current.value = '';
    } catch (e:any) { setMessage(`فشل الاستيراد: ${e.message || 'خطأ غير معروف'}`); }
    finally { setBusy(false); }
  };

  const createExam = async () => {
    if (!examTitle.trim() || selectedQuestions.length === 0) { setMessage('اكتب اسم الامتحان واختر سؤالاً واحداً على الأقل.'); return; }
    setBusy(true);
    try {
      const id = `exam-${Date.now()}`;
      await setDoc(doc(db,'managed_exams',id), {
        id, title: examTitle.trim(), gradeId: examGrade, subjectId: examSubject,
        questionIds: selectedQuestions, questionCount: selectedQuestions.length,
        durationMinutes: examDuration, passPercentage: 50, isPublished: false,
        isVipOnly: examVip, createdAt: new Date().toISOString(),
      });
      setExamTitle(''); setSelectedQuestions([]); setMessage('تم إنشاء الامتحان كمسودة. انشره بعد مراجعة الأسئلة.');
    } catch (e:any) { setMessage(`تعذر إنشاء الامتحان: ${e.message}`); }
    finally { setBusy(false); }
  };

  const toggleExam = async (exam: ManagedExam, field: 'isPublished'|'isVipOnly') => {
    try { await setDoc(doc(db,'managed_exams',exam.id),{[field]:!exam[field]},{merge:true}); }
    catch(e:any){setMessage(`تعذر تحديث الامتحان: ${e.message}`);}
  };

  const removeExam = async (id:string) => {
    if (!window.confirm('حذف هذا الامتحان؟')) return;
    await deleteDoc(doc(db,'managed_exams',id));
  };

  const clearOldContent = async () => {
    const phrase = window.prompt('للتأكيد اكتب: حذف المحتوى التعليمي');
    if (phrase !== 'حذف المحتوى التعليمي') return;
    setBusy(true); setMessage('جارٍ حذف المحتوى القديم فقط...');
    try {
      const names = ['questions','curriculum_lessons','managed_exams','quiz_attempts','comments','materials'];
      let removed = 0;
      for (const name of names) {
        const snap = await getDocs(collection(db,name));
        for (let i=0;i<snap.docs.length;i+=400) {
          const batch = writeBatch(db);
          snap.docs.slice(i,i+400).forEach(d=>batch.delete(d.ref));
          await batch.commit(); removed += Math.min(400,snap.docs.length-i);
        }
      }
      try { localStorage.removeItem('iraq_edu_questions_v6'); localStorage.removeItem('iraq_edu_questions_v7_clean'); localStorage.removeItem('iraq_edu_quiz_attempts_v2'); localStorage.removeItem('iraq_edu_quiz_attempts_v3_clean'); } catch {}
      setMessage(`اكتمل تنظيف ${removed} سجل تعليمي. لم يتم حذف الطلاب أو حساب الأدمن أو الاشتراكات أو فيديوهات YouTube. تم الإبقاء على وظائف مشغل الفيديو وPDF.`);
    } catch(e:any) { setMessage(`تعذر إكمال التنظيف: ${e.message || 'تحقق من صلاحيات Firebase'}`); }
    finally { setBusy(false); }
  };

  const matchingQuestions = questions.filter(q => q.gradeId === examGrade && q.subjectId === examSubject);
  const attemptStats = useMemo(() => {
    const total = quizAttempts.length;
    const avg = total ? Math.round(quizAttempts.reduce((s,a)=>s+a.percentage,0)/total) : 0;
    return { total, avg, passed: quizAttempts.filter(a=>a.passed).length };
  }, [quizAttempts]);

  return <section dir="rtl" className="space-y-5">
    <div className="rounded-3xl bg-gradient-to-l from-emerald-950 via-teal-900 to-sky-900 p-5 sm:p-7 text-white shadow-xl">
      <div className="flex items-center gap-3"><div className="rounded-2xl bg-white/15 p-3"><ShieldCheck size={28}/></div><div><h2 className="text-2xl font-black">مركز إدارة المحتوى والامتحانات</h2><p className="text-sm text-emerald-100 mt-1">استيراد المنهج، تجهيز الاختبارات، ومتابعة نتائج الطلاب</p></div></div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
        {[['الأسئلة',questions.length],['الامتحانات',exams.length],['المحاولات',attemptStats.total],['متوسط النتائج',`${attemptStats.avg}%`]].map(([label,value])=><div key={String(label)} className="rounded-2xl bg-white/10 border border-white/15 p-3"><div className="text-xs text-emerald-100">{label}</div><div className="text-2xl font-black mt-1">{value}</div></div>)}
      </div>
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {([{id:'import',label:'استيراد JSON',icon:FileJson},{id:'exams',label:'إدارة الامتحانات',icon:ClipboardList},{id:'reports',label:'نتائج الطلاب',icon:BarChart3},{id:'cleanup',label:'تنظيف المحتوى',icon:Trash2}] as const).map(item=><button key={item.id} onClick={()=>setTab(item.id)} className={`rounded-2xl px-3 py-3 text-sm font-black flex items-center justify-center gap-2 border transition ${tab===item.id?'bg-slate-900 text-white border-slate-900 shadow-lg':'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'}`}><item.icon size={18}/>{item.label}</button>)}
    </div>
    {message && <div className="rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 p-4 text-sm font-bold">{message}</div>}

    {tab==='import' && <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4 shadow-sm">
      <div><h3 className="text-xl font-black text-slate-900">استيراد منهج من ملف JSON</h3><p className="text-sm text-slate-500 mt-1">ارفع ملفاً يحتوي الصف والمادة والفصول والدروس والأسئلة والامتحانات.</p></div>
      <input ref={fileRef} type="file" accept=".json,application/json" onChange={e=>handleFile(e.target.files?.[0])} className="block w-full rounded-2xl border border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm"/>
      {fileName && <div className="text-sm font-bold text-slate-700">الملف: {fileName}</div>}
      {parsed && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['الفصول',parsedCounts.chapters],['الدروس',parsedCounts.lessons],['الأسئلة',parsedCounts.questions],['الامتحانات',parsedCounts.exams]].map(([k,v])=><div key={String(k)} className="bg-slate-50 rounded-xl p-3 text-center"><div className="text-xs text-slate-500">{k}</div><div className="text-xl font-black text-emerald-700">{v}</div></div>)}</div>}
      <button disabled={!parsed||busy} onClick={importContent} className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-black flex items-center justify-center gap-2"><Upload size={18}/>{busy?'جارٍ الاستيراد...':'استيراد المحتوى إلى المنصة'}</button>
      <a href="/alnabigha-content-template.json" download className="text-sm text-sky-700 underline font-bold">تحميل مثال لقالب JSON</a>
    </div>}

    {tab==='exams' && <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3">
        <h3 className="text-xl font-black">إنشاء امتحان جديد</h3>
        <input value={examTitle} onChange={e=>setExamTitle(e.target.value)} placeholder="عنوان الامتحان" className="w-full rounded-xl border p-3"/>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={examGrade} onChange={e=>{setExamGrade(e.target.value as GradeId);setSelectedQuestions([]);setExamSubject(SUBJECTS[e.target.value as GradeId][0].id)}} className="rounded-xl border p-3">{GRADES_DATA.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select value={examSubject} onChange={e=>setExamSubject(e.target.value)} className="rounded-xl border p-3">{SUBJECTS[examGrade].map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </div>
        <label className="block text-sm font-bold">مدة الامتحان بالدقائق<input type="number" min="1" max="240" value={examDuration} onChange={e=>setExamDuration(Number(e.target.value))} className="mt-1 w-full rounded-xl border p-3"/></label>
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={examVip} onChange={e=>setExamVip(e.target.checked)}/> امتحان VIP</label>
        <div className="rounded-2xl bg-slate-50 p-3 max-h-64 overflow-auto space-y-2"><div className="font-black text-sm">اختر أسئلة الامتحان ({selectedQuestions.length})</div>{matchingQuestions.length===0?<p className="text-sm text-slate-500">لا توجد أسئلة لهذه المادة. استورد ملف JSON أولاً.</p>:matchingQuestions.map(q=><label key={q.id} className="flex gap-2 items-start rounded-xl bg-white p-3 border"><input type="checkbox" checked={selectedQuestions.includes(q.id)} onChange={e=>setSelectedQuestions(old=>e.target.checked?[...old,q.id]:old.filter(id=>id!==q.id))}/><span className="text-sm font-semibold">{q.questionText}</span></label>)}</div>
        <button disabled={busy} onClick={createExam} className="w-full rounded-xl bg-slate-900 text-white p-3 font-black">إنشاء الامتحان كمسودة</button>
      </div>
      <div className="space-y-2">{exams.map(exam=><div key={exam.id} className="rounded-2xl border bg-white p-4 flex flex-wrap items-center justify-between gap-3"><div><div className="font-black">{exam.title}</div><div className="text-xs text-slate-500 mt-1">{GRADES_DATA.find(g=>g.id===exam.gradeId)?.name} • {exam.questionCount} سؤال • {exam.durationMinutes} دقيقة</div><div className="flex gap-2 mt-2">{exam.isPublished?<span className="text-xs text-emerald-700 font-bold">منشور</span>:<span className="text-xs text-amber-700 font-bold">مسودة</span>}{exam.isVipOnly&&<span className="text-xs text-amber-700 font-bold">VIP</span>}</div></div><div className="flex gap-2"><button onClick={()=>toggleExam(exam,'isPublished')} className="p-2 rounded-lg bg-sky-50 text-sky-700" title="نشر/إخفاء">{exam.isPublished?<EyeOff size={18}/>:<Eye size={18}/>}</button><button onClick={()=>toggleExam(exam,'isVipOnly')} className="p-2 rounded-lg bg-amber-50 text-amber-700" title="VIP"><Crown size={18}/></button><button onClick={()=>removeExam(exam.id)} className="p-2 rounded-lg bg-rose-50 text-rose-700" title="حذف"><Trash2 size={18}/></button></div></div>)}</div>
    </div>}

    {tab==='reports' && <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3"><h3 className="text-xl font-black">سجل نتائج الطلاب</h3>{quizAttempts.length===0?<p className="text-slate-500 text-sm">لا توجد نتائج بعد. ستظهر المحاولات الجديدة هنا.</p>:quizAttempts.map(a=><div key={a.id} className="rounded-2xl border p-3"><button className="w-full text-right flex flex-wrap justify-between gap-2" onClick={()=>setReportAttempt(reportAttempt?.id===a.id?null:a)}><span><b>{a.studentName}</b><span className="block text-xs text-slate-500 mt-1">{a.subjectName} • {a.date}</span></span><span className="font-black text-emerald-700">{a.score}/{a.totalQuestions} ({a.percentage}%)</span></button>{reportAttempt?.id===a.id&&<div className="mt-3 border-t pt-3 space-y-2">{a.questionResults?.length? <><div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-bold text-amber-900">نقاط تحتاج مراجعة: {[...new Set(a.questionResults.filter(q=>!q.isCorrect).map(q=>q.chapter || q.lessonName).filter(Boolean))].join('، ') || 'لا توجد أخطاء مسجلة في هذه المحاولة.'}</div>{a.questionResults.map((q,i)=><div key={q.questionId||i} className={`rounded-xl p-3 text-sm ${q.isCorrect?'bg-emerald-50':'bg-rose-50'}`}><b>{i+1}. {q.questionText}</b><div className="mt-1">إجابة الطالب: {q.selectedAnswer}</div><div>الإجابة الصحيحة: {q.correctAnswer}</div><div className="text-xs mt-1">{q.chapter} • {q.lessonName}</div></div>)}</>:<p className="text-xs text-slate-500">هذه محاولة قديمة ولا تحتوي تفاصيل الإجابات.</p>}</div>}</div>)}</div>}

    {tab==='cleanup' && <div className="rounded-3xl border-2 border-rose-200 bg-rose-50 p-5 sm:p-7 space-y-3"><div className="flex items-center gap-2 text-rose-800"><AlertTriangle/><h3 className="text-xl font-black">تنظيف المحتوى التعليمي القديم</h3></div><p className="text-sm leading-7 text-rose-900">يحذف فقط سجلات الأسئلة والدروس والامتحانات ومحاولات الامتحان. لا يحذف حسابات الطلاب أو حساب الأدمن أو الاشتراكات أو فيديوهات YouTube. تبقى وظيفة مشغل YouTube وPDF كما هي. تأكد من وجود نسخة احتياطية قبل التنفيذ.</p><button disabled={busy} onClick={clearOldContent} className="rounded-xl bg-rose-700 text-white px-5 py-3 font-black">{busy?'جارٍ التنظيف...':'حذف المحتوى التعليمي القديم'}</button></div>}
  </section>;
};
