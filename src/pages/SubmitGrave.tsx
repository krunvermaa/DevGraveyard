import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CauseOfDeath, GraveFormData, Grave } from '../types';
import { submitGrave } from '../services/graveService';
import { isValidGithubRepoUrl, calculateGraveScore, getGraveTier, calculateGraveScoreBreakdown } from '../services/graveScoreService';
import { trackGraveBuried } from '../services/analyticsService';
import { Input } from '../components/ui/Input';
import { Textarea } from '../components/ui/Textarea';
import { Select } from '../components/ui/Select';
import { Button } from '../components/ui/Button';
import { GraveCard } from '../components/grave/GraveCard';
import { useAuth } from '../contexts/AuthContext';
import { GithubRepoPicker } from "../components/grave/GithubRepoPicker";
import { ArrowRight, ArrowLeft, Check, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

type SubmissionState = 'idle' | 'burying' | 'soul-rising' | 'complete';
type StepNumber = 1 | 2 | 3;

export const SubmitGrave: React.FC = () => {
  const navigate = useNavigate();
  const { user, userProfile } = useAuth();
  const [submissionState, setSubmissionState] = useState<SubmissionState>('idle');
  const [currentStep, setCurrentStep] = useState<StepNumber>(1);
  const [selectedCause, setSelectedCause] = useState<string>(CauseOfDeath.SCOPE_CREEP);
  const [customCause, setCustomCause] = useState<string>('');
  
  const [formData, setFormData] = useState<GraveFormData>({
    project_name: '',
    cause_of_death: CauseOfDeath.SCOPE_CREEP,
    lived_for: '',
    lesson_learned: '',
    tech_stack: '',
    github_link: '',
    is_anonymous: false
  });

  const [errors, setErrors] = useState<Partial<Record<keyof GraveFormData, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach(id => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter(t => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const validateStep1 = () => {
    const newErrors: Partial<Record<keyof GraveFormData, string>> = {};
    const trimmedName = formData.project_name.trim();
    if (!trimmedName) {
      newErrors.project_name = "Project name is required for the tombstone inscription.";
    } else if (trimmedName.length > 100) {
      newErrors.project_name = "Project name must be 100 characters or fewer.";
    }
    if (formData.github_link && formData.github_link.trim() !== '') {
      if (formData.github_link.trim().length > 500 || !isValidGithubRepoUrl(formData.github_link.trim())) {
        newErrors.github_link = "Please provide a valid GitHub repo URL (e.g. https://github.com/user/repo).";
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const getEffectiveCause = () =>
    selectedCause === CauseOfDeath.OTHER ? customCause.trim() : selectedCause;

  const validateStep2 = () => {
    const newErrors: Partial<Record<keyof GraveFormData, string>> = {};
    const effectiveCause = getEffectiveCause();
    if (!effectiveCause) {
      newErrors.cause_of_death =
        selectedCause === CauseOfDeath.OTHER
          ? "Please enter your custom cause of death."
          : "Please specify a cause of death for the autopsy.";
    } else if (effectiveCause.length > 100) {
      newErrors.cause_of_death = "Cause of death must be 100 characters or fewer.";
    }
    if (formData.lived_for && formData.lived_for.trim().length > 100) {
      newErrors.lived_for = "Lifespan duration must be 100 characters or fewer.";
    }
    if (formData.tech_stack && formData.tech_stack.trim().length > 300) {
      newErrors.tech_stack = "Tech stack must be 300 characters or fewer.";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateAll = () => {
    const newErrors: Partial<Record<keyof GraveFormData, string>> = {};
    const trimmedName = formData.project_name.trim();
    const effectiveCause = getEffectiveCause();
    const trimmedLesson = formData.lesson_learned.trim();

    if (!trimmedName) newErrors.project_name = "Required for inscription.";
    else if (trimmedName.length > 100) newErrors.project_name = "Project name must be 100 characters or fewer.";

    if (!effectiveCause) {
      newErrors.cause_of_death =
        selectedCause === CauseOfDeath.OTHER
          ? "Please enter your custom cause of death."
          : "Please specify a cause of death for the autopsy.";
    } else if (effectiveCause.length > 100) {
      newErrors.cause_of_death = "Cause of death must be 100 characters or fewer.";
    }

    if (formData.lived_for && formData.lived_for.trim().length > 100) {
      newErrors.lived_for = "Lifespan duration must be 100 characters or fewer.";
    }
    if (formData.tech_stack && formData.tech_stack.trim().length > 300) {
      newErrors.tech_stack = "Tech stack must be 300 characters or fewer.";
    }

    if (!trimmedLesson) newErrors.lesson_learned = "Please share what happened.";
    else if (trimmedLesson.length < 10) newErrors.lesson_learned = "Elaborate slightly more (at least 10 characters).";
    else if (trimmedLesson.length > 5000) newErrors.lesson_learned = "Lesson learned must be 5000 characters or fewer.";

    if (formData.github_link && formData.github_link.trim() !== '') {
      if (formData.github_link.trim().length > 500 || !isValidGithubRepoUrl(formData.github_link.trim())) {
        newErrors.github_link = "Only valid GitHub repository links are permitted.";
      }
    }

    setErrors(newErrors);
    return newErrors;
  };

  const handleNextStep = () => {
    if (currentStep === 1) {
      if (validateStep1()) setCurrentStep(2);
    } else if (currentStep === 2) {
      if (validateStep2()) setCurrentStep(3);
    }
  };

  const handlePrevStep = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => (prev - 1) as StepNumber);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submissionState !== 'idle' || isSubmittingRef.current) return;

    setSubmitError(null);

    if (!user) {
      setSubmitError("You must be signed in to bury a project in the cemetery.");
      return;
    }

    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      if (validationErrors.project_name || validationErrors.github_link) setCurrentStep(1);
      else if (validationErrors.cause_of_death || validationErrors.lived_for || validationErrors.tech_stack) setCurrentStep(2);
      else if (validationErrors.lesson_learned) setCurrentStep(3);
      return;
    }

    const submissionData: GraveFormData = {
      ...formData,
      cause_of_death: getEffectiveCause(),
    };

    // Start Burial Animation Sequence
    isSubmittingRef.current = true;
    setSubmissionState('burying');
    
    try {
      await submitGrave(
        submissionData, 
        user.uid, 
        userProfile?.username || undefined,
        userProfile?.photoURL || user.photoURL || undefined
      );

      // Anonymous analytics tracking
      trackGraveBuried(submissionData.cause_of_death, {
        tech_stack: submissionData.tech_stack,
        is_anonymous: submissionData.is_anonymous,
      });
      
      // Step 2: Transition to soul rising after grave descends (2.5s)
      scheduleTimer(() => {
        setSubmissionState('soul-rising');
        
        // Step 3: Transition to completion after soul rises (3.5s)
        scheduleTimer(() => {
          setSubmissionState('complete');
          
          // Step 4: Navigate away after reading completion message (2.5s)
          scheduleTimer(() => {
            navigate('/cemetery');
          }, 2500);
        }, 3500);
      }, 2500);

    } catch (error: any) {
      console.error('Failed to bury project', error);
      const msg = error?.message || "Failed to bury project. Please check connectivity or try again.";
      if (msg.includes("GitHub")) {
        setErrors(prev => ({ ...prev, github_link: msg }));
        setCurrentStep(1);
      } else {
        setSubmitError(msg);
      }
      isSubmittingRef.current = false;
      setSubmissionState('idle');
    }
  };

  const causeOptions = Object.values(CauseOfDeath).map(c => ({
    value: c,
    label: c
  }));

  // Preview Grave for calculation and animation
  const previewGrave: Grave = {
    ...formData,
    id: 'preview',
    created_at: new Date().toISOString(),
    user_name: userProfile?.username || 'You',
    user_avatar: userProfile?.photoURL || user?.photoURL || undefined
  };

  const currentScore = calculateGraveScore(previewGrave);
  const currentTier = getGraveTier(currentScore);
  const scoreBreakdown = calculateGraveScoreBreakdown(previewGrave);

  if (submissionState !== 'idle') {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center relative px-4">
        {/* Burying State: Card Descends */}
        {submissionState === 'burying' && (
          <div className="relative animate-grave-descend z-10 w-full max-w-md">
            <GraveCard grave={previewGrave} className="shadow-2xl opacity-90 scale-95" />
          </div>
        )}

        {/* Soul Rising State: Glowing Orb */}
        {submissionState === 'soul-rising' && (
          <div className="absolute z-20 flex flex-col items-center">
            <div className="w-5 h-5 rounded-full bg-[#c53030] shadow-[0_0_50px_15px_rgba(223,54,54,0.7)] animate-soul-rise" />
            <span className="mt-4 font-mono text-xs uppercase tracking-widest text-[#f87171] animate-pulse">
              Laying the repository to rest...
            </span>
          </div>
        )}

        {/* Complete State: Text Fade In */}
        {submissionState === 'complete' && (
          <div className="text-center space-y-4 animate-fade-in max-w-md">
            <div className="text-4xl select-none" role="img" aria-label="resting headstone">🪦</div>
            <h2 className="text-2xl sm:text-3xl font-serif text-zinc-200 tracking-wide">
              {formData.project_name || 'Project'} laid to rest.
            </h2>
            <p className="text-[#c53030] font-mono text-xs sm:text-sm uppercase tracking-widest">
              May its commits rest in peace.
            </p>
            <p className="text-zinc-500 font-mono text-xs">
              Returning to the cemetery...
            </p>
          </div>
        )}

        {/* Ground Line Visualization */}
        {submissionState === 'burying' && (
          <div className="absolute bottom-10 w-full h-px bg-zinc-800/80 shadow-[0_0_20px_rgba(0,0,0,1)] z-30" />
        )}
        
        <div className="absolute bottom-2 text-center w-full">
           {submissionState === 'burying' && (
             <p className="text-xs font-mono text-zinc-400 uppercase tracking-widest animate-pulse">
               Commencing final rites...
             </p>
           )}
        </div>
      </div>
    );
  }

  // Interactive Guided Burial Ceremony Form
  return (
    <div className="max-w-2xl mx-auto py-8 sm:py-12 opacity-0 animate-fade-in-up px-3 sm:px-6">
      {/* Ceremony Header */}
      <div className="mb-6 sm:mb-8 text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 font-mono text-xs uppercase tracking-widest">
          <span className="text-red-500">†</span> Final Burial Rites <span className="text-red-500">†</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold text-zinc-100 font-serif tracking-tight">
          Bury a Departed Project
        </h1>
        <p className="text-zinc-400 font-serif italic text-sm sm:text-base max-w-lg mx-auto">
          "Every abandoned repository started with a commit. Document what happened, keep the lesson, and move on."
        </p>
      </div>

      {/* Step Flow Navigation Tracker */}
      <div className="mb-6 bg-zinc-950/80 border border-zinc-800/90 rounded-2xl p-2.5 sm:p-3 shadow-xl backdrop-blur-md">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {/* Step 1 Tab */}
          <button
            type="button"
            onClick={() => setCurrentStep(1)}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 py-2 rounded-xl text-xs font-mono transition-all cursor-pointer ${
              currentStep === 1
                ? 'bg-[#c53030]/20 border border-[#c53030] text-white font-bold shadow-md'
                : currentStep > 1
                ? 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] shrink-0">
              {currentStep > 1 ? '✓' : '1'}
            </span>
            <span className="truncate">Identity</span>
          </button>

          {/* Step 2 Tab */}
          <button
            type="button"
            onClick={() => {
              if (validateStep1()) setCurrentStep(2);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 py-2 rounded-xl text-xs font-mono transition-all cursor-pointer ${
              currentStep === 2
                ? 'bg-[#c53030]/20 border border-[#c53030] text-white font-bold shadow-md'
                : currentStep > 2
                ? 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] shrink-0">
              {currentStep > 2 ? '✓' : '2'}
            </span>
            <span className="truncate">Autopsy</span>
          </button>

          {/* Step 3 Tab */}
          <button
            type="button"
            onClick={() => {
              if (validateStep1() && validateStep2()) setCurrentStep(3);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-1.5 sm:gap-2 px-2 py-2 rounded-xl text-xs font-mono transition-all cursor-pointer ${
              currentStep === 3
                ? 'bg-[#c53030]/20 border border-[#c53030] text-white font-bold shadow-md'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] shrink-0">
              3
            </span>
            <span className="truncate">Epitaph</span>
          </button>
        </div>
      </div>

      {/* Main Burial Form */}
      <form onSubmit={handleSubmit} className="space-y-6 bg-zinc-950/70 p-5 sm:p-8 rounded-2xl border border-zinc-800/80 shadow-2xl backdrop-blur-sm relative">
        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-950/40 border border-red-800/70 text-red-200 text-xs font-mono"
          >
            <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}
        
        {/* STEP 1: PROJECT IDENTITY */}
        {currentStep === 1 && (
          <motion.div 
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-5"
          >
            <div className="border-b border-zinc-800/80 pb-3 mb-4">
              <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-semibold">
                Step 1 of 3
              </span>
              <h2 className="text-xl font-bold font-serif text-white tracking-wide">
                Project Identity & Repository
              </h2>
              <p className="text-xs text-zinc-400 font-mono">
                Name your creation and connect its GitHub archive if available.
              </p>
            </div>

            <Input 
              id="project_name"
              label="NAME OF THE DEPARTED *"
              placeholder="e.g. InvoiceKit, HabitTracker, PixelNotes"
              value={formData.project_name}
              onChange={e => {
                setFormData({ ...formData, project_name: e.target.value });
                if (errors.project_name) setErrors(prev => ({ ...prev, project_name: undefined }));
              }}
              error={errors.project_name}
              maxLength={100}
              autoFocus
            />

            <div className="space-y-2">
              <Input 
                id="github_link"
                label="GITHUB REPOSITORY (OPTIONAL, +75 GRAVESCORE BONUS)"
                placeholder="https://github.com/username/repository"
                value={formData.github_link}
                onChange={e => {
                  setFormData({ ...formData, github_link: e.target.value });
                  if (errors.github_link) setErrors(prev => ({ ...prev, github_link: undefined }));
                }}
                error={errors.github_link}
                type="url"
              />
              <GithubRepoPicker 
                selectedUrl={formData.github_link}
                onSelectRepo={(url, name, language) => {
                  setFormData(prev => ({
                    ...prev,
                    github_link: url,
                    project_name: prev.project_name || name,
                    tech_stack: prev.tech_stack || (language || '')
                  }));
                  if (errors.github_link) {
                    setErrors(prev => ({ ...prev, github_link: undefined }));
                  }
                  if (errors.project_name) {
                    setErrors(prev => ({ ...prev, project_name: undefined }));
                  }
                }}
              />
            </div>

            <div className="pt-2">
              <label
                htmlFor="is_anonymous"
                className="inline-flex items-center gap-3 cursor-pointer group select-none min-h-[44px]"
              >
                <input
                  type="checkbox"
                  id="is_anonymous"
                  checked={formData.is_anonymous}
                  onChange={e => setFormData({ ...formData, is_anonymous: e.target.checked })}
                  className="sr-only peer"
                />
                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-all duration-200 peer-focus-visible:ring-2 peer-focus-visible:ring-[#c53030]/60 ${
                    formData.is_anonymous
                      ? 'bg-[#c53030] border-[#c53030] text-white shadow-[0_0_10px_rgba(197,48,48,0.4)]'
                      : 'bg-zinc-900 border-zinc-700 group-hover:border-zinc-500'
                  }`}
                >
                  {formData.is_anonymous && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </span>
                <span className="text-xs font-mono text-zinc-300 uppercase tracking-wide group-hover:text-white transition-colors">
                  Bury in an unmarked grave (Anonymous / hide author)
                </span>
              </label>
            </div>

            <div className="pt-4 flex justify-end">
              <Button
                type="button"
                onClick={handleNextStep}
                className="min-h-[44px] px-6 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white font-mono text-xs uppercase tracking-wider font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-all"
              >
                <span>Proceed to Autopsy</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* STEP 2: AUTOPSY */}
        {currentStep === 2 && (
          <motion.div 
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-5"
          >
            <div className="border-b border-zinc-800/80 pb-3 mb-4">
              <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-semibold">
                Step 2 of 3
              </span>
              <h2 className="text-xl font-bold font-serif text-white tracking-wide">
                The Autopsy & Demise
              </h2>
              <p className="text-xs text-zinc-400 font-mono">
                Diagnose what halted development, how long it fought, and what stack powered it.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Select 
                id="cause_of_death"
                label="CAUSE OF DEATH *"
                options={causeOptions}
                value={selectedCause}
                onChange={e => {
                  const val = e.target.value;
                  setSelectedCause(val);
                  setFormData(prev => ({
                    ...prev,
                    cause_of_death: val === CauseOfDeath.OTHER ? customCause : val
                  }));
                  if (errors.cause_of_death) {
                    setErrors(prev => ({ ...prev, cause_of_death: undefined }));
                  }
                }}
                error={selectedCause !== CauseOfDeath.OTHER ? errors.cause_of_death : undefined}
              />
              <Input 
                id="lived_for"
                label="LIFESPAN DURATION"
                placeholder="e.g. 3 months, 2 weekends, 1 hackathon"
                value={formData.lived_for}
                onChange={e => {
                  setFormData({ ...formData, lived_for: e.target.value });
                  if (errors.lived_for) setErrors(prev => ({ ...prev, lived_for: undefined }));
                }}
                error={errors.lived_for}
                maxLength={100}
              />
            </div>

            {selectedCause === CauseOfDeath.OTHER && (
              <Input
                id="custom_cause_of_death"
                label="CUSTOM CAUSE OF DEATH *"
                placeholder="e.g. API deprecated overnight, Ran out of runway"
                value={customCause}
                onChange={e => {
                  const val = e.target.value;
                  setCustomCause(val);
                  setFormData(prev => ({ ...prev, cause_of_death: val }));
                  if (errors.cause_of_death) {
                    setErrors(prev => ({ ...prev, cause_of_death: undefined }));
                  }
                }}
                error={errors.cause_of_death}
                maxLength={80}
              />
            )}

            <Input 
              id="tech_stack"
              label="TECHNOLOGY STACK (COMMA-SEPARATED)"
              placeholder="e.g. React, Next.js, Rust, Firebase, PostgreSQL, Tailwind"
              value={formData.tech_stack}
              onChange={e => {
                setFormData({ ...formData, tech_stack: e.target.value });
                if (errors.tech_stack) setErrors(prev => ({ ...prev, tech_stack: undefined }));
              }}
              error={errors.tech_stack}
              maxLength={300}
            />

            <div className="pt-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <Button
                type="button"
                onClick={handlePrevStep}
                variant="outline"
                className="min-h-[44px] px-5 py-2.5 border-zinc-800 bg-zinc-900 text-zinc-300 font-mono text-xs uppercase tracking-wider rounded-xl flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Identity</span>
              </Button>

              <Button
                type="button"
                onClick={handleNextStep}
                className="min-h-[44px] px-6 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white font-mono text-xs uppercase tracking-wider font-bold rounded-xl flex items-center gap-2 cursor-pointer transition-all"
              >
                <span>Proceed to Epitaph</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </motion.div>
        )}

        {/* STEP 3: EPITAPH & FINAL RITES */}
        {currentStep === 3 && (
          <motion.div 
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="space-y-6"
          >
            <div className="border-b border-zinc-800/80 pb-3 mb-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-red-400 font-semibold">
                Step 3 of 3
              </span>
              <h2 className="text-xl font-bold font-serif text-white tracking-wide">
                Epitaph & Final Tombstone Preview
              </h2>
              <p className="text-xs text-zinc-400 font-mono">
                Write down what actually happened—the architecture trap, the burnout, or what you'd do differently next time.
              </p>
            </div>

            {/* Lesson Learned Field */}
            <div className="space-y-2">
              <label htmlFor="lesson_learned" className="block text-xs font-mono tracking-widest uppercase text-zinc-300">
                THE LESSON LEARNED & EPITAPH *
              </label>

              <Textarea 
                id="lesson_learned"
                placeholder="e.g. Spent three weeks building custom auth and billing before talking to a single user. Next time: ship the core loop in a weekend and validate first."
                value={formData.lesson_learned}
                onChange={e => {
                  setFormData({ ...formData, lesson_learned: e.target.value });
                  if (errors.lesson_learned) setErrors(prev => ({ ...prev, lesson_learned: undefined }));
                }}
                error={errors.lesson_learned}
                maxLength={5000}
                rows={4}
              />
              <p className="text-[11px] font-mono text-zinc-500">
                Share what broke, what took too long, or what you would do differently next time.
              </p>
            </div>

            {/* Interactive Tombstone Tier Preview */}
            <div className="bg-black/50 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-2xl" role="img" aria-label="Tombstone tier icon">{currentTier.icon}</span>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Tombstone Tier</span>
                    <h3 className={`text-base font-serif font-bold ${currentTier.textColor}`}>
                      {currentTier.name}
                    </h3>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Estimated Score</span>
                  <div className="text-lg font-mono font-bold text-red-400">
                    {currentScore} pts
                  </div>
                </div>
              </div>

              <p className="text-xs font-mono text-zinc-400 italic">
                {currentTier.description}
              </p>

              {/* Score Breakdown Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono pt-1">
                <div className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800/80 flex flex-col">
                  <span className="text-zinc-500 uppercase text-[9px]">Completeness</span>
                  <span className="text-zinc-200 font-bold">+{scoreBreakdown.completenessBonus} pts</span>
                </div>
                <div className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800/80 flex flex-col">
                  <span className="text-zinc-500 uppercase text-[9px]">Open Source</span>
                  <span className={formData.github_link ? "text-emerald-400 font-bold" : "text-zinc-500 font-bold"}>
                    +{scoreBreakdown.openSourceArchive} pts
                  </span>
                </div>
                <div className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800/80 flex flex-col">
                  <span className="text-zinc-500 uppercase text-[9px]">Tech Stack</span>
                  <span className="text-zinc-200 font-bold">+{scoreBreakdown.techComplexity} pts</span>
                </div>
                <div className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800/80 flex flex-col">
                  <span className="text-zinc-500 uppercase text-[9px]">Lifespan</span>
                  <span className="text-zinc-200 font-bold">+{scoreBreakdown.lifespanEndurance} pts</span>
                </div>
              </div>
            </div>

            {/* Interactive Live Mini Tombstone Card Preview */}
            <div className="space-y-2">
              <span className="block text-[11px] font-mono uppercase tracking-widest text-zinc-400 text-center">
                Interactive Tombstone Inscription Preview
              </span>
              <div className="transform scale-[0.98] transition-transform">
                <GraveCard grave={previewGrave} className="shadow-2xl border-[#c53030]/30" />
              </div>
            </div>

            {/* Navigation and Final Lay to Rest Button */}
            <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <Button
                type="button"
                onClick={handlePrevStep}
                variant="outline"
                className="min-h-[44px] px-5 py-2.5 border-zinc-800 bg-zinc-900 text-zinc-300 font-mono text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Autopsy</span>
              </Button>

              <Button 
                type="submit" 
                variant="danger"
                className="min-h-[44px] px-8 py-3 text-xs uppercase tracking-widest font-mono font-bold bg-[#c53030] hover:bg-[#b02727] text-white border border-red-500 hover:border-red-400 shadow-[0_0_25px_rgba(197,48,48,0.5)] hover:shadow-[0_0_35px_rgba(197,48,48,0.7)] transition-all cursor-pointer flex items-center justify-center gap-2"
                isLoading={submissionState !== 'idle'}
              >
                <span>Lay It to Rest (Bury Project)</span>
              </Button>
            </div>
          </motion.div>
        )}
      </form>
      
      <div className="text-center mt-6">
        <button 
          type="button" 
          onClick={() => navigate('/cemetery')} 
          className="min-h-[44px] px-3 py-2 text-xs font-mono text-zinc-400 hover:text-white transition-colors uppercase tracking-widest border-b border-transparent hover:border-zinc-500 cursor-pointer"
        >
          [ Cancel and Return to Cemetery ]
        </button>
      </div>
    </div>
  );
};
