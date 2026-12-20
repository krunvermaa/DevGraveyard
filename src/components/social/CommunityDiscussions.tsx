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
  Shield,
} from 'lucide-react';
import { DiscussionComment } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import {
  subscribeToDiscussions,
  addDiscussionComment,
  deleteDiscussionComment,
  toggleHelpfulComment,
} from '../../services/discussionService';

interface CommunityDiscussionsProps {
  graveId: string;
  onNavigateAway?: () => void;
  isAnonymous?: boolean;
  graveAuthorId?: string;
  sortBy?: 'newest' | 'helpful';
  hideHeader?: boolean;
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
  isAnonymous = false,
  graveAuthorId,
  sortBy = 'newest',
  hideHeader = false,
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
        setError('Unable to load discussions right now. Please try again shortly.');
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
  const isCurrentUserAnonymousAuthor = Boolean(
    isAnonymous && user && graveAuthorId && user.uid === graveAuthorId
  );

  const isCommentFromAnonymousGraveAuthor = (comment: DiscussionComment): boolean =>
    Boolean(
      (isAnonymous && graveAuthorId && comment.authorId === graveAuthorId) ||
        (isAnonymous && comment.authorUsername === 'Anonymous Author')
    );

  // Organize into top-level comments, 1-level replies, and any orphaned replies
  const { topLevelComments, repliesByParent, orphanedParentIds } = useMemo(() => {
    const top: DiscussionComment[] = [];
    const repliesMap = new Map<string, DiscussionComment[]>();
    const topIds = new Set<string>();

    for (const item of comments) {
      if (!item.parentId) {
        top.push(item);
        topIds.add(item.id);
      } else {
        const list = repliesMap.get(item.parentId) || [];
        list.push(item);
        repliesMap.set(item.parentId, list);
      }
    }

    top.sort((a, b) => {
      if (sortBy === 'helpful') {
        const diff = (b.helpfulBy?.length || 0) - (a.helpfulBy?.length || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    repliesMap.forEach((list, parentId) => {
      list.sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
      repliesMap.set(parentId, list);
    });

    const orphans: string[] = [];
    repliesMap.forEach((_list, parentId) => {
      if (!topIds.has(parentId)) {
        orphans.push(parentId);
      }
    });

    return {
      topLevelComments: top,
      repliesByParent: repliesMap,
      orphanedParentIds: orphans,
    };
  }, [comments, sortBy]);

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
        isGraveAnonymous: isAnonymous,
        graveAuthorId,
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
        isGraveAnonymous: isAnonymous,
        graveAuthorId,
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
      setError('Could not update reaction. Please try again.');
    }
  };

  const renderCommentCard = (comment: DiscussionComment, isReply = false) => {
    const isAuthor = Boolean(user && user.uid === comment.authorId);
    const isMaskedAnonymousAuthor = isCommentFromAnonymousGraveAuthor(comment);
    const displayAuthorName = isMaskedAnonymousAuthor
      ? 'Anonymous Author'
      : comment.authorUsername || 'Anonymous';
    const helpfulCount = comment.helpfulBy?.length || 0;
    const isHelpful = Boolean(user && comment.helpfulBy?.includes(user.uid));
    const replies = !isReply ? repliesByParent.get(comment.id) || [] : [];

    return (
      <div
        key={comment.id}
        className={`rounded-xl border transition-colors min-w-0 ${
          isReply
            ? 'bg-zinc-900/40 border-zinc-800/70 p-3'
            : 'bg-zinc-900/70 border-zinc-800 p-3.5 sm:p-4'
        }`}
      >
        {/* Header: Avatar + Author + Timestamp + Delete */}
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
            {isMaskedAnonymousAuthor ? (
              <div
                className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0"
                title="Anonymous Author"
              >
                <Shield className="w-3 h-3" />
              </div>
            ) : comment.authorAvatar ? (
              <img
                src={comment.authorAvatar}
                alt={displayAuthorName}
                className="w-6 h-6 rounded-full object-cover border border-zinc-700 shrink-0"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-[#c53030]/20 border border-[#c53030]/40 flex items-center justify-center text-[11px] font-mono font-bold text-red-300 shrink-0 uppercase">
                {displayAuthorName.charAt(0)}
              </div>
            )}

            {isMaskedAnonymousAuthor ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-zinc-300 truncate">
                <span>{displayAuthorName}</span>
                <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                  Creator
                </span>
              </span>
            ) : (
              <Link
                to={`/user/${displayAuthorName}`}
                onClick={() => onNavigateAway?.()}
                className="text-xs font-mono font-semibold text-zinc-200 hover:text-white hover:underline truncate max-w-[180px] sm:max-w-xs"
              >
                @{displayAuthorName}
              </Link>
            )}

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
                    className="px-2 py-0.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[10px] font-mono uppercase cursor-pointer transition-colors"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-0.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-mono uppercase cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(comment.id)}
                  className="p-1 text-zinc-500 hover:text-red-400 hover:bg-white/5 rounded-xl transition-colors cursor-pointer"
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
        <div className="flex items-center flex-wrap gap-2.5 mt-2.5 pt-2 border-t border-zinc-800/60">
          <button
            type="button"
            onClick={() => handleToggleHelpful(comment)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-mono transition-colors cursor-pointer ${
              isHelpful
                ? 'bg-[#c53030]/20 text-red-300 border border-[#c53030]/40'
                : 'bg-zinc-950/60 text-zinc-400 border border-zinc-800 hover:text-zinc-200 hover:border-zinc-700'
            }`}
          >
            <ThumbsUp className="w-3 h-3" />
            <span>Helpful</span>
            {helpfulCount > 0 && (
              <span className="px-1 bg-black/40 rounded text-[10px] text-zinc-300">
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-mono text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60 transition-colors cursor-pointer"
            >
              <Reply className="w-3 h-3" />
              <span>Reply</span>
              {replies.length > 0 && (
                <span className="text-[10px] text-zinc-500">({replies.length})</span>
              )}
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
              <CornerDownRight className="w-3 h-3 text-[#c53030] shrink-0" />
              <span className="truncate">
                Replying to{' '}
                {isMaskedAnonymousAuthor ? 'Anonymous Author' : `@${displayAuthorName}`}
              </span>
            </div>
            <textarea
              rows={2}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              maxLength={MAX_COMMENT_LENGTH}
              placeholder={
                isMaskedAnonymousAuthor
                  ? 'Write a reply to Anonymous Author...'
                  : `Write a reply to @${displayAuthorName}...`
              }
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
                  className="px-3 py-1.5 rounded-xl text-xs font-mono text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!replyText.trim() || postingReply}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#c53030] hover:bg-red-700 text-white text-xs font-mono transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-[#c53030]/15 border border-[#c53030]/30 text-[#c53030] shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-zinc-100 flex items-center gap-2 flex-wrap">
                <span>Community Discussions</span>
                <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-300">
                  {comments.length}
                </span>
              </h3>
              <p className="text-[11px] text-zinc-400">
                Share war stories, postmortems, or practical advice with fellow builders
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Composer */}
      {user ? (
        <form onSubmit={handlePostComment} className="space-y-2.5">
          {isCurrentUserAnonymousAuthor && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/80 border border-zinc-800 text-[11px] font-mono text-zinc-300">
              <Shield className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span>
                This grave is anonymous. Your comments here will appear as{' '}
                <strong className="text-zinc-100">Anonymous Author</strong>.
              </span>
            </div>
          )}
          <textarea
            rows={3}
            value={newCommentText}
            onChange={(e) => setNewCommentText(e.target.value)}
            maxLength={MAX_COMMENT_LENGTH}
            placeholder="Share your thoughts, debugging war stories, or advice for this project..."
            className="w-full bg-black/70 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-[#c53030]/70 transition-colors resize-y min-h-[84px] font-sans"
          />
          <div className="flex items-center justify-between gap-2 flex-wrap">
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
        <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-800/50 text-xs text-red-300 font-mono flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-400 hover:text-red-200 text-[10px] uppercase cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Discussions List */}
      {loading ? (
        <div className="flex items-center justify-center py-6 gap-2 text-xs font-mono text-zinc-400">
          <Loader2 className="w-4 h-4 animate-spin text-[#c53030]" />
          <span>Loading community discussions...</span>
        </div>
      ) : topLevelComments.length === 0 && orphanedParentIds.length === 0 ? (
        <div className="py-6 px-4 text-center rounded-xl bg-zinc-900/30 border border-zinc-800/60">
          <p className="text-xs sm:text-sm text-zinc-400 font-sans">
            No discussions yet. Start the conversation about this project.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {topLevelComments.map((comment) => renderCommentCard(comment, false))}
          {orphanedParentIds.map((parentId) => {
            const orphanReplies = repliesByParent.get(parentId) || [];
            if (orphanReplies.length === 0) return null;
            return (
              <div
                key={`orphan-${parentId}`}
                className="rounded-xl border border-zinc-800/60 bg-zinc-900/30 p-3.5 space-y-2"
              >
                <p className="text-xs font-mono text-zinc-500 italic">
                  [Original comment was removed]
                </p>
                <div className="pl-3 sm:pl-4 border-l-2 border-zinc-800 space-y-2">
                  {orphanReplies.map((reply) => renderCommentCard(reply, true))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
