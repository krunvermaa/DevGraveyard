import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Loader2,
  MessageSquare,
  Shield,
  Skull,
  ThumbsUp,
  User as UserIcon,
} from 'lucide-react';
import { Grave } from '../types';
import { getGrave } from '../services/graveService';
import { CommunityDiscussions } from '../components/social/CommunityDiscussions';

export const GraveDiscussions: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [grave, setGrave] = useState<Grave | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'newest' | 'helpful'>('newest');

  useEffect(() => {
    let active = true;
    const loadGrave = async () => {
      if (!id) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const fetched = await getGrave(id);
      if (active) {
        setGrave(fetched);
        setLoading(false);
      }
    };
    loadGrave();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!grave) return;
    const previousTitle = document.title;
    document.title = `${grave.project_name} — Post-Mortem Discussions | CEMETERY`;
    return () => {
      document.title = previousTitle;
    };
  }, [grave]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="w-10 h-10 text-[#c53030] animate-spin" />
        <p className="text-xs font-mono uppercase tracking-widest text-zinc-400">
          Opening post-mortem threads...
        </p>
      </div>
    );
  }

  if (!grave) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4 space-y-4">
        <div className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400">
          <Skull className="w-8 h-8" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-100">
            Memorial Not Found
          </h1>
          <p className="text-sm text-zinc-400 max-w-md">
            This grave may have been removed or the link is no longer valid.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/cemetery')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-mono text-zinc-200 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Cemetery</span>
        </button>
      </div>
    );
  }

  const techTags = grave.tech_stack
    ? grave.tech_stack
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
      {/* Top Navigation */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/grave/${grave.id}`}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-200 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#c53030]" />
            <span>Back to Memorial</span>
          </Link>

          <Link
            to="/cemetery"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800/80 text-xs font-mono text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <span>Cemetery</span>
          </Link>
        </div>

        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#c53030]/15 border border-[#c53030]/30 text-[11px] font-mono uppercase tracking-wider text-red-300">
          <MessageSquare className="w-3 h-3" />
          <span>Post-Mortem Discussions</span>
        </span>
      </nav>

      {/* Memorial Context Card */}
      <header className="rounded-2xl bg-zinc-950/90 border border-zinc-800/90 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-zinc-100 break-words">
                {grave.project_name}
              </h1>
              {grave.is_resurrected && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-700/50 text-[11px] font-mono text-emerald-300">
                  Resurrected
                </span>
              )}
            </div>

            {/* Author identity (strictly masked when is_anonymous is true) */}
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-xs font-mono text-zinc-400">
              {grave.is_anonymous ? (
                <span className="inline-flex items-center gap-1.5 text-zinc-300">
                  <Shield className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Anonymous Builder</span>
                </span>
              ) : grave.user_name ? (
                <Link
                  to={`/user/${grave.user_name}`}
                  className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white hover:underline"
                >
                  <UserIcon className="w-3.5 h-3.5 text-zinc-400" />
                  <span>@{grave.user_name}</span>
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-zinc-400">
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Builder</span>
                </span>
              )}

              {grave.created_at && (
                <span className="text-zinc-500">
                  • Laid to rest {new Date(grave.created_at).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>

          {grave.github_link && (
            <a
              href={grave.github_link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-300 hover:text-white transition-colors shrink-0 self-start"
            >
              <span>Repository</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {/* Metadata Pills */}
        <div className="flex flex-wrap gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-mono text-zinc-300">
            <span className="text-zinc-500">Cause: </span>
            <span className="text-red-300">{grave.cause_of_death}</span>
          </div>
          {grave.lived_for && (
            <div className="px-3 py-1.5 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs font-mono text-zinc-300">
              <span className="text-zinc-500">Lived for: </span>
              <span>{grave.lived_for}</span>
            </div>
          )}
        </div>

        {/* Lesson Learned */}
        {grave.lesson_learned && (
          <blockquote className="border-l-2 border-[#c53030]/60 pl-3.5 py-1 text-sm text-zinc-300 leading-relaxed break-words">
            “{grave.lesson_learned}”
          </blockquote>
        )}

        {/* Tech Stack */}
        {techTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {techTags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800/80 text-[11px] font-mono text-zinc-400"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </header>

      {/* Thread Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div className="space-y-0.5">
          <h2 className="text-base sm:text-lg font-bold text-zinc-100">
            Post-Mortem Threads
          </h2>
          <p className="text-xs text-zinc-400">
            Unpack what went wrong, share debugging war stories, or trade notes with other builders.
          </p>
        </div>

        <div
          role="group"
          aria-label="Sort discussions"
          className="inline-flex items-center p-1 rounded-xl bg-zinc-950 border border-zinc-800 self-start sm:self-auto shrink-0"
        >
          <button
            type="button"
            onClick={() => setSortBy('newest')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer ${
              sortBy === 'newest'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Newest</span>
          </button>
          <button
            type="button"
            onClick={() => setSortBy('helpful')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono transition-colors cursor-pointer ${
              sortBy === 'helpful'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ThumbsUp className="w-3.5 h-3.5" />
            <span>Most Helpful</span>
          </button>
        </div>
      </div>

      {/* Discussions Thread Component */}
      <CommunityDiscussions
        graveId={grave.id}
        isAnonymous={grave.is_anonymous}
        graveAuthorId={grave.user_id}
        sortBy={sortBy}
        hideHeader
      />
    </div>
  );
};
