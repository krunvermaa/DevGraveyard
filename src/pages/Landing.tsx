import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import {
  PlusCircle,
  Search,
  Ghost,
  Trophy,
  Share2,
  ArrowRight,
  ChevronDown,
  Flame,
  Film,
  MessageSquare,
  Terminal
} from 'lucide-react';
import { Grave } from '../types';
import { getGraves } from '../services/graveService';
import { GraveCard } from '../components/grave/GraveCard';
import { GraveModal } from '../components/modals/GraveModal';
import { useAuth } from '../contexts/AuthContext';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQS: FaqItem[] = [
  {
    question: "What kind of projects belong in the Dev Graveyard?",
    answer: "Any project you started and eventually shelved, archived, or rewrote. A 48-hour hackathon build, a weekend experiment with a new language, a side project that ran out of steam, or an open-source library you no longer maintain. If you wrote code and stopped, you can bury it here."
  },
  {
    question: "Do I have to connect my GitHub account or make my code public?",
    answer: "No. GitHub sign-in and repo linking are completely optional. Linking a public repository pulls basic metadata and awards the Open Source Sanctity bonus, or you can enter everything manually and leave the repo link blank."
  },
  {
    question: "Can I bury a project anonymously?",
    answer: "Yes. Toggle Unmarked Grave during submission. Your post-mortem, cause of death, and lessons learned remain public for other developers to read, while your username and avatar stay hidden."
  },
  {
    question: "How does GraveScore calculate tombstone tiers?",
    answer: "GraveScore weighs the depth of your written post-mortem, community respects and eulogies, project lifespan, open-source status, and stack complexity. Scores map to four tiers: Humble Headstone, Venerable Crypt, Monument of the Slain, and Mythic Mausoleum."
  },
  {
    question: "What does 'Press F to Pay Respects' do?",
    answer: "Pressing F increments the memorial counter, triggers rising embers on the headstone, and acknowledges the late nights put into the build. Long-pressing reveals the developers who paid their respects."
  },
  {
    question: "Is Dev Graveyard free to use?",
    answer: "Yes, completely free and open source. Built by developers for developers to share honest post-mortems without pitch-deck spin."
  }
];

// Fallback curated sample graves if database is empty or loading
const SAMPLE_SHOWCASE_GRAVES: Grave[] = [
  {
    id: 'sample-clipsync-daemon',
    project_name: 'ClipSync Daemon',
    user_id: 'sample-user-1',
    user_name: 'm_kessler',
    user_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
    created_at: '2025-04-12T00:00:00.000Z',
    lived_for: '6 months',
    cause_of_death: 'OS Permission Hell & Scope Creep',
    tech_stack: 'Rust, Tauri, SQLite, WebSockets',
    lesson_learned: 'Tried to build cross-platform clipboard sync with end-to-end encryption before checking if anyone wanted it over AirDrop. Spent four months fighting macOS accessibility permissions and never shipped v1.',
    respects: 42,
    rips: ['alice_dev', 'kernel_panic', 'syntax_error'],
    eulogies: [
      {
        id: 'e1',
        text: 'macOS Accessibility entitlements claim another good weekend daemon. Press F.',
        user_name: 'alice_dev',
        user_id: 'alice-uid',
        created_at: '2025-05-01T12:00:00.000Z'
      }
    ],
    github_link: 'https://github.com',
    is_anonymous: false
  },
  {
    id: 'sample-rust-game-engine',
    project_name: 'VoxelForge Engine',
    user_id: 'sample-user-2',
    user_name: 'byte_sorcerer',
    user_avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100&auto=format&fit=crop&q=80',
    created_at: '2024-11-20T00:00:00.000Z',
    lived_for: '1.5 years',
    cause_of_death: 'Engine Rewrite Rabbit Hole',
    tech_stack: 'Rust, WGPU, ECS, WGSL shaders',
    lesson_learned: 'I spent 18 months writing an entity component system from scratch instead of making an actual game. If you want to build games, use an existing engine. If you want to build engines, accept that games won\'t emerge.',
    respects: 89,
    rips: ['game_dev_veteran', 'zero_cost', 'borrow_checker'],
    eulogies: [
      {
        id: 'e2',
        text: 'Pressing F with deep respect. Every Rust programmer must traverse this rite of passage.',
        user_name: 'zero_cost',
        user_id: 'zero-uid',
        created_at: '2024-12-05T14:30:00.000Z'
      }
    ],
    github_link: 'https://github.com',
    is_anonymous: false
  },
  {
    id: 'sample-coffeeshop-app',
    project_name: 'BrewPeer Local',
    user_id: 'sample-user-3',
    user_name: 'caffeine_overflow',
    user_avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=100&auto=format&fit=crop&q=80',
    created_at: '2025-08-01T00:00:00.000Z',
    lived_for: '3 months',
    cause_of_death: 'Market Fit Missing',
    tech_stack: 'React Native, Supabase, Tailwind, Stripe',
    lesson_learned: 'Coffee drinkers do not want to download a separate mobile app for a 50 cent discount on cold brew. Talk to your target customers in the real world before writing 10,000 lines of mobile UI.',
    respects: 31,
    rips: ['barista_coder', 'product_lead'],
    eulogies: [
      {
        id: 'e3',
        text: 'The UI was silky smooth though. RIP BrewPeer.',
        user_name: 'barista_coder',
        user_id: 'barista-uid',
        created_at: '2025-08-15T09:12:00.000Z'
      }
    ],
    github_link: '',
    is_anonymous: false
  }
];

export const Landing: React.FC = () => {
  const { user } = useAuth();
  const [graves, setGraves] = useState<Grave[]>(SAMPLE_SHOWCASE_GRAVES);
  const [selectedGrave, setSelectedGrave] = useState<Grave | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  useEffect(() => {
    getGraves().then(data => {
      if (data && data.length > 0) {
        setGraves(data.slice(0, 6));
      }
    }).catch(() => {
      // Retain sample showcase graves on error
    });
  }, []);

  const toggleFaq = (index: number) => {
    setOpenFaq(prev => prev === index ? null : index);
  };

  return (
    <div className="space-y-20 md:space-y-28 max-w-6xl mx-auto mb-24 px-4 sm:px-6 lg:px-8 animate-fade-in">
      {/* Detail Modal for Previewing Sample Graves */}
      {selectedGrave && (
        <GraveModal 
          grave={selectedGrave} 
          onClose={() => setSelectedGrave(null)} 
        />
      )}

      {/* Hero Section */}
      <section className="flex flex-col items-center justify-center text-center pt-8 md:pt-16 pb-6 space-y-7 relative">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 sm:w-[480px] h-40 bg-[#c53030]/12 blur-[95px] pointer-events-none rounded-full" />

        <div className="inline-flex items-center gap-2 px-3 py-1 rounded border border-zinc-800 bg-zinc-950/90 text-[11px] font-mono text-zinc-400 tracking-wide">
          <Terminal className="w-3.5 h-3.5 text-[#c53030]" />
          <span>~/projects — git log --abandoned</span>
        </div>

        <div className="space-y-4 max-w-3xl relative z-10">
          <h1 className="font-bold tracking-tighter font-mono drop-shadow-[0_0_20px_rgba(205,32,32,0.55)] leading-tight text-5xl sm:text-6xl md:text-7xl lg:text-8xl text-[#dc2626]">
            Dev Graveyard
          </h1>

          <p className="text-base sm:text-lg md:text-2xl text-zinc-200 leading-relaxed font-serif italic max-w-2xl mx-auto">
            "Where abandoned side projects, forgotten repositories, and dead code rest in peace."
          </p>

          <p className="text-xs sm:text-sm md:text-base text-zinc-400 max-w-2xl mx-auto font-sans leading-relaxed pt-1">
            Every engineer has a folder full of half built CLIs, weekend SaaS experiments, custom game engines, and branches untouched since years. Give them a proper headstone, write down what actually killed the build, and share the post mortem with developers who have been there.
          </p>
        </div>

        {/* Primary CTAs */}
        <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link to="/cemetery">
            <Button className="h-11 px-7 text-xs sm:text-sm font-mono uppercase tracking-widest border border-[#c53030] bg-[#c53030] text-white hover:bg-[#b02727] hover:border-[#b02727] shadow-[0_0_25px_rgba(197,48,48,0.4)] hover:shadow-[0_0_35px_rgba(197,48,48,0.65)] transition-all cursor-pointer rounded-xl flex items-center gap-2">
              <Search className="w-4 h-4" />
              <span>Explore Cemetery</span>
            </Button>
          </Link>

          <Link to={user ? "/submit" : "/login"}>
            <Button variant="secondary" className="h-11 px-6 text-xs sm:text-sm font-mono uppercase tracking-widest border border-zinc-700 bg-surface text-zinc-100 hover:text-white hover:bg-zinc-800 hover:border-[#c53030]/70 transition-all cursor-pointer rounded-xl flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-[#c53030]" />
              <span>Bury a Project</span>
            </Button>
          </Link>

          <Link to="/confessions">
            <Button variant="secondary" className="h-11 px-5 text-xs sm:text-sm font-mono uppercase tracking-widest border border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-all cursor-pointer rounded-xl flex items-center gap-2">
              <Ghost className="w-4 h-4 text-[#c53030]" />
              <span>Confessions</span>
            </Button>
          </Link>

          <Link to="/leaderboard">
            <Button variant="secondary" className="h-11 px-5 text-xs sm:text-sm font-mono uppercase tracking-widest border border-zinc-800 bg-black/50 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-all cursor-pointer rounded-xl flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#c53030]" />
              <span>The Pantheon</span>
            </Button>
          </Link>
        </div>

        {/* Grounded Principles Strip */}
        <div className="pt-6 grid grid-cols-3 gap-4 sm:gap-10 text-center font-mono border-t border-zinc-900/80 w-full max-w-xl">
          <div>
            <div className="text-sm sm:text-base font-bold text-zinc-200">Post-Mortems</div>
            <div className="text-[10px] sm:text-xs text-zinc-500 uppercase mt-0.5">Written by humans</div>
          </div>
          <div>
            <div className="text-sm sm:text-base font-bold text-[#c53030]">Press F</div>
            <div className="text-[10px] sm:text-xs text-zinc-500 uppercase mt-0.5">Peer respects</div>
          </div>
          <div>
            <div className="text-sm sm:text-base font-bold text-zinc-200">Unmarked</div>
            <div className="text-[10px] sm:text-xs text-zinc-500 uppercase mt-0.5">Anonymous option</div>
          </div>
        </div>
      </section>

      {/* Curated Showcase / Sample Graves Section */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-zinc-900 pb-4">
          <div>
            <span className="font-mono text-xs uppercase tracking-widest text-[#c53030]">From the Grounds</span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white font-mono">Recent Burials</h2>
            <p className="text-xs sm:text-sm text-zinc-400">Click any headstone to read the full post-mortem, stack, and community eulogies.</p>
          </div>
          <Link
            to="/cemetery"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-[#c53030] hover:text-[#ef4444] shrink-0"
          >
            <span>Browse Full Cemetery ({graves.length > 0 ? `${graves.length}+` : 'All'})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {graves.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-28 md:gap-y-36 pt-4 pb-12">
            {graves.map(grave => (
              <GraveCard 
                key={grave.id} 
                grave={grave} 
                onClick={() => setSelectedGrave(grave)} 
              />
            ))}
          </div>
        ) : (
          <div className="p-12 text-center border border-zinc-800/60 rounded-xl bg-surface/40 space-y-3">
            <span className="text-3xl" role="img" aria-label="grave">🪦</span>
            <p className="text-zinc-400 font-mono text-sm">The cemetery ground awaits your fallen builds.</p>
            <Link to="/submit">
              <Button className="mt-2 text-xs font-mono uppercase bg-[#c53030] hover:bg-[#b02727]">
                Be the first to bury a project
              </Button>
            </Link>
          </div>
        )}
      </section>

      {/* Feature Highlights Grid */}
      <section className="space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="font-mono text-xs uppercase tracking-widest text-[#c53030]">How It Works</span>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-white font-mono">
            Built for Real Engineering Post-Mortems
          </h2>
          <p className="text-sm text-zinc-400 font-sans">
            No hype, no pitch decks. Just honest write-ups of what broke, what stalled, and what you learned.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Feature 1: Cemetery SCROLL & Grid */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <Film className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">Cemetery SCROLL & Grid</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                Flip through fallen projects one headstone at a time in full-screen SCROLL mode, or switch to the full cemetery grid to filter by cause of death and tech stack.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              Swipe or filter the grounds
            </div>
          </div>

          {/* Feature 2: Community Discussions & Eulogies */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">Eulogies & Grave Discussions</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                Leave a eulogy on any tombstone, compare notes on the same architectural traps, and talk with other builders who hit the exact same wall.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              Comment threads on every grave
            </div>
          </div>

          {/* Feature 3: Press F */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <Flame className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">Press 'F' to Pay Respects</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                Light an ember for the late nights, discarded schemas, and weekend sprints poured into a repo before it was archived.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              Real-time tribute counter
            </div>
          </div>

          {/* Feature 4: GraveScore & Pantheon */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <Trophy className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">GraveScore & The Pantheon</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                Graves rank from <span className="text-zinc-200">Humble Headstone</span> to <span className="text-amber-400">Mythic Mausoleum</span> based on lesson depth, lifespan, open-source links, and peer eulogies.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              Top 50 monuments leaderboard
            </div>
          </div>

          {/* Feature 5: Anonymous Confessions */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <Ghost className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">Anonymous Confessions</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                A no-names-attached confession wall for things you cannot put in a commit message: dropping prod tables on a Friday or running Kubernetes for 12 users.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              Zero user IDs stored
            </div>
          </div>

          {/* Feature 6: Shareable Tombstone Cards */}
          <div className="p-6 rounded-xl border border-zinc-800 bg-surface/60 backdrop-blur-sm space-y-3 hover:border-[#c53030]/60 transition-all flex flex-col justify-between">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-[#c53030]/10 border border-[#c53030]/30 flex items-center justify-center text-[#c53030]">
                <Share2 className="w-5 h-5" />
              </div>
              <h3 className="font-mono text-lg font-semibold text-white">Tombstone Share Cards</h3>
              <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
                Export a high-res headstone image with a QR link to post on X, LinkedIn, or your archived GitHub README.
              </p>
            </div>
            <div className="pt-4 border-t border-zinc-900 text-[11px] font-mono text-zinc-500">
              PNG export & QR codes
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="space-y-6 max-w-3xl mx-auto">
        <div className="text-center space-y-2">
          <span className="font-mono text-xs uppercase tracking-widest text-[#c53030]">FAQ</span>
          <h2 className="text-2xl sm:text-3xl font-bold text-white font-mono">Common Questions</h2>
        </div>

        <div className="space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={idx}
                className="border border-zinc-800/80 rounded-xl bg-zinc-950/40 overflow-hidden transition-colors"
              >
                <button
                  onClick={() => toggleFaq(idx)}
                  className="w-full p-4 sm:p-5 flex items-center justify-between gap-4 text-left font-mono text-xs sm:text-sm text-zinc-200 hover:text-white cursor-pointer"
                >
                  <span className="font-semibold">{faq.question}</span>
                  <ChevronDown className={`w-4 h-4 text-zinc-400 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180 text-[#c53030]' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed border-t border-zinc-900 pt-3">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Final Call to Action */}
      <section className="p-8 sm:p-12 rounded-2xl border border-zinc-800 bg-gradient-to-b from-zinc-950 to-zinc-900/60 text-center space-y-6 relative overflow-hidden">
        <div className="max-w-xl mx-auto space-y-3">
          <span className="text-3xl" role="img" aria-label="grave">🪦</span>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold font-mono text-white tracking-tight">
            Got a repo collecting dust in ~/Projects?
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 font-sans leading-relaxed">
            Take two minutes to write its epitaph. Archive the repo, share what you learned, and clear mental space for the next build.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link to={user ? "/submit" : "/login"}>
            <Button className="h-11 px-8 text-xs sm:text-sm font-mono uppercase tracking-widest bg-[#c53030] hover:bg-[#b02727] text-white cursor-pointer rounded-xl shadow-lg">
              {user ? "Begin Burial Ritual" : "Enter the Graveyard"}
            </Button>
          </Link>
          <Link to="/cemetery">
            <Button variant="secondary" className="h-11 px-6 text-xs sm:text-sm font-mono uppercase tracking-widest border-zinc-700 hover:border-zinc-500 cursor-pointer rounded-xl">
              Explore the Cemetery
            </Button>
          </Link>
        </div>
      </section>
    </div>
  );
};
