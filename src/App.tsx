
import React, { useState } from 'react';
import { EduProvider, useEdu } from './context/EduContext';
import { Header } from './components/Header';
import { HomeHero } from './components/HomeHero';
import { GradePortal } from './components/GradePortal';
import { AdminPanel } from './components/AdminPanel';
import { StudentAuthModal } from './components/StudentAuthModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { SupportModal } from './components/SupportModal';
import { ZipDownloadModal } from './components/ZipDownloadModal';
import { InteractiveQuizModal } from './components/InteractiveQuizModal';
import { CertificateModal } from './components/CertificateModal';
import { QuestionSearchModal } from './components/QuestionSearchModal';
import { UpgradeModal } from './components/UpgradeModal';
import {
  GradeId,
  Subject,
  Question,
  CertificateData
} from './types/index';
import { playClickSound } from './utils/audio';
import { ShieldCheck, HelpCircle } from 'lucide-react';

function AppContent() {
  const { currentStudent, isAdmin, subjects } = useEdu();

  // Modals
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] =
    useState<'login' | 'register'>('login');

  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isSupportModalOpen, setIsSupportModalOpen] = useState(false);
  const [isZipModalOpen, setIsZipModalOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Guest browsing
  const [guestGradeId, setGuestGradeId] =
    useState<GradeId | null>(null);

  // Quiz
  const [isQuizModalOpen, setIsQuizModalOpen] = useState(false);
  const [activeQuizSubject, setActiveQuizSubject] =
    useState<Subject | null>(null);
  const [activeQuizQuestions, setActiveQuizQuestions] =
    useState<Question[]>([]);

  // Certificate
  const [isCertificateModalOpen, setIsCertificateModalOpen] =
    useState(false);
  const [certificateData, setCertificateData] =
    useState<CertificateData | null>(null);

  // Open selected grade without registration
  const handleSelectGradeFromHero = (gradeId: GradeId) => {
    playClickSound();
    setGuestGradeId(gradeId);
  };

  // Student login
  const handleOpenLogin = () => {
    setAuthModalMode('login');
    setIsAuthModalOpen(true);
  };

  // Start quiz
  const handleStartQuiz = (
    subject: Subject,
    quizQuestions: Question[]
  ) => {
    setActiveQuizSubject(subject);
    setActiveQuizQuestions(quizQuestions);
    setIsQuizModalOpen(true);
  };

  // Certificate
  const handleViewCertificate = (data: CertificateData) => {
    setCertificateData(data);
    setIsCertificateModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-800">

      {/* Global Header */}
      <Header
        onOpenAuth={handleOpenLogin}
        onOpenAdminLogin={() => setIsAdminModalOpen(true)}
        onOpenSupport={() => setIsSupportModalOpen(true)}
        onOpenZipModal={() => setIsZipModalOpen(true)}
        onOpenSearch={() => setIsSearchModalOpen(true)}
      />

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {isAdmin ? (
          <AdminPanel />

        ) : currentStudent ? (
          <GradePortal
            onStartQuiz={handleStartQuiz}
            onOpenSearch={() => setIsSearchModalOpen(true)}
            onOpenUpgradeModal={() => setIsUpgradeModalOpen(true)}
          />

        ) : guestGradeId ? (
          <GradePortal
            guestGradeId={guestGradeId}
            onGuestBack={() => setGuestGradeId(null)}
            onStartQuiz={handleStartQuiz}
            onOpenSearch={() => setIsSearchModalOpen(true)}
            onOpenUpgradeModal={() => setIsUpgradeModalOpen(true)}
          />

        ) : (
          <HomeHero
            onSelectGrade={handleSelectGradeFromHero}
            onOpenAuth={handleOpenLogin}
            onOpenAdminLogin={() => setIsAdminModalOpen(true)}
            onOpenZipModal={() => setIsZipModalOpen(true)}
          />
        )}

      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-12 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 font-medium">

          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 text-sm">
              منصة المتفوق التعليمية
            </span>
            <span>•</span>
            <span>المرحلة الابتدائية - جمهورية العراق 🇮🇶</span>
          </div>

          <div className="flex items-center gap-4">

            <button
              onClick={() => {
                playClickSound();
                setIsSupportModalOpen(true);
              }}
              className="text-sky-700 hover:text-sky-800 font-bold flex items-center gap-1 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>الدعم الفوري</span>
            </button>

            <button
              onClick={() => {
                playClickSound();
                setIsAdminModalOpen(true);
              }}
              className="text-slate-600 hover:text-slate-900 font-bold flex items-center gap-1 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>لوحة الأدمن</span>
            </button>

          </div>
        </div>
      </footer>

      {/* Authentication */}
      <StudentAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        defaultMode={authModalMode}
      />

      {/* Admin Login */}
      <AdminLoginModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
      />

      {/* Support */}
      <SupportModal
        isOpen={isSupportModalOpen}
        onClose={() => setIsSupportModalOpen(false)}
      />

      {/* ZIP Download */}
      <ZipDownloadModal
        isOpen={isZipModalOpen}
        onClose={() => setIsZipModalOpen(false)}
      />

      {/* Quiz */}
      {currentStudent && activeQuizSubject && (
        <InteractiveQuizModal
          isOpen={isQuizModalOpen}
          onClose={() => setIsQuizModalOpen(false)}
          subject={activeQuizSubject}
          questions={activeQuizQuestions}
          gradeId={currentStudent.gradeId}
          onViewCertificate={handleViewCertificate}
        />
      )}

      {/* Certificate */}
      <CertificateModal
        isOpen={isCertificateModalOpen}
        onClose={() => setIsCertificateModalOpen(false)}
        data={certificateData}
      />

      {/* Question Search */}
      {currentStudent && (
        <QuestionSearchModal
          isOpen={isSearchModalOpen}
          onClose={() => setIsSearchModalOpen(false)}
          gradeId={currentStudent.gradeId}
          subscription={currentStudent.subscription}
          subjects={subjects}
          onUpgradePrompt={() => {
            setIsSearchModalOpen(false);
            setIsUpgradeModalOpen(true);
          }}
        />
      )}

      {/* Upgrade */}
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        onOpenAdminLogin={() => setIsAdminModalOpen(true)}
      />

    </div>
  );
}

export default function App() {
  return (
    <EduProvider>
      <AppContent />
    </EduProvider>
  );
}
