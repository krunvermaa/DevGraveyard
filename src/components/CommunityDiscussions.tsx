import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  MessageSquare,
  Send,
  ThumbsUp,
  Reply,
  Trash2,
  Loader2,
  LogIn,
  CornerDownRight,
} from 'lucide-react';
import { DiscussionComment } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeToDiscussions,
  addDiscussionComment,
  deleteDiscussionComment,
  toggleHelpfulComment,
} from '../services/discussionService';

interface CommunityDiscussionsProps {
  graveId: string;
  onNavigateAway?: () => void;
}

const MAX_COMMENT_LENGTH = 1000;

function formatRelativeTime(isoDate: string): string {
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return 'recently';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return 'just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  return new Date(isoDate).toLocaleDateString();
}

export const CommunityDiscussions: React.FC<CommunityDiscussionsProps> = ({
  graveId,
  onNavigateAway,
}) => {
  const { user, userProfile } = useAuth();
  const navigate = useNavigate();

  const [comments, setComments] = useState<DiscussionComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Main composer state
  const [newCommentText, setNewCommentText] = useState('');
  const [posting, setPosting] = useState(false);

  // Reply composer state (1 level deep)
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  // Delete confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = subscribeToDiscussions(
      graveId,
      (items) => {
        setComments(items);
        setLoading(false);
      },
      () => {
        setError('Unable to load discussions right now.');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [graveId]);

  const currentUsername =
    userProfile?.username ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Developer';

  const currentAvatar = userProfile?.photoURL || user?.photoURL || '';

  // Organize into top-level comments (newest first) and 1-level replies (oldest first)
  const { topLevelComments, repliesByParent } = useMemo(() => {
    const top: DiscussionComment[] = [];
    const repliesMap = new Map<string, DiscussionComment[]>();

    for (const item of comments) {
      if (!item.parentId) {
        top.push(item);
      } else {
        const list = repliesMap.get(item.parentId) || [];
        list.push(item);
        repliesMap.set(item.parentId, list);
      }
    }

    top.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    repliesMap.forEach((list, parentId) => {
      list.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      repliesMap.set(parentId, list);
    });

    return { topLevelComments: top, repliesByParent: repliesMap };
  }, [comments]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newCommentText.trim() || posting) return;

    setPosting(true);
    setError(null);
    const textToSubmit = newCommentText.trim();

    try {
      await addDiscussionComment({
        graveId,
        authorId: user.uid,
        authorUsername: currentUsername,
        authorAvatar: currentAvatar,
        text: textToSubmit,
        parentId: null,
      });
      setNewCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setPosting(false);
    }
  };

  const handlePostReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    if (!user || !replyText.trim() || postingReply) return;

    setPostingReply(true);
    setError(null);
    const textToSubmit = replyText.trim();

    try {
      await addDiscussionComment({
        graveId,
        authorId: user.uid,
        authorUsername: currentUsername,
        authorAvatar: currentAvatar,
        text: textToSubmit,
        parentId,
      });
      setReplyText('');
      setReplyingToId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post reply.');
    } finally {
      setPostingReply(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    if (!user) return;
    setError(null);
    try {
      await deleteDiscussionComment(graveId, commentId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment.');
    }
  };

  const handleToggleHelpful = async (comment: DiscussionComment) => {
    if (!user) {
      onNavigateAway?.();
      navigate('/login');
      return;
    }

    const helpfulList = comment.helpfulBy || [];
    const alreadyHelpful = helpfulList.includes(user.uid);
    try {
      await toggleHelpfulComment(graveId, comment.id, user.uid, alreadyHelpful);
    } catch (err) {
      console.error('Failed to toggle helpful:', err);
    }
  };

  const renderCommentCard = (comment: DiscussionComment, isReply = false) => {
    const isAuthor = Boolean(user && user.uid === comment.authorId);
    const helpfulCount = comment.helpfulBy?.length || 0;
    const isHelpful = Boolean(user && comment.helpfulBy?.includes(user.uid));
    const replies = !isReply ? repliesByParent.get(comment.id) || [] : [];

    return (
      <div
        key={comment.id}
        className={`rounded-xl border transition-colors ${
          isReply
            ? 'bg-zinc-900/40 border-zinc-800/70 p-3'
            : 'bg-zinc-900/70 border-zinc-800 p-3.5 sm:p-4'
        }`}
      >
        {/* Header: Avatar + Username + Timestamp + Delete */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            {comment.authorAvatar ? (
              <img
                src={comment.authorAvatar}
                alt={comment.authorUsername}
                className="w-6 h-6 rounded-full object-cover border border-zinc-700 shrink-0"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-[#c53030]/20 border border-[#c53030]/40 flex items-center justify-center text-[11px] font-mono font-bold text-red-300 shrink-0 uppercase">
                {(comment.authorUsername || '?').charAt(0)}
              </div>
            )}

            <Link
              to={`/user/${comment.authorUsername}`}
              onClick={() => onNavigateAway?.()}
              className="text-xs font-mono font-semibold text-zinc-200 hover:text-white hover:underline truncate"
            >
              @{comment.authorUsername}
            </Link>

            <span className="text-[11px] font-mono text-zinc-500 shrink-0">
              • {formatRelativeTime(comment.createdAt)}
            </span>
          </div>

          {isAuthor && (
            <div className="shrink-0">
              {confirmDeleteId === comment.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDelete(comment.id)}
                    className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-700 text-white text-[10px] font-mono uppercase cursor-pointer transition-colors"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-mono uppercase cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(comment.id)}
                  className="p-1 text-zinc-500 hover:text-red-400 hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
                  title="Delete comment"
                  aria-label="Delete comment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Body: XSS-safe plain text */}
        <p className="text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words font-sans text-left">
          {comment.text}
        </p>

        {/* Actions: Helpful + Reply */}
        <div className="flex items-center gap-3 mt-2.5 pt-2 border-t border-zinc-800/60">
          <button
            type="button"
            onClick={() => handleToggleHelpful(comment)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
              isHelpful
                ? 'bg-[#c53030]/20 text-red-300 border border-[#c53030]/40'
                : 'bg-zinc-950/60 text-zinc-400 border border-zinc-800 hover:text-zinc-200 hover:border-zinc-700'
            }`}
          >
            <ThumbsUp className="w-3 h-3" />
            <span>Helpful</span>
            {helpfulCount > 0 && (
              <span className="px-1 py-0.2 bg-black/40 rounded text-[10px] text-zinc-300">
                {helpfulCount}
              </span>
            )}
          </button>

          {!isReply && (
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onNavigateAway?.();
                  navigate('/login');
                  return;
                }
                if (replyingToId === comment.id) {
                  setReplyingToId(null);
                  setReplyText('');
                } else {
                  setReplyingToId(comment.id);
                  setReplyText('');
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              <Reply className="w-3 h-3" />
              <span>Reply</span>
            </button>
          )}
        </div>

        {/* Inline Reply Box (1 level deep) */}
        {!isReply && replyingToId === comment.id && user && (
          <form
            onSubmit={(e) => handlePostReply(e, comment.id)}
            className="mt-3 pl-3 border-l-2 border-[#c53030]/40 space-y-2"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-400">
              <CornerDownRight className="w-3 h-3 text-[#c53030]" />
              <span>Replying to @{comment.authorUsername}</span>
            </div>
            <textarea
              rows={2}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              maxLength={MAX_COMMENT_LENGTH}
              placeholder={`Write a reply to @${comment.authorUsername}...`}
              className="w-full bg-black/70 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-[#c53030]/60 transition-colors resize-none font-sans"
              autoFocus
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-zinc-500">
                {replyText.length}/{MAX_COMMENT_LENGTH}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplyingToId(null);
                    setReplyText('');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-mono text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replyText.trim() || postingReply}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#c53030] hover:bg-red-700 text-white text-xs font-mono transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {postingReply ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Send className="w-3 h-3" />
                  )}
                  <span>Post Reply</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* 1-level Threaded Replies */}
        {replies.length > 0 && (
          <div className="mt-3 pl-3 sm:pl-4 border-l-2 border-zinc-800 space-y-2">
            {replies.map((reply) => renderCommentCard(reply, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Community Discussions"
      className="w-full text-left bg-zinc-950/80 border border-zinc-800/90 rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#c53030]/15 border border-[#c53030]/30 text-[#c53030]">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-zinc-100 flex items-center gap-2">
              <span>Community Discussions</span>
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-300">
                {comments.length}
              </span>
            </h3>
            <p className="text-[11px] text-zinc-400">
              Share war stories, postmortems, or advice with fellow builders
            </p>
          </div>
        </div>
      </div>

      {/* Composer */}
      {user ? (
        <form onSubmit={handlePostComment} className="space-y-2.5">
          <textarea
            rows={3}
            value={newCommentText}
            onChange={(e) => setNewCommentText(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            placeholder="Share your thoughts, debugging war stories, or advice for this project..."
            className="w-full bg-black/70 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-[#c53030]/70 transition-colors resize-y min-h-[84px] font-sans"
          />
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-mono ${
                newCommentText.length > MAX_COMMENT_LENGTH * 0.9
                  ? 'text-amber-400'
                  : 'text-zinc-500'
              }`}
            >
              {newCommentText.length}/{MAX_COMMENT_LENGTH}
            </span>
            <button
              type="submit"
              disabled={!newCommentText.trim() || posting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c53030] hover:bg-red-700 text-white text-xs font-mono uppercase tracking-wider transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm"
            >
              {posting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Post Comment</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-dashed border-zinc-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-zinc-300">
            Have a debugging story or advice for this project?
          </div>
          <Link
            to="/login"
            onClick={() => onNavigateAway?.()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#c53030]/20 hover:bg-[#c53030]/30 text-red-300 border border-[#c53030]/40 text-xs font-mono transition-colors shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in to join the discussion</span>
          </Link>
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-800/50 text-xs text-red-300 font-mono">
          {error}
        </div>
      )}

      {/* Discussions List */}
      {loading ? (
        <div className="flex items-center justify-center py-6 gap-2 text-xs font-mono text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#c53030]" />
          <span>Loading community discussions...</span>
        </div>
      ) : topLevelComments.length === 0 ? (
        <div className="py-6 px-4 text-center rounded-xl bg-zinc-900/30 border border-zinc-800/60">
          <p className="text-xs sm:text-sm text-zinc-400 font-sans">
            No discussions yet. Start the conversation about this project!
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {topLevelComments.map((comment) => renderCommentCard(comment, false))}
        </div>
      )}
    </section>
  );
};
