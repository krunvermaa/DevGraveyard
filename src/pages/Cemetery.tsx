import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CauseOfDeath, Grave } from '../types';
import { getGraves } from '../services/graveService';
import { GraveCard } from '../components/GraveCard';
import { GraveModal } from '../components/GraveModal';
import { CemeteryReels } from '../components/CemeteryReels';
import { Button } from '../components/ui/Button';
import { motion, AnimatePresence } from 'motion/react';
import { Film, LayoutGrid, Loader2, Search } from 'lucide-react';

type ViewMode = 'reels' | 'grid';
type SortMode = 'latest' | 'respects';

export const Cemetery: React.FC = () => {
  const [graves, setGraves] = useState<Grave[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGrave, setSelectedGrave] = useState<Grave | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCause, setSelectedCause] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortMode>('latest');
  const [viewMode, setViewMode] = useState<ViewMode>('reels');

  const navigate = useNavigate();
  const [developerSearch, setDeveloperSearch] = useState('');

  const handleDeveloperSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (developerSearch.trim()) {
      navigate(`/user/${developerSearch.trim()}`);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const data = await getGraves();
        setGraves(data);
      } catch (error) {
        console.error("Failed to fetch graves", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const handleGraveUpdate = useCallback((updatedGrave: Grave) => {
    setGraves(prev => prev.map(g => (g.id === updatedGrave.id ? updatedGrave : g)));
  }, []);

  const filteredGraves = useMemo(() => {
    const lowerQuery = searchQuery.trim().toLowerCase();

    const filtered = graves.filter(grave => {
      const matchesCause =
        selectedCause === 'ALL' || grave.cause_of_death === selectedCause;

      if (!matchesCause) return false;
      if (!lowerQuery) return true;

      return (
        grave.project_name.toLowerCase().includes(lowerQuery) ||
        (grave.tech_stack && grave.tech_stack.toLowerCase().includes(lowerQuery)) ||
        (grave.user_name && grave.user_name.toLowerCase().includes(lowerQuery))
      );
    });

    if (sortBy === 'respects') {
      return [...filtered].sort((a, b) => (b.respects || 0) - (a.respects || 0));
    }
    return filtered;
  }, [graves, searchQuery, selectedCause, sortBy]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.6 }}
      className={`${viewMode === 'reels' ? 'space-y-4 mb-6' : 'space-y-10 md:space-y-12 mb-24'} max-w-6xl mx-auto px-4 sm:px-6 lg:px-8`}
    >
      {/* Detail Modal */}
      <AnimatePresence>
        {selectedGrave && (
          <GraveModal 
            grave={selectedGrave} 
            onClose={() => setSelectedGrave(null)} 
          />
        )}
      </AnimatePresence>

      {/* Heading & View Switcher */}
      <div className={`flex flex-col sm:flex-row items-center justify-between gap-4 ${viewMode === 'reels' ? 'pt-1' : 'pt-4'}`}>
        <div className="text-center sm:text-left">
          <h1 className={`${viewMode === 'reels' ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl md:text-5xl'} font-bold font-serif text-white tracking-widest uppercase drop-shadow-[0_0_15px_rgba(255,255,255,0.2)]`}>
            The Cemetery
          </h1>
        </div>

        {/* Prominent Reels / Grid View Switcher */}
        <div className="inline-flex items-center p-1 rounded-xl bg-zinc-950/90 border border-zinc-800 shadow-lg">
          <button
            type="button"
            onClick={() => setViewMode('reels')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === 'reels'
                ? 'bg-[#c53030] text-white shadow-[0_0_15px_rgba(197,48,48,0.4)]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Reels</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-[#c53030] text-white shadow-[0_0_15px_rgba(197,48,48,0.4)]'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Search, Filter & Controls */}
      <section>
        <div className={`flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 ${viewMode === 'reels' ? 'mb-4' : 'mb-10 pb-2'}`}>
          <div className="flex-1 w-full lg:max-w-md relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-[#c53030]/60" />
            </div>
            <input
              type="text"
              placeholder="Search graves by title, tech stack, or username..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="block w-full pl-9 pr-3 py-2.5 border border-[#c53030]/20 rounded-xl leading-5 bg-surface/90 text-zinc-300 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#c53030]/50 focus:border-[#c53030]/50 text-sm transition-all"
            />
          </div>
          
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Cause of Death Filter */}
            <select
              aria-label="Filter by cause of death"
              value={selectedCause}
              onChange={(e) => setSelectedCause(e.target.value)}
              className="px-3 py-2 border border-zinc-800 rounded-lg text-xs font-mono bg-black/60 text-zinc-300 focus:outline-none focus:border-[#c53030]/50 cursor-pointer"
            >
              <option value="ALL">All Causes</option>
              {Object.values(CauseOfDeath).map((cause) => (
                <option key={cause} value={cause}>
                  {cause}
                </option>
              ))}
            </select>

            {/* Sort */}
            <select
              aria-label="Sort graves"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              className="px-3 py-2 border border-zinc-800 rounded-lg text-xs font-mono bg-black/60 text-zinc-300 focus:outline-none focus:border-[#c53030]/50 cursor-pointer"
            >
              <option value="latest">Latest</option>
              <option value="respects">Most Respected</option>
            </select>

            <form onSubmit={handleDeveloperSearch} className="relative flex-1 sm:flex-initial">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-3.5 w-3.5 text-zinc-500" />
              </div>
              <input
                type="text"
                placeholder="Find developer..."
                value={developerSearch}
                onChange={(e) => setDeveloperSearch(e.target.value)}
                className="block w-full sm:w-40 pl-8 pr-3 py-2 border border-zinc-800 rounded-lg text-xs bg-black/60 text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-[#c53030]/50 transition-all"
              />
            </form>

            <span className="text-xs font-mono text-zinc-400 border border-zinc-800 px-3 py-2 rounded-lg transition-colors hover:text-zinc-300 hover:border-zinc-700 cursor-default bg-surface/90 shrink-0">
              {loading ? '...' : filteredGraves.length} GRAVES
            </span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-12 h-12 text-[#c53030] animate-spin opacity-50" />
          </div>
        ) : filteredGraves.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center justify-center py-24 bg-surface/60 border border-[#c53030]/20 rounded-xl shadow-[0_0_30px_rgba(223,54,54,0.05)]"
          >
            <p className="text-zinc-400 mb-6 font-mono text-sm">
              {searchQuery || selectedCause !== 'ALL'
                ? "No matching graves found."
                : "The cemetery is quiet. Too quiet."}
            </p>
            {!searchQuery && selectedCause === 'ALL' && (
              <Link to="/submit">
                <Button variant="secondary" className="border-[#c53030]/30 text-[#c53030] hover:bg-[#c53030]/10">Dig the first grave</Button>
              </Link>
            )}
          </motion.div>
        ) : viewMode === 'reels' ? (
          <CemeteryReels
            graves={filteredGraves}
            onOpenGrave={(grave) => setSelectedGrave(grave)}
            onGraveUpdate={handleGraveUpdate}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-28 md:gap-y-36 mt-8">
            {filteredGraves.map((grave, index) => (
              <div 
                key={grave.id} 
                className="group relative hover:z-50 transition-all duration-300 animate-fade-in-up"
                style={{
                  animationDelay: `${Math.min((index % 6) * 0.06, 0.36)}s`,
                  animationFillMode: 'both'
                }}
              >
                <GraveCard 
                  grave={grave} 
                  index={index} 
                  onClick={() => setSelectedGrave(grave)}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
};
