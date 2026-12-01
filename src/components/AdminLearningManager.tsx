import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { useEdu } from '../context/EduContext';
import { GRADES_DATA } from '../data/initialData';
import { GradeId, Question, QuizAttempt } from '../types';
import { FileJson, Upload, Trash2, ClipboardList, BarChart3, ShieldCheck, AlertTriangle, Crown, Eye, EyeOff, BookOpen, PlusCircle, Save, Settings2, Edit3, Download } from 'lucide-react';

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

function mapQuestion(raw: any, gradeId: GradeId, subjectId: string, chapterTitle: string, lessonTitle: string, forcedId?: string): Question {
  const rawType = String(raw.questionType || raw.type || 'multiple_choice').toLowerCase();
  const aliases: Record<string, string> = { mcq: 'multiple_choice', choice: 'multiple_choice', 'اختيار من متعدد': 'multiple_choice', tf: 'true_false', 'صح وخطأ': 'true_false', blank: 'fill_blank', 'املأ الفراغ': 'fill_blank', 'فراغات': 'fill_blank', definition: 'definition', 'تعريف': 'definition', reasoning: 'reasoning', 'تعليل': 'reasoning', short: 'short_answer' };
  const type = aliases[rawType] || rawType;
  const options = Array.isArray(raw.options) ? raw.options.map(String) : (type === 'true_false' ? ['صح', 'خطأ'] : []);
  const correct = raw.correctAnswer ?? raw.correctAnswerValue ?? raw.answer ?? raw.answerText ?? '';
  let correctAnswerIndex = typeof correct === 'number' ? correct : options.findIndex((o: string) => o.trim() === String(correct).trim());
  if (type === 'true_false' && correctAnswerIndex < 0) correctAnswerIndex = /^(true|صح|yes|1)$/i.test(String(correct)) ? 0 : 1;
  const questionId = forcedId || `${gradeId}_${subjectId}_${String(raw.id || `q-${Date.now()}-${Math.random().toString(36).slice(2,8)}`)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const allowed = ['multiple_choice','true_false','fill_blank','definition','reasoning','short_answer'];
  return {
    id: questionId, gradeId, subjectId,
    chapter: String(raw.chapter || chapterTitle || 'فصل عام'),
    lessonName: String(raw.lessonName || raw.lessonTitle || lessonTitle || 'أسئلة عامة'),
    questionText: String(raw.question || raw.questionText || raw.text || raw.prompt || ''),
    answerText: String(raw.answerText || raw.answer || (typeof correct === 'string' ? correct : options[correctAnswerIndex] || '')),
    options, correctAnswerIndex: correctAnswerIndex >= 0 ? correctAnswerIndex : 0,
    explanation: String(raw.explanation || raw.reason || ''), isVipOnly: Boolean(raw.isVipOnly ?? raw.vip),
    difficulty: ['easy','medium','hard'].includes(raw.difficulty) ? raw.difficulty : 'medium',
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    questionType: (allowed.includes(type) ? type : 'multiple_choice') as Question['questionType'],
    correctAnswerValue: String(typeof correct === 'string' ? correct : (options[correctAnswerIndex] || '')),
    chapterId: String(raw.chapterId || ''), lessonId: String(raw.lessonId || ''),
  } as Question;
}

const CONTENT_JSON_EXAMPLE = {
  grade: { id: 'grade-5', name: 'الصف الخامس الابتدائي' },
  subject: { id: 'math-5', name: 'الرياضيات' },
  chapters: [{ id: 'ch1', title: 'الفصل الأول', lessons: [{ id: 'lesson1', title: 'عنوان الدرس', order: 1,
    explanation: { intro: 'مقدمة الدرس', sections: [{ heading: 'الشرح', body: 'اكتب الشرح هنا' }], summary: 'ملخص الدرس' },
    questions: [
      { id: 'q1', type: 'multiple_choice', question: 'كم حاصل ٢ + ٣؟', options: ['٤','٥','٦','٧'], correctAnswer: '٥', explanation: '٢ + ٣ = ٥' },
      { id: 'q2', type: 'true_false', question: 'الصفر عدد زوجي.', correctAnswer: 'صح' },
      { id: 'q3', type: 'fill_blank', question: 'ناتج ٥ × ٢ هو ____', correctAnswer: '١٠' },
      { id: 'q4', type: 'definition', question: 'عرّف عملية الجمع.', correctAnswer: 'ضم عددين أو أكثر لإيجاد المجموع.' },
      { id: 'q5', type: 'reasoning', question: 'علل: نستخدم الجمع عند ضم مجموعتين.', correctAnswer: 'لإيجاد العدد الكلي للعناصر.' }
    ]
  }] }],
  exams: []
};

const EXAM_JSON_EXAMPLE = {
  title: 'امتحان الفصل الأول - رياضيات',
  description: 'اختبار تدريبي للفصل الأول',
  gradeId: 'grade-5', subjectId: 'math-5', durationMinutes: 30,
  passPercentage: 50, isVipOnly: false, isPublished: false,
  questions: [
    { id: 'exam-q1', type: 'multiple_choice', question: 'كم حاصل ٣ + ٤؟', options: ['٦','٧','٨','٩'], correctAnswer: '٧', explanation: '٣ + ٤ = ٧' },
    { id: 'exam-q2', type: 'fill_blank', question: 'ناتج ٦ × ٢ هو ____', correctAnswer: '١٢' }
  ]
};

function downloadJsonTemplate(value: any, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}

export const AdminLearningManager: React.FC = () => {
  const { questions, quizAttempts, addQuestion, updateQuestion, deleteQuestion } = useEdu();
  const [tab, setTab] = useState<'content'|'import'|'exams'|'reports'|'cleanup'|'grades'|'visitors'>('content');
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
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examDescription, setExamDescription] = useState('');
  const [examPublished, setExamPublished] = useState(false);
  const examFileRef = useRef<HTMLInputElement>(null);
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [reportAttempt, setReportAttempt] = useState<QuizAttempt | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [lessonGrade, setLessonGrade] = useState<GradeId>('grade-5');
  const [lessonSubject, setLessonSubject] = useState('math-5');
  const [lessonChapter, setLessonChapter] = useState('الفصل الأول');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonIntro, setLessonIntro] = useState('');
  const [lessonBody, setLessonBody] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  const [lessonImage, setLessonImage] = useState('');
  const [lessonAudio, setLessonAudio] = useState('');
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessons, setLessons] = useState<any[]>([]);
  const [questionText, setQuestionText] = useState('');
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [questionAnswer, setQuestionAnswer] = useState('');
  const [questionType, setQuestionType] = useState<Question['questionType']>('multiple_choice');
  const [questionOptions, setQuestionOptions] = useState('');
  const [questionChapter, setQuestionChapter] = useState('الفصل الأول');
  const [questionVip, setQuestionVip] = useState(false);
  const [enabledGrades, setEnabledGrades] = useState<string[]>(['grade-1','grade-2','grade-3','grade-4','grade-5','grade-6']);
  const [visitors, setVisitors] = useState<any[]>([]);

  useEffect(() => onSnapshot(collection(db, 'managed_exams'), snap => {
    setExams(snap.docs.map(d => ({ id:d.id, ...d.data() } as ManagedExam)));
  }), []);

  useEffect(() => onSnapshot(collection(db, 'curriculum_lessons'), snap => {
    setLessons(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }), []);

  useEffect(() => onSnapshot(collection(db, 'visitor_events'), snap => {
    setVisitors(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a:any,b:any)=>String(b.visitedAt||'').localeCompare(String(a.visitedAt||''))));
  }), []);

  useEffect(() => {
    getDoc(doc(db, 'platform_settings', 'grade_visibility')).then(snap => {
      const value = snap.data()?.enabledGrades;
      if (Array.isArray(value)) setEnabledGrades(value);
    }).catch(() => {});
  }, []);

  const saveLesson = async () => {
    if (!lessonTitle.trim() || !lessonBody.trim()) { setMessage('اكتب عنوان الدرس ونص الشرح على الأقل.'); return; }
    setBusy(true);
    try {
      const id = editingLessonId || `lesson_${lessonGrade}_${lessonSubject}_${Date.now()}`;
      const gradeName = GRADES_DATA.find(g => g.id === lessonGrade)?.name || '';
      const subjectName = SUBJECTS[lessonGrade].find(s => s.id === lessonSubject)?.name || '';
      await setDoc(doc(db, 'curriculum_lessons', id), {
        id, gradeId: lessonGrade, gradeName, subjectId: lessonSubject, subjectName,
        chapterTitle: lessonChapter.trim() || 'الفصل الأول', title: lessonTitle.trim(), order: lessons.length + 1,
        explanation: { intro: lessonIntro, sections: [{ heading: lessonTitle.trim(), body: lessonBody, imageUrl: lessonImage, audioUrl: lessonAudio }], summary: lessonSummary },
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      });
      setLessonTitle(''); setLessonIntro(''); setLessonBody(''); setLessonSummary(''); setLessonImage(''); setLessonAudio(''); setEditingLessonId(null);
      setMessage('تم حفظ الدرس. سيظهر ضمن الصف والمادة المحددين بعد تحديث المنهج.');
    } catch (e:any) { setMessage(`تعذر حفظ الدرس: ${e.message}`); }
    finally { setBusy(false); }
  };

  const editLesson = (lesson: any) => {
    setEditingLessonId(lesson.id);
    setLessonGrade(lesson.gradeId);
    setLessonSubject(lesson.subjectId);
    setLessonChapter(lesson.chapterTitle || 'الفصل الأول');
    setLessonTitle(lesson.title || '');
    setLessonIntro(lesson.explanation?.intro || '');
    const section = lesson.explanation?.sections?.[0] || {};
    setLessonBody(section.body || '');
    setLessonImage(section.imageUrl || '');
    setLessonAudio(section.audioUrl || '');
    setLessonSummary(lesson.explanation?.summary || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const removeLesson = async (id: string) => {
    if (!window.confirm('حذف هذا الدرس نهائياً؟')) return;
    try { await deleteDoc(doc(db, 'curriculum_lessons', id)); setMessage('تم حذف الدرس.'); }
    catch (e:any) { setMessage(`تعذر حذف الدرس: ${e.message}`); }
  };

  const saveManualQuestion = () => {
    if (!questionText.trim() || !questionAnswer.trim()) { setMessage('اكتب نص السؤال والإجابة الصحيحة.'); return; }
    const options = questionType === 'multiple_choice' ? questionOptions.split('\n').map(v => v.trim()).filter(Boolean) : questionType === 'true_false' ? ['صح','خطأ'] : [];
    if (questionType === 'multiple_choice' && options.length < 2) { setMessage('أدخل خيارين على الأقل، كل خيار بسطر.'); return; }
    const correctAnswerIndex = options.findIndex(v => v === questionAnswer.trim());
    const payload = { gradeId: lessonGrade, subjectId: lessonSubject, chapter: questionChapter, lessonName: lessonTitle || 'أسئلة عامة', questionText: questionText.trim(), answerText: questionAnswer.trim(), options, correctAnswerIndex: correctAnswerIndex >= 0 ? correctAnswerIndex : 0, explanation: '', isVipOnly: questionVip, difficulty: 'medium' as const, tags: [questionChapter], questionType: questionType || 'multiple_choice', correctAnswerValue: questionAnswer.trim() };
    if (editingQuestionId) updateQuestion(editingQuestionId, payload); else addQuestion(payload);
    setEditingQuestionId(null); setQuestionText(''); setQuestionAnswer(''); setQuestionOptions(''); setQuestionVip(false); setMessage(editingQuestionId ? 'تم تعديل السؤال.' : 'تمت إضافة السؤال إلى بنك الأسئلة.');
  };

  const saveGradeVisibility = async () => {
    setBusy(true);
    try { await setDoc(doc(db, 'platform_settings', 'grade_visibility'), { enabledGrades, updatedAt: new Date().toISOString() }, { merge: true }); setMessage('تم حفظ الصفوف الظاهرة للطلاب.'); }
    catch (e:any) { setMessage(`تعذر حفظ إعدادات الصفوف: ${e.message}`); }
    finally { setBusy(false); }
  };

  const parsedCounts = useMemo(() => {
    const chapters = Array.isArray(parsed?.chapters) ? parsed.chapters : [];
    const lessons = chapters.flatMap((c:any) => Array.isArray(c.lessons) ? c.lessons : []);
    const nestedQuestions = lessons.reduce((n:number,l:any)=>n+(Array.isArray(l.questions)?l.questions.length:0),0);
    const directQuestions = Array.isArray(parsed?.questions) ? parsed.questions.length : 0;
    return { chapters: chapters.length, lessons: lessons.length, questions: nestedQuestions + directQuestions, exams: Array.isArray(parsed?.exams) ? parsed.exams.length : 0 };
  }, [parsed]);

  const validateGradeSubject = (gradeId: string, subjectId: string) => {
    if (!GRADES_DATA.some(g => g.id === gradeId)) throw new Error('رمز الصف غير صحيح. استخدم grade-1 إلى grade-6.');
    if (!Object.values(SUBJECTS).some(list => list.some(subject => subject.id === subjectId))) throw new Error('رمز المادة غير معروف.');
    if (!SUBJECTS[gradeId as GradeId].some(subject => subject.id === subjectId)) throw new Error('المادة المختارة لا تتبع هذا الصف.');
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setMessage(''); setParsed(null); setFileName(file.name);
    try {
      const json = JSON.parse(await file.text());
      if (!json || typeof json !== 'object') throw new Error('محتوى الملف يجب أن يكون كائن JSON.');
      const gradeId = json.grade?.id || json.gradeId;
      const subjectId = json.subject?.id || json.subjectId;
      validateGradeSubject(String(gradeId || ''), String(subjectId || ''));
      const chapters = Array.isArray(json.chapters) ? json.chapters : [];
      const directQuestions = Array.isArray(json.questions) ? json.questions : [];
      if (!chapters.length && !directQuestions.length && !(Array.isArray(json.exams) && json.exams.length)) throw new Error('لم أجد chapters أو questions أو exams داخل الملف.');
      setParsed({ ...json, grade: { id: gradeId, name: json.grade?.name || GRADES_DATA.find(g=>g.id===gradeId)?.name || '' }, subject: { id: subjectId, name: json.subject?.name || SUBJECTS[gradeId as GradeId].find(s=>s.id===subjectId)?.name || '' }, chapters, questions: directQuestions });
      setLessonGrade(gradeId as GradeId); setLessonSubject(subjectId);
      setMessage('تم فحص الملف. راجع الصف والمادة والأعداد ثم اضغط استيراد المحتوى.');
    } catch (e:any) { setMessage(`تعذر قراءة الملف: ${e.message || 'تأكد من صحة JSON'}`); }
  };

  const importContent = async () => {
    if (!parsed) return;
    setBusy(true); setMessage('جارٍ استيراد المحتوى...');
    try {
      const gradeId = parsed.grade.id as GradeId; const subjectId = parsed.subject.id as string;
      validateGradeSubject(gradeId, subjectId);
      const operations: Array<{ collectionName: string; id: string; data: any }> = [];
      const questionIdMap = new Map<string,string>();
      for (const chapter of parsed.chapters || []) {
        for (const lesson of chapter.lessons || []) {
          const lessonId = `${gradeId}_${subjectId}_${String(lesson.id || `lesson-${Date.now()}-${operations.length}`)}`.replace(/[^a-zA-Z0-9_-]/g,'_');
          operations.push({ collectionName:'curriculum_lessons', id:lessonId, data:{
            id:lessonId, gradeId, gradeName:parsed.grade.name, subjectId, subjectName:parsed.subject.name,
            chapterId:String(chapter.id || ''), chapterTitle:String(chapter.title || 'فصل'), title:String(lesson.title || 'درس جديد'), order:Number(lesson.order || 0),
            explanation: lesson.explanation || { intro: lesson.intro || '', sections: [{ heading: lesson.title || '', body: lesson.body || lesson.content || '' }], summary: lesson.summary || '' },
            importedAt:new Date().toISOString(), updatedAt:new Date().toISOString()
          }});
          for (const raw of lesson.questions || []) {
            const q = mapQuestion(raw, gradeId, subjectId, chapter.title || 'فصل', lesson.title || 'درس');
            if (!q.questionText.trim()) throw new Error(`يوجد سؤال بلا نص في الدرس ${lesson.title || ''}.`);
            questionIdMap.set(String(raw.id || ''), q.id);
            operations.push({ collectionName:'questions', id:q.id, data:q });
          }
        }
      }
      for (const raw of parsed.questions || []) {
        const q = mapQuestion(raw, gradeId, subjectId, raw.chapter || 'أسئلة عامة', raw.lessonName || 'أسئلة عامة');
        if (!q.questionText.trim()) throw new Error('يوجد سؤال مباشر بلا نص.');
        questionIdMap.set(String(raw.id || ''), q.id);
        operations.push({ collectionName:'questions', id:q.id, data:q });
      }
      for (const rawExam of parsed.exams || []) {
        const examId = String(rawExam.id || `exam-${Date.now()}-${operations.length}`).replace(/[^a-zA-Z0-9_-]/g,'_');
        const questionIds = (rawExam.questionIds || []).map((qid:string)=>questionIdMap.get(String(qid)) || String(qid));
        operations.push({ collectionName:'managed_exams', id:examId, data:{
          ...rawExam, id:examId, title:String(rawExam.title || rawExam.name || 'امتحان جديد'), gradeId, subjectId,
          questionIds, questionCount:questionIds.length, durationMinutes:Number(rawExam.durationMinutes || 30),
          passPercentage:Number(rawExam.passPercentage || 50), isPublished:Boolean(rawExam.isPublished), isVipOnly:Boolean(rawExam.isVipOnly),
          createdAt:new Date().toISOString(), updatedAt:new Date().toISOString()
        }});
      }
      for (let i=0;i<operations.length;i+=400) {
        const batch = writeBatch(db);
        operations.slice(i,i+400).forEach(op=>batch.set(doc(db,op.collectionName,op.id),op.data,{merge:true}));
        await batch.commit();
      }
      setMessage(`تم الاستيراد بنجاح: ${parsedCounts.chapters} فصل، ${parsedCounts.lessons} درس، ${parsedCounts.questions} سؤال، ${parsedCounts.exams} امتحان.`);
      setParsed(null); setFileName(''); if (fileRef.current) fileRef.current.value='';
    } catch (e:any) { setMessage(`فشل الاستيراد: ${e.message || 'خطأ غير معروف'}`); }
    finally { setBusy(false); }
  };

  const importExamFile = async (file?: File) => {
    if (!file) return;
    setBusy(true); setMessage('جارٍ قراءة ملف الامتحان...');
    try {
      const raw = JSON.parse(await file.text());
      const gradeId = String(raw.gradeId || raw.grade?.id || examGrade) as GradeId;
      const subjectId = String(raw.subjectId || raw.subject?.id || examSubject);
      validateGradeSubject(gradeId, subjectId);
      const rawQuestions = Array.isArray(raw.questions) ? raw.questions : [];
      if (!raw.title && !raw.name) throw new Error('أضف title لملف الامتحان.');
      if (!rawQuestions.length && !(Array.isArray(raw.questionIds) && raw.questionIds.length)) throw new Error('ملف الامتحان يحتاج questions أو questionIds.');
      const questionIds: string[] = [];
      for (const item of rawQuestions) {
        const q = mapQuestion(item, gradeId, subjectId, item.chapter || 'امتحان', item.lessonName || raw.title);
        if (!q.questionText.trim()) throw new Error('يوجد سؤال في ملف الامتحان بلا نص.');
        await setDoc(doc(db,'questions',q.id),q); questionIds.push(q.id);
      }
      const id = String(raw.id || `exam-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g,'_');
      const exam = { id, title:String(raw.title || raw.name), description:String(raw.description || ''), gradeId, subjectId,
        questionIds: rawQuestions.length ? questionIds : raw.questionIds.map(String), questionCount:rawQuestions.length || raw.questionIds.length,
        durationMinutes:Number(raw.durationMinutes || 30), passPercentage:Number(raw.passPercentage || 50),
        isPublished:Boolean(raw.isPublished), isVipOnly:Boolean(raw.isVipOnly), createdAt:new Date().toISOString(), updatedAt:new Date().toISOString() };
      await setDoc(doc(db,'managed_exams',id),exam);
      setMessage(`تم استيراد الامتحان «${exam.title}» مع ${exam.questionCount} سؤال إلى ${GRADES_DATA.find(g=>g.id===gradeId)?.name} / ${SUBJECTS[gradeId].find(s=>s.id===subjectId)?.name}.`);
      if (examFileRef.current) examFileRef.current.value='';
    } catch(e:any) { setMessage(`تعذر استيراد الامتحان: ${e.message || 'تحقق من ملف JSON'}`); }
    finally { setBusy(false); }
  };

  const createExam = async () => {
    if (!examTitle.trim() || selectedQuestions.length === 0) { setMessage('اكتب اسم الامتحان واختر سؤالاً واحداً على الأقل.'); return; }
    setBusy(true);
    try {
      const id = editingExamId || `exam-${Date.now()}`;
      await setDoc(doc(db,'managed_exams',id), {
        id, title: examTitle.trim(), description: examDescription.trim(), gradeId: examGrade, subjectId: examSubject,
        questionIds: selectedQuestions, questionCount: selectedQuestions.length,
        durationMinutes: examDuration, passPercentage: 50, isPublished: examPublished,
        isVipOnly: examVip, createdAt: exams.find(e=>e.id===id)?.createdAt || new Date().toISOString(), updatedAt:new Date().toISOString(),
      }, { merge:true });
      setExamTitle(''); setExamDescription(''); setSelectedQuestions([]); setExamVip(false); setExamPublished(false); setEditingExamId(null);
      setMessage(editingExamId ? 'تم حفظ تعديلات الامتحان.' : 'تم إنشاء الامتحان.');
    } catch (e:any) { setMessage(`تعذر حفظ الامتحان: ${e.message}`); }
    finally { setBusy(false); }
  };

  const editExam = (exam: ManagedExam) => {
    setEditingExamId(exam.id); setExamTitle(exam.title || ''); setExamDescription(exam.description || '');
    setExamGrade(exam.gradeId); setExamSubject(exam.subjectId); setExamDuration(exam.durationMinutes || 30);
    setExamVip(Boolean(exam.isVipOnly)); setExamPublished(Boolean(exam.isPublished)); setSelectedQuestions(exam.questionIds || []);
    setTab('exams'); window.scrollTo({top:0,behavior:'smooth'});
  };

  const toggleExam = async (exam: ManagedExam, field: 'isPublished'|'isVipOnly') => {
    try { await setDoc(doc(db,'managed_exams',exam.id),{[field]:!exam[field]},{merge:true}); }
    catch(e:any){setMessage(`تعذر تحديث الامتحان: ${e.message}`);}
  };

  const removeExam = async (id:string) => {
    if (!window.confirm('حذف هذا الامتحان؟')) return;
    try { await deleteDoc(doc(db,'managed_exams',id)); setMessage('تم حذف الامتحان.'); } catch(e:any) { setMessage(`تعذر حذف الامتحان: ${e.message}`); }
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
      {([{id:'content',label:'إضافة شرح وأسئلة',icon:BookOpen},{id:'import',label:'استيراد JSON',icon:FileJson},{id:'exams',label:'إدارة الامتحانات',icon:ClipboardList},{id:'reports',label:'نتائج الطلاب',icon:BarChart3},{id:'visitors',label:'الزوار',icon:Eye},{id:'grades',label:'إعدادات الصفوف',icon:Settings2},{id:'cleanup',label:'تنظيف المحتوى',icon:Trash2}] as const).map(item=><button key={item.id} onClick={()=>setTab(item.id)} className={`rounded-2xl px-3 py-3 text-sm font-black flex items-center justify-center gap-2 border transition ${tab===item.id?'bg-slate-900 text-white border-slate-900 shadow-lg':'bg-white text-slate-700 border-slate-200 hover:border-emerald-400'}`}><item.icon size={18}/>{item.label}</button>)}
    </div>
    {message && <div className="rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 p-4 text-sm font-bold">{message}</div>}

    {tab==='content' && <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3 shadow-sm">
        <h3 className="text-xl font-black text-slate-900">{editingLessonId ? 'تعديل الدرس' : 'إضافة شرح جديد'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={lessonGrade} onChange={e=>{const g=e.target.value as GradeId;setLessonGrade(g);setLessonSubject(SUBJECTS[g][0].id)}} className="rounded-xl border p-3">{GRADES_DATA.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select value={lessonSubject} onChange={e=>setLessonSubject(e.target.value)} className="rounded-xl border p-3">{SUBJECTS[lessonGrade].map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </div>
        <input value={lessonChapter} onChange={e=>setLessonChapter(e.target.value)} placeholder="اسم الفصل" className="w-full rounded-xl border p-3"/>
        <input value={lessonTitle} onChange={e=>setLessonTitle(e.target.value)} placeholder="عنوان الدرس" className="w-full rounded-xl border p-3"/>
        <textarea value={lessonIntro} onChange={e=>setLessonIntro(e.target.value)} placeholder="مقدمة الدرس (اختياري)" className="w-full rounded-xl border p-3 min-h-20"/>
        <textarea value={lessonBody} onChange={e=>setLessonBody(e.target.value)} placeholder="اكتب الشرح هنا..." className="w-full rounded-xl border p-3 min-h-36"/>
        <textarea value={lessonSummary} onChange={e=>setLessonSummary(e.target.value)} placeholder="الخلاصة (اختياري)" className="w-full rounded-xl border p-3 min-h-20"/>
        <input value={lessonImage} onChange={e=>setLessonImage(e.target.value)} placeholder="رابط صورة (اختياري)" className="w-full rounded-xl border p-3"/>
        <input value={lessonAudio} onChange={e=>setLessonAudio(e.target.value)} placeholder="رابط صوت (اختياري)" className="w-full rounded-xl border p-3"/>
        <div className="flex gap-2"><button disabled={busy} onClick={saveLesson} className="flex-1 rounded-xl bg-emerald-700 text-white p-3 font-black flex justify-center items-center gap-2"><Save size={18}/> {editingLessonId ? 'حفظ التعديلات' : 'حفظ الدرس'}</button>{editingLessonId && <button onClick={()=>{setEditingLessonId(null);setLessonTitle('');setLessonBody('')}} className="rounded-xl bg-slate-100 px-4 font-bold">إلغاء</button>}</div>
      </div>
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3">
        <h3 className="text-xl font-black">{editingQuestionId ? 'تعديل السؤال' : 'إضافة سؤال يدوي'}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><select value={questionType} onChange={e=>setQuestionType(e.target.value as Question['questionType'])} className="rounded-xl border p-3"><option value="multiple_choice">اختيارات</option><option value="true_false">صح أو خطأ</option><option value="fill_blank">املأ الفراغ</option><option value="definition">تعريف</option><option value="reasoning">تعليل</option><option value="short_answer">سؤال قصير</option></select><input value={questionChapter} onChange={e=>setQuestionChapter(e.target.value)} placeholder="الفصل" className="rounded-xl border p-3"/></div>
        <textarea value={questionText} onChange={e=>setQuestionText(e.target.value)} placeholder="نص السؤال" className="w-full rounded-xl border p-3 min-h-20"/>
        {questionType==='multiple_choice' && <textarea value={questionOptions} onChange={e=>setQuestionOptions(e.target.value)} placeholder="الخيارات: كل خيار بسطر مستقل" className="w-full rounded-xl border p-3 min-h-24"/>}
        <input value={questionAnswer} onChange={e=>setQuestionAnswer(e.target.value)} placeholder="الإجابة الصحيحة (في الاختيارات اكتبها كما هي)" className="w-full rounded-xl border p-3"/>
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={questionVip} onChange={e=>setQuestionVip(e.target.checked)}/> سؤال VIP</label>
        <div className="flex gap-2"><button onClick={saveManualQuestion} className="flex-1 rounded-xl bg-slate-900 text-white p-3 font-black"><PlusCircle className="inline ml-2" size={18}/> {editingQuestionId ? 'حفظ تعديل السؤال' : 'إضافة السؤال'}</button>{editingQuestionId && <button onClick={()=>{setEditingQuestionId(null);setQuestionText('');setQuestionAnswer('')}} className="rounded-xl bg-slate-100 px-4 font-bold">إلغاء</button>}</div>
      </div>
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2"><h3 className="font-black text-lg">الدروس المضافة ({lessons.length})</h3>{lessons.map(l=><div key={l.id} className="flex items-center justify-between gap-2 border rounded-xl p-3"><div className="min-w-0"><b className="block truncate">{l.title}</b><small className="text-slate-500">{l.gradeName} • {l.subjectName} • {l.chapterTitle}</small></div><div className="flex gap-1"><button onClick={()=>editLesson(l)} className="rounded-lg bg-sky-50 text-sky-700 p-2" title="تعديل الدرس"><Edit3 size={18}/></button><button onClick={()=>removeLesson(l.id)} className="rounded-lg bg-rose-50 text-rose-700 p-2" title="حذف الدرس"><Trash2 size={18}/></button></div></div>)}</div>
      <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-2"><h3 className="font-black text-lg">حذف الأسئلة القديمة ({questions.length})</h3>{questions.slice(0,80).map(q=><div key={q.id} className="flex items-center justify-between gap-2 border rounded-xl p-2"><span className="text-sm line-clamp-2">{q.questionText}</span><div className="flex gap-1 shrink-0"><button onClick={()=>{setEditingQuestionId(q.id);setLessonGrade(q.gradeId);setLessonSubject(q.subjectId);setQuestionChapter(q.chapter||'');setQuestionText(q.questionText);setQuestionAnswer(q.correctAnswerValue||q.answerText||'');setQuestionOptions((q.options||[]).join('\n'));setQuestionType(q.questionType||'multiple_choice');setQuestionVip(q.isVipOnly);window.scrollTo({top:0,behavior:'smooth'})}} className="rounded-lg bg-sky-50 text-sky-700 p-2" title="تعديل السؤال"><Edit3 size={16}/></button><button onClick={()=>deleteQuestion(q.id)} className="rounded-lg bg-rose-50 text-rose-700 p-2" title="حذف السؤال"><Trash2 size={16}/></button></div></div>)}</div>
    </div>}

    {tab==='visitors' && <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3"><div className="flex items-center justify-between"><h3 className="text-xl font-black">سجل زيارات المنصة</h3><span className="rounded-full bg-emerald-50 text-emerald-800 px-3 py-1 text-sm font-black">{visitors.length} زيارة مسجلة</span></div><p className="text-sm text-slate-500">نسجل صفحة الصف التي فتحها الزائر ووقت الزيارة فقط، ولا نجمع اسمه أو رقم هاتفه.</p>{visitors.length===0?<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">لا توجد زيارات مسجلة بعد.</p>:visitors.slice(0,100).map(v=><div key={v.id} className="flex items-center justify-between gap-2 rounded-xl border p-3"><div><b>{v.gradeName || v.gradeId || 'زيارة عامة'}</b><div className="text-xs text-slate-500">{v.page || 'زيارة'} </div></div><time className="text-xs text-slate-500">{v.visitedAt ? new Date(v.visitedAt).toLocaleString('ar-IQ') : ''}</time></div>)}</div>}

    {tab==='grades' && <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4"><h3 className="text-xl font-black">الصفوف الظاهرة للطلاب</h3><p className="text-sm text-slate-600">أخفِ الصفوف التي لا تريد نشرها حالياً. هذا لا يحذف بياناتها.</p>{GRADES_DATA.map(g=><label key={g.id} className="flex items-center justify-between rounded-xl border p-3"><span className="font-bold">{g.name}</span><input type="checkbox" checked={enabledGrades.includes(g.id)} onChange={e=>setEnabledGrades(old=>e.target.checked?[...old,g.id]:old.filter(x=>x!==g.id))} className="h-5 w-5 accent-emerald-600"/></label>)}<button disabled={busy} onClick={saveGradeVisibility} className="w-full rounded-xl bg-emerald-700 text-white p-3 font-black">حفظ إعدادات الصفوف</button></div>}

    {tab==='import' && <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4 shadow-sm">
      <div><h3 className="text-xl font-black text-slate-900">استيراد منهج من ملف JSON</h3><p className="text-sm text-slate-500 mt-1">ارفع ملفاً يحتوي الصف والمادة والفصول والدروس والأسئلة والامتحانات.</p></div>
      <input ref={fileRef} type="file" accept=".json,application/json" onChange={e=>handleFile(e.target.files?.[0])} className="block w-full rounded-2xl border border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm"/>
      {fileName && <div className="text-sm font-bold text-slate-700">الملف: {fileName}</div>}
      {parsed && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['الفصول',parsedCounts.chapters],['الدروس',parsedCounts.lessons],['الأسئلة',parsedCounts.questions],['الامتحانات',parsedCounts.exams]].map(([k,v])=><div key={String(k)} className="bg-slate-50 rounded-xl p-3 text-center"><div className="text-xs text-slate-500">{k}</div><div className="text-xl font-black text-emerald-700">{v}</div></div>)}</div>}
      <button disabled={!parsed||busy} onClick={importContent} className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 font-black flex items-center justify-center gap-2"><Upload size={18}/>{busy?'جارٍ الاستيراد...':'استيراد المحتوى إلى المنصة'}</button>
      <button type="button" onClick={()=>downloadJsonTemplate(CONTENT_JSON_EXAMPLE,'almutafawiq-content-example.json')} className="inline-flex items-center gap-2 text-sm text-sky-700 underline font-bold"><Download size={16}/> تنزيل مثال JSON جاهز (بدون إضافة ملف للمشروع)</button>
    </div>}

    {tab==='exams' && <div className="space-y-4">
      <div className="rounded-3xl bg-white border border-slate-200 p-4 sm:p-6 space-y-3">
        <h3 className="text-xl font-black">{editingExamId ? 'تعديل الامتحان' : 'إنشاء امتحان جديد'}</h3>
        <input value={examTitle} onChange={e=>setExamTitle(e.target.value)} placeholder="عنوان الامتحان" className="w-full rounded-xl border p-3"/><textarea value={examDescription} onChange={e=>setExamDescription(e.target.value)} placeholder="وصف الامتحان (اختياري)" className="w-full rounded-xl border p-3 min-h-16"/>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select value={examGrade} onChange={e=>{setExamGrade(e.target.value as GradeId);setSelectedQuestions([]);setExamSubject(SUBJECTS[e.target.value as GradeId][0].id)}} className="rounded-xl border p-3">{GRADES_DATA.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <select value={examSubject} onChange={e=>setExamSubject(e.target.value)} className="rounded-xl border p-3">{SUBJECTS[examGrade].map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </div>
        <label className="block text-sm font-bold">مدة الامتحان بالدقائق<input type="number" min="1" max="240" value={examDuration} onChange={e=>setExamDuration(Number(e.target.value))} className="mt-1 w-full rounded-xl border p-3"/></label>
        <div className="flex flex-wrap gap-4"><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={examVip} onChange={e=>setExamVip(e.target.checked)}/> امتحان VIP</label><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={examPublished} onChange={e=>setExamPublished(e.target.checked)}/> نشر مباشرة</label></div>
        <div className="rounded-2xl bg-slate-50 p-3 max-h-64 overflow-auto space-y-2"><div className="font-black text-sm">اختر أسئلة الامتحان ({selectedQuestions.length})</div>{matchingQuestions.length===0?<p className="text-sm text-slate-500">لا توجد أسئلة لهذه المادة. استورد ملف JSON أولاً.</p>:matchingQuestions.map(q=><label key={q.id} className="flex gap-2 items-start rounded-xl bg-white p-3 border"><input type="checkbox" checked={selectedQuestions.includes(q.id)} onChange={e=>setSelectedQuestions(old=>e.target.checked?[...old,q.id]:old.filter(id=>id!==q.id))}/><span className="text-sm font-semibold">{q.questionText}</span></label>)}</div>
        <button disabled={busy} onClick={createExam} className="w-full rounded-xl bg-slate-900 text-white p-3 font-black">{busy ? 'جارٍ الحفظ...' : editingExamId ? 'حفظ تعديلات الامتحان' : 'إنشاء الامتحان'}</button>{editingExamId && <button type="button" onClick={()=>{setEditingExamId(null);setExamTitle('');setExamDescription('');setSelectedQuestions([]);setMessage('تم إلغاء التعديل.')}} className="w-full rounded-xl border p-3 font-bold">إلغاء التعديل</button>}
      </div>
      <div className="rounded-3xl bg-white border border-emerald-200 p-4 sm:p-6 space-y-3">
        <h3 className="text-lg font-black">استيراد امتحان من JSON مباشرة</h3>
        <p className="text-sm text-slate-600">اختر ملف امتحان مستقل يحتوي title و gradeId و subjectId و questions. لا تحتاج رفع قالب إلى GitHub.</p>
        <input ref={examFileRef} type="file" accept=".json,application/json" onChange={e=>importExamFile(e.target.files?.[0])} className="block w-full rounded-xl border border-dashed border-emerald-400 bg-emerald-50 p-3" />
        <button type="button" onClick={()=>downloadJsonTemplate(EXAM_JSON_EXAMPLE,'almutafawiq-exam-example.json')} className="inline-flex items-center gap-2 text-sm text-sky-700 underline font-bold"><Download size={16}/> تنزيل مثال امتحان JSON</button>
      </div>
      <div className="space-y-2">{exams.map(exam=><div key={exam.id} className="rounded-2xl border bg-white p-4 flex flex-wrap items-center justify-between gap-3"><div><div className="font-black">{exam.title}</div><div className="text-xs text-slate-500 mt-1">{GRADES_DATA.find(g=>g.id===exam.gradeId)?.name} • {exam.questionCount} سؤال • {exam.durationMinutes} دقيقة</div><div className="flex gap-2 mt-2">{exam.isPublished?<span className="text-xs text-emerald-700 font-bold">منشور</span>:<span className="text-xs text-amber-700 font-bold">مسودة</span>}{exam.isVipOnly&&<span className="text-xs text-amber-700 font-bold">VIP</span>}</div></div><div className="flex gap-2"><button onClick={()=>toggleExam(exam,'isPublished')} className="p-2 rounded-lg bg-sky-50 text-sky-700" title="نشر/إخفاء">{exam.isPublished?<EyeOff size={18}/>:<Eye size={18}/>}</button><button onClick={()=>editExam(exam)} className="p-2 rounded-lg bg-emerald-50 text-emerald-700" title="تعديل"><Edit3 size={18}/></button><button onClick={()=>toggleExam(exam,'isVipOnly')} className="p-2 rounded-lg bg-amber-50 text-amber-700" title="VIP"><Crown size={18}/></button><button onClick={()=>removeExam(exam.id)} className="p-2 rounded-lg bg-rose-50 text-rose-700" title="حذف"><Trash2 size={18}/></button></div></div>)}</div>
    </div>}

    {tab==='reports' && <div className="rounded-3xl bg-white border border-slate-200 p-4 space-y-3"><h3 className="text-xl font-black">سجل نتائج الطلاب</h3>{quizAttempts.length===0?<p className="text-slate-500 text-sm">لا توجد نتائج بعد. ستظهر المحاولات الجديدة هنا.</p>:quizAttempts.map(a=><div key={a.id} className="rounded-2xl border p-3"><button className="w-full text-right flex flex-wrap justify-between gap-2" onClick={()=>setReportAttempt(reportAttempt?.id===a.id?null:a)}><span><b>{a.studentName}</b><span className="block text-xs text-slate-500 mt-1">{a.subjectName} • {a.date}</span></span><span className="font-black text-emerald-700">{a.score}/{a.totalQuestions} ({a.percentage}%)</span></button>{reportAttempt?.id===a.id&&<div className="mt-3 border-t pt-3 space-y-2">{a.questionResults?.length? <><div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-bold text-amber-900">نقاط تحتاج مراجعة: {[...new Set(a.questionResults.filter(q=>!q.isCorrect).map(q=>q.chapter || q.lessonName).filter(Boolean))].join('، ') || 'لا توجد أخطاء مسجلة في هذه المحاولة.'}</div>{a.questionResults.map((q,i)=><div key={q.questionId||i} className={`rounded-xl p-3 text-sm ${q.isCorrect?'bg-emerald-50':'bg-rose-50'}`}><b>{i+1}. {q.questionText}</b><div className="mt-1">إجابة الطالب: {q.selectedAnswer}</div><div>الإجابة الصحيحة: {q.correctAnswer}</div><div className="text-xs mt-1">{q.chapter} • {q.lessonName}</div></div>)}</>:<p className="text-xs text-slate-500">هذه محاولة قديمة ولا تحتوي تفاصيل الإجابات.</p>}</div>}</div>)}</div>}

    {tab==='cleanup' && <div className="rounded-3xl border-2 border-rose-200 bg-rose-50 p-5 sm:p-7 space-y-3"><div className="flex items-center gap-2 text-rose-800"><AlertTriangle/><h3 className="text-xl font-black">تنظيف المحتوى التعليمي القديم</h3></div><p className="text-sm leading-7 text-rose-900">يحذف فقط سجلات الأسئلة والدروس والامتحانات ومحاولات الامتحان. لا يحذف حسابات الطلاب أو حساب الأدمن أو الاشتراكات أو فيديوهات YouTube. تبقى وظيفة مشغل YouTube وPDF كما هي. تأكد من وجود نسخة احتياطية قبل التنفيذ.</p><button disabled={busy} onClick={clearOldContent} className="rounded-xl bg-rose-700 text-white px-5 py-3 font-black">{busy?'جارٍ التنظيف...':'حذف المحتوى التعليمي القديم'}</button></div>}
  </section>;
};
